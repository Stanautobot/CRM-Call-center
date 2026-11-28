import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { invoiceProblems, sellerConfig, vatRate, type Seller } from "@/config/invoice";
import { contactName } from "@/modules/contacts/search";
import { nextInvoiceNumber } from "./number";

const r2 = (x: number) => Math.round(x * 100) / 100;
const rateOf = (p: { vatRate: unknown } | null | undefined) => (p ? Number(p.vatRate) : vatRate());

/** Bruttobetrag in Netto + Umsatzsteuer aufteilen (kaufmännisch gerundet). */
export function splitGross(gross: number, rate: number) {
  const net = r2(gross / (1 + rate / 100));
  return { net, vat: r2(gross - net), gross: r2(gross) };
}

/** Vorschlag für den Dialog: Positionen aus Bestellung oder Produkt des Leads, nächste Nummer, fehlende Pflichtangaben. */
export async function invoiceDraft(contactId: string, orderId?: string | null) {
  const c = await prisma.contact.findFirst({
    where: { id: contactId, deletedAt: null },
    include: { product: true, orders: { orderBy: { orderedAt: "desc" }, include: { product: true } } },
  });
  if (!c) return null;
  const order = orderId ? c.orders.find((o) => o.id === orderId) : null;
  const description = order?.productName ?? c.product?.name ?? "";
  const discountPct = order ? order.discountPct : c.discountPct;
  // Produktpreis gilt als Bruttopreis; Rabatt des Leads wird abgezogen. Bestellung: Betrag wie bestellt.
  const gross = order ? Number(order.amount) : c.product?.price ? r2(Number(c.product.price) * (1 - (discountPct ?? 0) / 100)) : 0;
  const seller = sellerConfig();
  return {
    description,
    discountPct,
    gross,
    vatRate: order ? rateOf(order.product) : rateOf(c.product),
    orders: c.orders.map((o) => ({ id: o.id, number: o.number, product: o.productName, amount: Number(o.amount) })),
    orderId: order?.id ?? null,
    recipient: { customerNo: c.customerNo, name: contactName(c), street: c.street, zip: c.zip, city: c.city, country: c.country, email: c.email },
    seller,
    problems: invoiceProblems(seller),
  };
}

export type InvoiceError = "NOT_FOUND" | "INVALID";

/** Rechnung anlegen: Nummer vergeben, Momentaufnahme speichern, in der Kundenhistorie vermerken. */
export async function createInvoice(
  userId: string,
  input: { contactId: string; orderId?: string | null; description: string; gross: number; discountPct?: number | null; now?: Date; seller?: Seller },
): Promise<{ ok: true; id: string; number: string } | { ok: false; error: InvoiceError }> {
  const description = input.description.trim();
  if (!description || !(input.gross > 0) || input.gross > 1_000_000) return { ok: false, error: "INVALID" };
  const c = await prisma.contact.findFirst({ where: { id: input.contactId, deletedAt: null }, include: { product: true } });
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const order = input.orderId ? await prisma.order.findFirst({ where: { id: input.orderId, contactId: c.id }, include: { product: true } }) : null;
  if (input.orderId && !order) return { ok: false, error: "INVALID" };

  const now = input.now ?? new Date();
  // USt.-Satz des Produkts (z. B. 7 % für Nahrungsergänzungsmittel), sonst Standardsatz — serverseitig, nicht vom Browser
  const rate = order ? rateOf(order.product) : rateOf(c.product);
  const { net, vat, gross } = splitGross(input.gross, rate);
  const seller = input.seller ?? sellerConfig();
  const inv = await prisma.$transaction(async (tx) => {
    const number = await nextInvoiceNumber(tx, now);
    const created = await tx.invoice.create({
      data: {
        number,
        issuedAt: now,
        contactId: c.id,
        orderId: input.orderId ?? null,
        userId,
        description,
        discountPct: input.discountPct ?? null,
        netAmount: net,
        vatRate: rate,
        vatAmount: vat,
        grossAmount: gross,
        recipient: { customerNo: c.customerNo, name: contactName(c), street: c.street, zip: c.zip, city: c.city, country: c.country, email: c.email },
        seller,
      },
    });
    await tx.activity.create({
      data: { contactId: c.id, userId, type: "INVOICE", subject: `Rechnung ${number}`, data: { invoiceNumber: number, invoiceId: created.id, gross, action: "created" }, createdAt: now },
    });
    await tx.contact.update({ where: { id: c.id }, data: { lastActionAt: now } });
    return created;
  });
  await audit({ userId, action: "create", entityType: "Invoice", entityId: inv.id, meta: { number: inv.number } });
  return { ok: true, id: inv.id, number: inv.number };
}

export async function getInvoice(id: string) {
  return prisma.invoice.findUnique({ where: { id } });
}

export type InvoiceRecord = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;
