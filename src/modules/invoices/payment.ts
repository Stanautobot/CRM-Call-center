import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { changeLeadStatusTx } from "@/modules/leads/status";
import { invoiceLines } from "./lines";

export type PaymentError = "NOT_FOUND" | "ALREADY_PAID";

/**
 * Administrator bestätigt den Zahlungseingang einer Rechnung — Abschluss des Verkaufszyklus:
 * Rechnung „bezahlt“ (wer/wann), Bestellung in der Bestellhistorie (neu oder vorhandene → bezahlt),
 * Eintrag „Zahlung eingegangen“ in der Kundenhistorie, Lead → „Bestellung“.
 * Rechte (nur Administrator) prüft die aufrufende Server-Action.
 */
export async function confirmPayment(adminId: string, invoiceId: string, now: Date = new Date()): Promise<{ ok: true; orderId: string | null } | { ok: false; error: PaymentError }> {
  const inv = await prisma.invoice.findUnique({ where: { id: invoiceId }, include: { contact: { select: { id: true, leadStatus: true, deletedAt: true } } } });
  if (!inv) return { ok: false, error: "NOT_FOUND" };
  if (inv.paidAt) return { ok: false, error: "ALREADY_PAID" };
  const contact = inv.contact && !inv.contact.deletedAt ? inv.contact : null;

  const orderId = await prisma.$transaction(async (tx) => {
    // gleichzeitiges Bestätigen: nur der erste gewinnt
    const marked = await tx.invoice.updateMany({ where: { id: inv.id, paidAt: null }, data: { paidAt: now, paidById: adminId } });
    if (marked.count === 0) return undefined;

    let order: { id: string; number: string } | null = null;
    if (inv.orderId) {
      order = await tx.order.update({ where: { id: inv.orderId }, data: { status: "PAID" }, select: { id: true, number: true } });
    } else if (contact) {
      const lines = invoiceLines(inv);
      const single = lines.length === 1 ? lines[0] : null;
      order = await tx.order.create({
        data: {
          number: `B-${inv.number}`,
          orderedAt: now,
          contactId: contact.id,
          productName: single ? single.description : lines.map((l) => `${l.quantity} × ${l.description}`).join(", ").slice(0, 300),
          quantity: single ? single.quantity : 1,
          unitPrice: single ? single.unitPrice : null,
          discountPct: single ? single.discountPct : null,
          amount: inv.grossAmount,
          status: "PAID",
          paymentMethod: "INVOICE",
        },
        select: { id: true, number: true },
      });
      await tx.invoice.update({ where: { id: inv.id }, data: { orderId: order.id } });
    }

    if (contact) {
      await tx.activity.create({
        data: {
          contactId: contact.id,
          userId: adminId,
          type: "PAYMENT",
          subject: `Zahlung ${inv.number}`,
          data: { invoiceNumber: inv.number, invoiceId: inv.id, gross: Number(inv.grossAmount), orderNumber: order?.number ?? null },
          createdAt: now,
        },
      });
      if (contact.leadStatus !== "WON") await changeLeadStatusTx(tx, adminId, contact, "WON", now, "payment");
      else await tx.contact.update({ where: { id: contact.id }, data: { lastActionAt: now } });
    }
    return order?.id ?? null;
  });
  if (orderId === undefined) return { ok: false, error: "ALREADY_PAID" };
  await audit({ userId: adminId, action: "payment_confirmed", entityType: "Invoice", entityId: inv.id, meta: { number: inv.number, gross: Number(inv.grossAmount) } });
  return { ok: true, orderId };
}

export type InvoiceFilter = "open" | "paid" | "all";

/** Rechnungsliste für den Administrator (Zahlungseingang). */
export async function listInvoices(filter: InvoiceFilter, q?: string) {
  const term = q?.trim();
  return prisma.invoice.findMany({
    where: {
      ...(filter === "open" ? { paidAt: null } : filter === "paid" ? { paidAt: { not: null } } : {}),
      ...(term
        ? {
            OR: [
              { number: { contains: term } },
              { contact: { OR: [{ lastName: { contains: term, mode: "insensitive" } }, { firstName: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }] } },
              ...(/^#?\d{5}$/.test(term) ? [{ contact: { customerNo: Number(term.replace("#", "")) } }] : []),
            ],
          }
        : {}),
    },
    orderBy: [{ paidAt: { sort: "desc", nulls: "first" } }, { issuedAt: "desc" }],
    take: 200,
    include: { contact: { select: { id: true, customerNo: true, firstName: true, lastName: true, leadStatus: true } }, user: { select: { name: true } }, paidBy: { select: { name: true } } },
  });
}
