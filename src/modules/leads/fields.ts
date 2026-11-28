import { prisma } from "@/lib/db";
import { DISCOUNT_OPTIONS } from "@/config/messages";

export type FieldResult = { ok: true } | { ok: false; error: "NOT_FOUND" | "INVALID" };

async function contact(id: string) {
  return prisma.contact.findFirst({ where: { id, deletedAt: null }, include: { product: true } });
}

/** Produkt aus dem Katalog setzen/ändern/entfernen (null). */
export async function setLeadProduct(userId: string, contactId: string, productId: string | null, now = new Date()): Promise<FieldResult> {
  const c = await contact(contactId);
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const p = productId ? await prisma.product.findFirst({ where: { id: productId, active: true } }) : null;
  if (productId && !p) return { ok: false, error: "INVALID" };
  if ((c.productId ?? null) === (productId ?? null)) return { ok: true };
  await prisma.$transaction([
    prisma.contact.update({ where: { id: c.id }, data: { productId, lastActionAt: now } }),
    prisma.activity.create({
      data: { contactId: c.id, userId, type: "PRODUCT_CHANGE", data: { from: c.product?.name ?? null, to: p?.name ?? null }, createdAt: now },
    }),
  ]);
  return { ok: true };
}

/** Rabatt 1–5 % oder null (kein Rabatt). */
export async function setLeadDiscount(userId: string, contactId: string, pct: number | null, now = new Date()): Promise<FieldResult> {
  if (pct !== null && !(DISCOUNT_OPTIONS as readonly number[]).includes(pct)) return { ok: false, error: "INVALID" };
  const c = await contact(contactId);
  if (!c) return { ok: false, error: "NOT_FOUND" };
  if ((c.discountPct ?? null) === pct) return { ok: true };
  await prisma.$transaction([
    prisma.contact.update({ where: { id: c.id }, data: { discountPct: pct, lastActionAt: now } }),
    prisma.activity.create({ data: { contactId: c.id, userId, type: "DISCOUNT_CHANGE", data: { from: c.discountPct, to: pct }, createdAt: now } }),
  ]);
  return { ok: true };
}

export const COMMENT_MAX = 500;

/** Kurzkommentar in der Tabelle; jede Änderung steht in der Kundenhistorie. */
export async function setLeadComment(userId: string, contactId: string, text: string, now = new Date()): Promise<FieldResult> {
  const value = text.trim();
  if (value.length > COMMENT_MAX) return { ok: false, error: "INVALID" };
  const c = await contact(contactId);
  if (!c) return { ok: false, error: "NOT_FOUND" };
  if ((c.leadComment ?? "") === value) return { ok: true };
  await prisma.$transaction([
    prisma.contact.update({
      where: { id: c.id },
      data: { leadComment: value || null, leadCommentAt: value ? now : null, leadCommentById: value ? userId : null, lastActionAt: now },
    }),
    prisma.activity.create({ data: { contactId: c.id, userId, type: "COMMENT", body: value || null, data: value ? {} : { cleared: true }, createdAt: now } }),
  ]);
  return { ok: true };
}

export const MAX_QTY = 10;

/** Menge des gewählten Produkts (1–10); Änderung in der Kundenhistorie als Produktänderung „1 × X → 2 × X“. */
export async function setLeadQuantity(userId: string, contactId: string, qty: number, now = new Date()): Promise<FieldResult> {
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { ok: false, error: "INVALID" };
  const c = await contact(contactId);
  if (!c) return { ok: false, error: "NOT_FOUND" };
  if (c.productQty === qty) return { ok: true };
  const name = c.product?.name ?? "—";
  await prisma.$transaction([
    prisma.contact.update({ where: { id: c.id }, data: { productQty: qty, lastActionAt: now } }),
    prisma.activity.create({
      data: { contactId: c.id, userId, type: "PRODUCT_CHANGE", data: { from: `${c.productQty} × ${name}`, to: `${qty} × ${name}` }, createdAt: now },
    }),
  ]);
  return { ok: true };
}
