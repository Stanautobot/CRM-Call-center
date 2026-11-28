"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LeadStatus } from "@prisma/client";
import { auth } from "@/auth";
import { setLeadStatus } from "./status";
import { setLeadComment, setLeadDiscount, setLeadProduct } from "./fields";
import { leadDetails } from "./details";
import { confirmHandoff, draftMessage, prepareHandoff, sendMessage } from "@/modules/messages/service";

async function me() {
  const s = await auth();
  if (!s?.user?.id) throw new Error("Nicht angemeldet");
  return s.user;
}
const id = z.string().min(1);
const kind = z.enum(["EMAIL", "MAHNUNG", "SMS", "WHATSAPP"]);
const refresh = () => revalidatePath("/agent", "layout");

export async function setLeadStatusAction(input: { contactId: string; status: LeadStatus; callbackAt?: string | null }) {
  const u = await me();
  const at = input.callbackAt ? new Date(input.callbackAt) : null;
  const r = await setLeadStatus(u.id, id.parse(input.contactId), z.nativeEnum(LeadStatus).parse(input.status), {
    callbackAt: at && !isNaN(at.getTime()) ? at : null,
  });
  refresh();
  return r;
}

export async function setLeadProductAction(contactId: string, productId: string | null) {
  const u = await me();
  const r = await setLeadProduct(u.id, id.parse(contactId), productId ? id.parse(productId) : null);
  refresh();
  return r;
}

export async function setLeadDiscountAction(contactId: string, pct: number | null) {
  const u = await me();
  const r = await setLeadDiscount(u.id, id.parse(contactId), pct === null ? null : z.number().int().parse(pct));
  refresh();
  return r;
}

export async function setLeadCommentAction(contactId: string, text: string) {
  const u = await me();
  const r = await setLeadComment(u.id, id.parse(contactId), z.string().parse(text));
  refresh();
  return r;
}

export async function leadDetailsAction(contactId: string) {
  const u = await me();
  return leadDetails(id.parse(contactId), u.id);
}

export async function draftMessageAction(contactId: string, k: string, orderId?: string | null) {
  const u = await me();
  return draftMessage(id.parse(contactId), kind.parse(k), u.name ?? "", orderId ?? null);
}

const msg = z.object({
  contactId: id,
  kind,
  subject: z.string().max(300).nullish(),
  body: z.string().max(10000),
  orderId: z.string().nullish(),
  confirmedWithoutConsent: z.boolean().optional(),
});

export async function sendMessageAction(input: z.infer<typeof msg>) {
  const u = await me();
  const r = await sendMessage(u.id, msg.parse(input));
  refresh();
  return r;
}

export async function prepareHandoffAction(input: z.infer<typeof msg>) {
  const u = await me();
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
