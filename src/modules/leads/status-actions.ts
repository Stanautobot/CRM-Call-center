"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LeadStatus } from "@prisma/client";
import { auth } from "@/auth";
import { contactLead, setLeadStatus } from "./status";

async function userId() {
  const s = await auth();
  if (!s?.user?.id) throw new Error("Nicht angemeldet");
  return s.user.id;
}

export async function setLeadStatusAction(input: { contactId: string; status: LeadStatus; callbackAt?: string | null }) {
  const uid = await userId();
  const status = z.nativeEnum(LeadStatus).parse(input.status);
  const at = input.callbackAt ? new Date(input.callbackAt) : null;
  const r = await setLeadStatus(uid, z.string().parse(input.contactId), status, { callbackAt: at && !isNaN(at.getTime()) ? at : null });
  revalidatePath("/agent", "layout");
  return r;
}

export async function contactLeadAction(input: { contactId: string; channel: "EMAIL" | "SMS" | "WHATSAPP"; confirmed?: boolean }) {
  const uid = await userId();
  const r = await contactLead(uid, z.string().parse(input.contactId), z.enum(["EMAIL", "SMS", "WHATSAPP"]).parse(input.channel), {
    confirmedWithoutConsent: !!input.confirmed,
  });
  revalidatePath("/agent", "layout");
  return r;
}
