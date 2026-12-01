"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LeadStatus } from "@prisma/client";
import { auth } from "@/auth";
import { setLeadStatus } from "./status";
import { setLeadComment, setLeadDiscount, setLeadProduct, setLeadQuantity } from "./fields";
import { leadDetails } from "./details";
import { createLead } from "./create";
import { isLockedFor, LOCKED } from "./lock";
import { reassignLead } from "./assign";
import { TRACKING_KINDS } from "@/config/messages";
import { addOfferItem, offerSummary, removeOfferItem, updateOfferItem } from "./offer-items";
import { confirmHandoff, draftMessage, prepareHandoff, sendMessage } from "@/modules/messages/service";
import { createInvoice, invoiceDraft } from "@/modules/invoices/service";
import { companySender, senderFor } from "@/modules/messages/sender";

async function me() {
  const s = await auth();
  if (!s?.user?.id) throw new Error("Nicht angemeldet");
  return s.user;
}
const id = z.string().min(1);
const kind = z.enum(["RECHNUNG", "EMAIL", "MAHNUNG", "SMS", "WHATSAPP", "TRACKING", "TRACKING_SMS", "TRACKING_WHATSAPP"]);
const refresh = () => revalidatePath("/agent", "layout");

export async function setLeadStatusAction(input: { contactId: string; status: LeadStatus; callbackAt?: string | null }) {
  const u = await me();
  if (await isLockedFor(u.role, String(input.contactId))) return LOCKED;
  const at = input.callbackAt ? new Date(input.callbackAt) : null;
  const callbackAt = at && !isNaN(at.getTime()) ? at : null;
  const status = z.nativeEnum(LeadStatus).parse(input.status);
  // „Bestellung“ entsteht durch die vom Administrator bestätigte Zahlung — Operatoren können sie nicht wählen
  if (status === "WON" && u.role !== "ADMIN") return { ok: false as const, error: "FORBIDDEN" as const };
  const contactId = id.parse(input.contactId);
  const r = await setLeadStatus(u.id, contactId, status, { callbackAt });
  refresh();
  return r;
}

export async function setLeadProductAction(contactId: string, productId: string | null) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return LOCKED;
  const r = await setLeadProduct(u.id, id.parse(contactId), productId ? id.parse(productId) : null);
  refresh();
  return r;
}

export async function setLeadDiscountAction(contactId: string, pct: number | null) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return LOCKED;
  const r = await setLeadDiscount(u.id, id.parse(contactId), pct === null ? null : z.number().int().parse(pct));
  refresh();
  return r;
}

export async function setLeadQuantityAction(contactId: string, qty: number) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return LOCKED;
  const r = await setLeadQuantity(u.id, id.parse(contactId), z.number().int().parse(qty));
  refresh();
  return r;
}

export async function setLeadCommentAction(contactId: string, text: string) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return LOCKED;
  const r = await setLeadComment(u.id, id.parse(contactId), z.string().parse(text));
  refresh();
  return r;
}

export async function leadDetailsAction(contactId: string) {
  const u = await me();
  return leadDetails(id.parse(contactId), u.id);
}

export async function draftMessageAction(contactId: string, k: string, orderId?: string | null, invoiceId?: string | null) {
  const u = await me();
  const d = await draftMessage(id.parse(contactId), kind.parse(k), u.name ?? "", orderId ?? null, invoiceId ?? null);
  // Absender zur Anzeige: eigenes Postfach des Operators, sonst Firmenabsender
  return d && { ...d, from: (await senderFor(u.id!))?.from ?? companySender() };
}

const msg = z.object({
  contactId: id,
  kind,
  subject: z.string().max(300).nullish(),
  body: z.string().max(10000),
  orderId: z.string().nullish(),
  invoiceId: z.string().nullish(),
  confirmedWithoutConsent: z.boolean().optional(),
});

export async function sendMessageAction(input: z.infer<typeof msg>) {
  const u = await me();
  if (!(TRACKING_KINDS as readonly string[]).includes(String(input.kind)) && (await isLockedFor(u.role, String(input.contactId)))) return LOCKED;
  const r = await sendMessage(u.id, msg.parse(input));
  refresh();
  return r;
}

export async function prepareHandoffAction(input: z.infer<typeof msg>) {
  const u = await me();
  if (!(TRACKING_KINDS as readonly string[]).includes(String(input.kind)) && (await isLockedFor(u.role, String(input.contactId)))) return LOCKED;
  const r = await prepareHandoff(u.id, msg.parse(input));
  refresh();
  return r;
}

export async function confirmHandoffAction(activityId: string) {
  const u = await me();
  const r = await confirmHandoff(u.id, id.parse(activityId));
  refresh();
  return r;
}

export async function invoiceDraftAction(contactId: string, orderId?: string | null) {
  await me();
  return invoiceDraft(id.parse(contactId), orderId ?? null);
}

export async function createInvoiceAction(
  input: { contactId: string; fromOffer: true } | { contactId: string; orderId?: string | null; description: string; quantity: number; unitPrice: number; discountPct?: number | null },
) {
  const u = await me();
  if (await isLockedFor(u.role, String(input.contactId))) return LOCKED;
  if ("fromOffer" in input) {
    const r = await createInvoice(u.id, { contactId: id.parse(input.contactId), fromOffer: true });
    refresh();
    return r;
  }
  const r = await createInvoice(u.id, {
    contactId: id.parse(input.contactId),
    orderId: input.orderId ?? null,
    description: z.string().max(300).parse(input.description),
    quantity: z.number().int().parse(input.quantity),
    unitPrice: z.number().finite().parse(input.unitPrice),
    discountPct: input.discountPct == null ? null : z.number().int().min(0).max(5).parse(input.discountPct),
  });
  refresh();
  return r;
}

// ── Angebot in der Kundenkarte (rechte Seite) ──
const discountZ = z.number().int().min(1).max(5).nullable();

export async function addOfferItemAction(contactId: string, productId: string) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return { ...LOCKED, offer: await offerSummary(String(contactId)) };
  const cid = id.parse(contactId);
  const r = await addOfferItem(u.id, cid, id.parse(productId));
  refresh();
  return { ...r, offer: await offerSummary(cid) };
}

export async function updateOfferItemAction(contactId: string, itemId: string, change: { quantity?: number; discountPct?: number | null }) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return { ...LOCKED, offer: await offerSummary(String(contactId)) };
  const r = await updateOfferItem(u.id, id.parse(itemId), {
    ...(change.quantity !== undefined ? { quantity: z.number().int().parse(change.quantity) } : {}),
    ...(change.discountPct !== undefined ? { discountPct: discountZ.parse(change.discountPct) } : {}),
  });
  refresh();
  return { ...r, offer: await offerSummary(id.parse(contactId)) };
}

export async function removeOfferItemAction(contactId: string, itemId: string) {
  const u = await me();
  if (await isLockedFor(u.role, String(contactId))) return { ...LOCKED, offer: await offerSummary(String(contactId)) };
  const r = await removeOfferItem(u.id, id.parse(itemId));
  refresh();
  return { ...r, offer: await offerSummary(id.parse(contactId)) };
}

// ── Neuer Lead (Reiter „Leads“, auch für unbekannte Anrufer) ──
const newLead = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().max(200).optional(),
  locale: z.enum(["de", "ru", "en"]).optional(),
  source: z.enum(["MANUAL", "INBOUND_CALL"]).optional(),
});

export async function createLeadAction(input: z.infer<typeof newLead>) {
  const u = await me();
  const r = await createLead(u.id, newLead.parse(input));
  refresh();
  return r;
}

/** Nur Administrator: Lead einem anderen Operator zuweisen. */
export async function reassignLeadAction(contactId: string, ownerId: string) {
  const u = await me();
  if (u.role !== "ADMIN") return { ok: false as const, error: "FORBIDDEN" as const };
  const r = await reassignLead(u.id, id.parse(contactId), id.parse(ownerId));
  refresh();
  return r;
}
