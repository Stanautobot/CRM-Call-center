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
      await tx.contact.update({ where: { id: contact.id }, data: { orderStage: "PAID" } }); // Bestellung: bezahlt → Versand folgt
      if (contact.leadStatus !== "WON") await changeLeadStatusTx(tx, adminId, contact, "WON", now, "payment");
      else await tx.contact.update({ where: { id: contact.id }, data: { lastActionAt: now } });
    }
    return order?.id ?? null;
  });
  if (orderId === undefined) return { ok: false, error: "ALREADY_PAID" };
  await audit({ userId: adminId, action: "payment_confirmed", entityType: "Invoice", entityId: inv.id, meta: { number: inv.number, gross: Number(inv.grossAmount) } });
  return { ok: true, orderId };
}

export type InvoiceListFilter = { status?: "open" | "paid" | "all"; userId?: string | null; q?: string | null; from?: Date | null; to?: Date | null };

/** Administrator (Reiter „Rechnungen“): alle erstellten Rechnungen mit Versand- und Zahlungsstand. */
export async function listInvoicesForAdmin(f: InvoiceListFilter = {}) {
  const term = f.q?.trim();
  const where = {
    ...(f.status === "open" ? { paidAt: null } : f.status === "paid" ? { paidAt: { not: null } } : {}),
    ...(f.userId ? { userId: f.userId } : {}),
    ...(f.from || f.to ? { issuedAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } } : {}),
    ...(term
      ? {
          OR: [
            { number: { contains: term } },
            { description: { contains: term, mode: "insensitive" as const } },
            { contact: { OR: [{ lastName: { contains: term, mode: "insensitive" as const } }, { firstName: { contains: term, mode: "insensitive" as const } }, { email: { contains: term, mode: "insensitive" as const } }] } },
            ...(/^#?\d{5}$/.test(term) ? [{ contact: { customerNo: Number(term.replace("#", "")) } }] : []),
          ],
        }
      : {}),
  };
  const [rows, sums, sentActs] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: [{ issuedAt: "desc" }],
      take: 300,
      include: {
        contact: { select: { id: true, customerNo: true, firstName: true, lastName: true, leadStatus: true, deletedAt: true } },
        user: { select: { name: true } },
        paidBy: { select: { name: true } },
      },
    }),
    prisma.invoice.groupBy({ by: ["paidAt"], where, _sum: { grossAmount: true }, _count: true }).then((g) => {
      const open = g.filter((x) => !x.paidAt);
      const paid = g.filter((x) => x.paidAt);
      const s = (xs: typeof g) => ({ count: xs.reduce((a, x) => a + x._count, 0), amount: Math.round(xs.reduce((a, x) => a + Number(x._sum.grossAmount ?? 0), 0) * 100) / 100 });
      return { open: s(open), paid: s(paid) };
    }),
    prisma.activity.findMany({
      where: { type: "INVOICE", delivery: { in: ["SENT", "SIMULATED", "CONFIRMED_BY_AGENT"] } },
      select: { data: true, delivery: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  // Versandstand je Rechnung (letzter Versand)
  const sent = new Map<string, { at: Date; delivery: string }>();
  for (const a of sentActs) {
    const id = (a.data as { invoiceId?: string } | null)?.invoiceId;
    if (id && !sent.has(id)) sent.set(id, { at: a.createdAt, delivery: a.delivery! });
  }
  return { rows: rows.map((r) => ({ ...r, sent: sent.get(r.id) ?? null })), sums };
}
