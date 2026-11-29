"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AgentStatus } from "@prisma/client";
import { auth } from "@/auth";
import { dial, setAgentStatus } from "./service";

async function currentUserId() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Nicht angemeldet");
  return session.user.id;
}

const dialSchema = z.object({
  number: z.string().min(1),
  contactId: z.string().optional().nullable(),
  campaignId: z.string().optional().nullable(),
});

/** „Anrufen“: prüft Sperrliste/Einwilligung, vermerkt „Anruf gestartet“ und liefert den Link für Zoiper. */
export async function dialAction(input: z.infer<typeof dialSchema>) {
  const agentId = await currentUserId();
  return dial({ agentId, ...dialSchema.parse(input) });
}

export async function setStatusAction(status: AgentStatus) {
  const agentId = await currentUserId();
  const res = await setAgentStatus(agentId, z.nativeEnum(AgentStatus).parse(status));
  revalidatePath("/", "layout");
  return res;
}
