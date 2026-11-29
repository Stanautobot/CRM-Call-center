import { prisma } from "@/lib/db";
import { MAX_QTY, setMainProduct, updateMainItem } from "./offer-items";

export type FieldResult = { ok: true } | { ok: false; error: "NOT_FOUND" | "INVALID" };

async function contact(id: string) {
  return prisma.contact.findFirst({ where: { id, deletedAt: null }, include: { product: true } });
}

/** Produkt der Position 1 des Angebots setzen/ändern/entfernen (null). */
export async function setLeadProduct(userId: string, contactId: string, productId: string | null, now = new Date()): Promise<FieldResult> {
  const r = await setMainProduct(userId, contactId, productId, now);
  return r.ok ? r : { ok: false, error: r.error === "NOT_FOUND" ? "NOT_FOUND" : "INVALID" };
}

/** Rabatt 1–5 % oder null für Position 1 (ohne Produkt nicht möglich). */
export async function setLeadDiscount(userId: string, contactId: string, pct: number | null, now = new Date()): Promise<FieldResult> {
  const r = await updateMainItem(userId, contactId, { discountPct: pct }, now);
  return r.ok ? r : { ok: false, error: r.error === "NOT_FOUND" ? "NOT_FOUND" : "INVALID" };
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

export { MAX_QTY };

/** Menge der Position 1 (1–10); Änderung in der Kundenhistorie als „1 × X → 2 × X“. */
export async function setLeadQuantity(userId: string, contactId: string, qty: number, now = new Date()): Promise<FieldResult> {
  const r = await updateMainItem(userId, contactId, { quantity: qty }, now);
  return r.ok ? r : { ok: false, error: r.error === "NOT_FOUND" ? "NOT_FOUND" : "INVALID" };
}
