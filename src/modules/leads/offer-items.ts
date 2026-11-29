import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { DISCOUNT_OPTIONS } from "@/config/messages";
import { computeOfferTotal, type OfferInput } from "./offer";

/**
 * Angebot eines Leads (rechte Seite der Kundenkarte): Positionen mit Menge und Rabatt, Summe wird hier berechnet.
 * Position 1 wird in Contact.productId/productQty/discountPct gespiegelt — die Spalten der Lead-Tabelle
 * bearbeiten genau diese Position. Einzige Stelle, die Angebotspositionen schreibt.
 */
type Tx = Prisma.TransactionClient;
export type OfferError = "NOT_FOUND" | "INVALID" | "NO_PRICE" | "TOO_MANY";
export type OfferResult = { ok: true } | { ok: false; error: OfferError };

export const MAX_QTY = 10;
export const MAX_POSITIONS = 20;

const label = (q: number, name: string) => `${q} × ${name}`;
const validDiscount = (pct: number | null) => pct === null || (DISCOUNT_OPTIONS as readonly number[]).includes(pct);
const validQty = (q: number) => Number.isInteger(q) && q >= 1 && q <= MAX_QTY;

export async function listOfferItems(contactId: string) {
  return prisma.offerItem.findMany({
    where: { contactId },
    orderBy: { position: "asc" },
  });
}

export function toOfferInputs(
  items: {
    productName: string;
    unitPrice: unknown;
    quantity: number;
    discountPct: number | null;
    vatRate: unknown;
  }[],
): OfferInput[] {
  return items.map((i) => ({
    productName: i.productName,
    unitPrice: Number(i.unitPrice),
    quantity: i.quantity,
    discountPct: i.discountPct,
    vatRate: Number(i.vatRate),
  }));
}

/** Angebot mit Summen für die Oberfläche. */
export async function offerSummary(contactId: string) {
  const items = await listOfferItems(contactId);
  const t = computeOfferTotal(toOfferInputs(items));
  return {
    items: items.map((i, k) => ({
      id: i.id,
      productId: i.productId,
      productName: i.productName,
      unitPrice: Number(i.unitPrice),
      vatRate: Number(i.vatRate),
      quantity: i.quantity,
      discountPct: i.discountPct,
      subtotal: t.positions[k].subtotal,
      discountAmount: t.positions[k].discountAmount,
      total: t.positions[k].total,
    })),
    subtotal: t.subtotal,
    discountAmount: t.discountAmount,
    total: t.total,
    vat: t.vat,
    count: t.count,
  };
}
export type OfferSummary = Awaited<ReturnType<typeof offerSummary>>;

/** Positionen 1…n lückenlos, Position 1 in den Kontakt spiegeln, „letzte Aktion“ setzen. */
async function syncMain(tx: Tx, contactId: string, now: Date) {
  const items = await tx.offerItem.findMany({
    where: { contactId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  });
  for (const [k, i] of items.entries())
    if (i.position !== k + 1)
      await tx.offerItem.update({
        where: { id: i.id },
        data: { position: k + 1 },
      });
  const first = items[0];
  await tx.contact.update({
    where: { id: contactId },
    data: {
      productId: first?.productId ?? null,
      productQty: first?.quantity ?? 1,
      discountPct: first?.discountPct ?? null,
      lastActionAt: now,
    },
  });
}

async function activeContact(id: string) {
  return prisma.contact.findFirst({
    where: { id, deletedAt: null },
    select: { id: true },
  });
}

async function productForOffer(productId: string) {
  const p = await prisma.product.findFirst({
    where: { id: productId, active: true },
  });
  if (!p) return { ok: false as const, error: "INVALID" as const };
  if (!p.price || !(Number(p.price) > 0)) return { ok: false as const, error: "NO_PRICE" as const };
  return { ok: true as const, p };
}

/** „+“: Produkt ins Angebot. Gleiches Produkt mit gleichem Rabatt → Menge erhöhen. */
export async function addOfferItem(
  userId: string,
  contactId: string,
  productId: string,
  opts: { quantity?: number; discountPct?: number | null; now?: Date } = {},
): Promise<OfferResult> {
  const now = opts.now ?? new Date();
  const quantity = opts.quantity ?? 1;
  const discountPct = opts.discountPct ?? null;
  if (!validQty(quantity) || !validDiscount(discountPct)) return { ok: false, error: "INVALID" };
  if (!(await activeContact(contactId))) return { ok: false, error: "NOT_FOUND" };
  const r = await productForOffer(productId);
  if (!r.ok) return r;
  const p = r.p;

  return prisma.$transaction(async (tx) => {
    const items = await tx.offerItem.findMany({
      where: { contactId },
      orderBy: { position: "asc" },
    });
    const same = items.find((i) => i.productId === p.id && (i.discountPct ?? null) === discountPct);
    if (same) {
      const q = Math.min(MAX_QTY, same.quantity + quantity);
      if (q === same.quantity) return { ok: false as const, error: "INVALID" as const };
      await tx.offerItem.update({
        where: { id: same.id },
        data: { quantity: q },
      });
      await tx.activity.create({
        data: {
          contactId,
          userId,
          type: "PRODUCT_CHANGE",
          data: {
            from: label(same.quantity, same.productName),
            to: label(q, same.productName),
          },
          createdAt: now,
        },
      });
    } else {
      if (items.length >= MAX_POSITIONS) return { ok: false as const, error: "TOO_MANY" as const };
      await tx.offerItem.create({
        data: {
          contactId,
          productId: p.id,
          productName: p.name,
          unitPrice: p.price!,
          vatRate: p.vatRate,
          quantity,
          discountPct,
          position: items.length + 1,
        },
      });
      await tx.activity.create({
        data: {
          contactId,
          userId,
          type: "PRODUCT_CHANGE",
          data: { from: null, to: label(quantity, p.name) },
          createdAt: now,
        },
      });
    }
    await syncMain(tx, contactId, now);
    return { ok: true as const };
  });
}

/** Menge und/oder Rabatt einer Position ändern. */
export async function updateOfferItem(
  userId: string,
  itemId: string,
  change: { quantity?: number; discountPct?: number | null },
  now: Date = new Date(),
): Promise<OfferResult> {
  if (change.quantity !== undefined && !validQty(change.quantity)) return { ok: false, error: "INVALID" };
  if (change.discountPct !== undefined && !validDiscount(change.discountPct)) return { ok: false, error: "INVALID" };
  const item = await prisma.offerItem.findUnique({
    where: { id: itemId },
    include: { contact: { select: { deletedAt: true } } },
  });
  if (!item || item.contact.deletedAt) return { ok: false, error: "NOT_FOUND" };
  await prisma.$transaction(async (tx) => {
    if (change.quantity !== undefined && change.quantity !== item.quantity) {
      await tx.offerItem.update({
        where: { id: item.id },
        data: { quantity: change.quantity },
      });
      await tx.activity.create({
        data: {
          contactId: item.contactId,
          userId,
          type: "PRODUCT_CHANGE",
          data: {
            from: label(item.quantity, item.productName),
            to: label(change.quantity, item.productName),
          },
          createdAt: now,
        },
      });
    }
    if (change.discountPct !== undefined && change.discountPct !== (item.discountPct ?? null)) {
      await tx.offerItem.update({
        where: { id: item.id },
        data: { discountPct: change.discountPct },
      });
      await tx.activity.create({
        data: {
          contactId: item.contactId,
          userId,
          type: "DISCOUNT_CHANGE",
          data: {
            from: item.discountPct,
            to: change.discountPct,
            product: item.productName,
          },
          createdAt: now,
        },
      });
    }
    await syncMain(tx, item.contactId, now);
  });
  return { ok: true };
}

/** Position entfernen. */
export async function removeOfferItem(userId: string, itemId: string, now: Date = new Date()): Promise<OfferResult> {
  const item = await prisma.offerItem.findUnique({
    where: { id: itemId },
    include: { contact: { select: { deletedAt: true } } },
  });
  if (!item || item.contact.deletedAt) return { ok: false, error: "NOT_FOUND" };
  await prisma.$transaction(async (tx) => {
    await tx.offerItem.delete({ where: { id: item.id } });
    await tx.activity.create({
      data: {
        contactId: item.contactId,
        userId,
        type: "PRODUCT_CHANGE",
        data: { from: label(item.quantity, item.productName), to: null },
        createdAt: now,
      },
    });
    await syncMain(tx, item.contactId, now);
  });
  return { ok: true };
}

/** Lead-Tabelle, Spalte „Produkt“: Position 1 setzen/ersetzen (null = entfernen). */
export async function setMainProduct(userId: string, contactId: string, productId: string | null, now: Date = new Date()): Promise<OfferResult> {
  if (!(await activeContact(contactId))) return { ok: false, error: "NOT_FOUND" };
  const first = await prisma.offerItem.findFirst({
    where: { contactId },
    orderBy: { position: "asc" },
  });
  if (!productId) return first ? removeOfferItem(userId, first.id, now) : { ok: true };
  if (!first) return addOfferItem(userId, contactId, productId, { now });
  if (first.productId === productId) return { ok: true };
  const r = await productForOffer(productId);
  if (!r.ok) return r;
  await prisma.$transaction(async (tx) => {
    await tx.offerItem.update({
      where: { id: first.id },
      data: {
        productId: r.p.id,
        productName: r.p.name,
        unitPrice: r.p.price!,
        vatRate: r.p.vatRate,
      },
    });
    await tx.activity.create({
      data: {
        contactId,
        userId,
        type: "PRODUCT_CHANGE",
        data: { from: first.productName, to: r.p.name },
        createdAt: now,
      },
    });
    await syncMain(tx, contactId, now);
  });
  return { ok: true };
}

/** Lead-Tabelle, Spalten „Menge“/„Rabatt“: wirken auf Position 1. */
export async function updateMainItem(
  userId: string,
  contactId: string,
  change: { quantity?: number; discountPct?: number | null },
  now: Date = new Date(),
): Promise<OfferResult> {
  const first = await prisma.offerItem.findFirst({
    where: { contactId, contact: { deletedAt: null } },
    orderBy: { position: "asc" },
  });
  if (!first)
    return {
      ok: false,
      error: (await activeContact(contactId)) ? "INVALID" : "NOT_FOUND",
    };
  return updateOfferItem(userId, first.id, change, now);
}
