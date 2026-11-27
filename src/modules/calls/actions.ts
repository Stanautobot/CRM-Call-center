"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AgentStatus, CallDirection, Disposition } from "@prisma/client";
import { auth } from "@/auth";
import { completeCall, setAgentStatus, startCall } from "./service";

async function currentUserId() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Nicht angemeldet");
  return session.user.id;
}

const startSchema = z.object({
  number: z.string().min(1),
  direction: z.nativeEnum(CallDirection),
  contactId: z.string().optional().nullable(),
  campaignId: z.string().optional().nullable(),
});

export async function startCallAction(input: z.infer<typeof startSchema>) {
  const agentId = await currentUserId();
  const data = startSchema.parse(input);
  const res = await startCall({ agentId, ...data });
  revalidatePath("/", "layout");
  return res;
}

const completeSchema = z.object({
  callId: z.string().min(1),
  disposition: z.nativeEnum(Disposition),
  note: z.string().max(5000).optional().nullable(),
  callbackAt: z.string().optional().nullable(), // datetime-local (Europe/Berlin) oder ISO
});

export async function completeCallAction(input: z.infer<typeof completeSchema>) {
  const agentId = await currentUserId();
  const data = completeSchema.parse(input);
  const callbackAt = data.callbackAt ? new Date(data.callbackAt) : null;
  const res = await completeCall({
    agentId,
    callId: data.callId,
    disposition: data.disposition,
    note: data.note,
    callbackAt: callbackAt && !isNaN(callbackAt.getTime()) ? callbackAt : null,
  });
  revalidatePath("/", "layout");
  return res;
}

export async function setStatusAction(status: AgentStatus) {
  const agentId = await currentUserId();
  const res = await setAgentStatus(agentId, z.nativeEnum(AgentStatus).parse(status));
  revalidatePath("/", "layout");
  return res;
}
