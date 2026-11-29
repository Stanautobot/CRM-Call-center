import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { invoiceProblems, sellerConfig, vatRate, type Seller } from "@/config/invoice";
import { contactName } from "@/modules/contacts/search";
import { nextInvoiceNumber } from "./number";
import { computeOffer } from "@/modules/leads/offer";
import { listOfferItems, offerSummary, toOfferInputs } from "@/modules/leads/offer-items";
import type { InvoiceLine } from "./lines";

const r2 = (x: number) => Math.round(x * 100) / 100;
const rateOf = (p: { vatRate: unknown } | null | undefined) => (p ? Number(p.vatRate) : vatRate());

/** Bruttobetrag in Netto + Umsatzsteuer aufteilen (kaufmännisch gerundet). */
export function splitGross(gross: number, rate: number) {
  const net = r2(gross / (1 + rate / 100));
  return { net, vat: r2(gross - net), gross: r2(gross) };
}

/** Vorschlag für den Dialog: Positionen aus Bestellung oder aus dem Angebot des Leads, fehlende Pflichtangaben. */
export async function invoiceDraft(contactId: string, orderId?: string | null) {
  const c = await prisma.contact.findFirst({
    where: { id: contactId, deletedAt: null },
    include: { product: true, orders: { orderBy: { orderedAt: "desc" }, include: { product: true } } },
  });
  if (!c) return null;
  const order = orderId ? c.orders.find((o) => o.id === orderId) : null;
  const description = order?.productName ?? c.product?.name ?? "";
  // Menge × Einzelpreis (brutto) − Rabatt. Bestellung ohne Einzelpreis: Betrag wie bestellt als Einzelposten.
  const quantity = order ? order.quantity : c.productQty;
  const unitPrice = order ? (order.unitPrice ? Number(order.unitPrice) : r2(Number(order.amount) / order.quantity)) : c.product?.price ? Number(c.product.price) : 0;
  const discountPct = order ? (order.unitPrice ? order.discountPct : null) : c.discountPct;
  const gross = computeOffer({ productName: description, unitPrice, quantity, discountPct }).total;
  const seller = sellerConfig();
  return {
    description,
    quantity,
    unitPrice,
    discountPct,
    gross,
    vatRate: order ? rateOf(order.product) : rateOf(c.product),
    orders: c.orders.map((o) => ({ id: o.id, number: o.number, product: o.productName, amount: Number(o.amount) })),
    orderId: order?.id ?? null,
    /** ohne Bestellung: Positionen des Angebots (Kundenkarte, rechte Seite) — Bearbeitung dort */
    offer: order ? null : await offerSummary(c.id),
    recipient: { customerNo: c.customerNo, name: contactName(c), street: c.street, zip: c.zip, city: c.city, country: c.country, email: c.email },
    seller,
    problems: invoiceProblems(seller),
  };
}

export type InvoiceError = "NOT_FOUND" | "INVALID";

/** Rechnung anlegen: Nummer vergeben, Momentaufnahme speichern, in der Kundenhistorie vermerken. */
export async function createInvoice(
  userId: string,
  input: {
    contactId: string;
    orderId?: string | null;
    /** alle Positionen aus dem Angebot des Leads übernehmen (Beträge rechnet der Server) */
    fromOffer?: boolean;
    description?: string;
    /** entweder Menge + Einzelpreis (Standard) … */
    quantity?: number;
    unitPrice?: number | null;
    /** … oder ein Gesamtbetrag (brutto) als Einzelposten */
    gross?: number;
    discountPct?: number | null;
    now?: Date;
    seller?: Seller;
  },
): Promise<{ ok: true; id: string; number: string } | { ok: false; error: InvoiceError }> {
  if (input.fromOffer) return createInvoiceFromOffer(userId, input.contactId, input.now ?? new Date(), input.seller);
  const description = (input.description ?? "").trim();
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) return { ok: false, error: "INVALID" };
  const unitPrice = input.unitPrice ?? null;
  // Betrag wird auf dem Server berechnet (Menge × Einzelpreis − Rabatt)
  const total = unitPrice != null ? computeOffer({ productName: description, unitPrice, quantity, discountPct: input.discountPct }).total : (input.gross ?? 0);
  if (!description || !(total > 0) || total > 1_000_000 || (unitPrice != null && !(unitPrice > 0))) return { ok: false, error: "INVALID" };
  const c = await prisma.contact.findFirst({ where: { id: input.contactId, deletedAt: null }, include: { product: true } });
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const order = input.orderId ? await prisma.order.findFirst({ where: { id: input.orderId, contactId: c.id }, include: { product: true } }) : null;
  if (input.orderId && !order) return { ok: false, error: "INVALID" };

  const now = input.now ?? new Date();
  // USt.-Satz des Produkts (z. B. 7 % für Nahrungsergänzungsmittel), sonst Standardsatz — serverseitig, nicht vom Browser
  const rate = order ? rateOf(order.product) : rateOf(c.product);
  const { net, vat, gross } = splitGross(total, rate);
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
        quantity,
        unitPrice,
        discountPct: unitPrice != null ? (input.discountPct ?? null) : null,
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

/** Rechnung mit allen Positionen des Angebots; USt. je Position nach Satz des Produkts. */
async function createInvoiceFromOffer(
  userId: string,
  contactId: string,
  now: Date,
  sellerIn?: Seller,
): Promise<{ ok: true; id: string; number: string } | { ok: false; error: InvoiceError }> {
  const c = await prisma.contact.findFirst({
    where: { id: contactId, deletedAt: null },
  });
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const items = await listOfferItems(c.id);
  if (!items.length) return { ok: false, error: "INVALID" };
  const lines: InvoiceLine[] = toOfferInputs(items).map((i) => {
    const o = computeOffer(i);
    const { net, vat, gross } = splitGross(o.total, i.vatRate ?? vatRate());
    return {
      description: i.productName,
      quantity: o.quantity,
      unitPrice: i.unitPrice,
      discountPct: i.discountPct ?? null,
      vatRate: i.vatRate ?? vatRate(),
      gross,
      net,
      vat,
    };
  });
  const sum = (k: "gross" | "net" | "vat") => r2(lines.reduce((s, l) => s + l[k], 0));
  const gross = sum("gross");
  if (!(gross > 0) || gross > 1_000_000) return { ok: false, error: "INVALID" };
  const rates = [...new Set(lines.map((l) => l.vatRate))];
  const single = lines.length === 1 ? lines[0] : null;
  const description = lines
    .map((l) => (l.quantity > 1 ? `${l.quantity} × ${l.description}` : l.description))
    .join(", ")
    .slice(0, 300);
  const seller = sellerIn ?? sellerConfig();
  const inv = await prisma.$transaction(async (tx) => {
    const number = await nextInvoiceNumber(tx, now);
    const created = await tx.invoice.create({
      data: {
        number,
        issuedAt: now,
        contactId: c.id,
        userId,
        description: single ? single.description : description,
        quantity: single ? single.quantity : 1,
        unitPrice: single ? single.unitPrice : null,
        discountPct: single ? single.discountPct : null,
        lines: single ? undefined : lines,
        netAmount: sum("net"),
        vatRate: rates.length === 1 ? rates[0] : Math.max(...rates), // Aufschlüsselung je Satz steht in lines
        vatAmount: sum("vat"),
        grossAmount: gross,
        recipient: {
          customerNo: c.customerNo,
          name: contactName(c),
          street: c.street,
          zip: c.zip,
          city: c.city,
          country: c.country,
          email: c.email,
        },
        seller,
      },
    });
    await tx.activity.create({
      data: {
        contactId: c.id,
        userId,
        type: "INVOICE",
        subject: `Rechnung ${number}`,
        data: {
          invoiceNumber: number,
          invoiceId: created.id,
          gross,
          action: "created",
          positions: lines.length,
        },
        createdAt: now,
      },
    });
    await tx.contact.update({
      where: { id: c.id },
      data: { lastActionAt: now },
    });
    return created;
  });
  await audit({
    userId,
    action: "create",
    entityType: "Invoice",
    entityId: inv.id,
    meta: { number: inv.number, positions: lines.length },
  });
  return { ok: true, id: inv.id, number: inv.number };
}

export async function getInvoice(id: string) {
  return prisma.invoice.findUnique({ where: { id } });
}

export type InvoiceRecord = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;
