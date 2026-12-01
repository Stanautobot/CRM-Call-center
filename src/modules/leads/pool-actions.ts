"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { assignLeads, createInboundLead } from "./pool";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  return s.user;
}
const refresh = () => revalidatePath("/agent", "layout");

export async function assignLeadsAction(contactIds: string[], ownerIds: string[]) {
  const u = await admin();
  const r = await assignLeads(u.id, z.array(z.string().min(1)).max(1000).parse(contactIds), z.array(z.string().min(1)).min(1).max(50).parse(ownerIds));
  refresh();
  return r;
}

const inbound = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  message: z.string().max(4000).optional(),
  locale: z.enum(["de", "ru", "en"]).optional(),
  consent: z.boolean().optional(),
});

/** Lead aus E-Mail bzw. Webformular von Hand erfassen (bis das Postfach/Formular angebunden ist). */
export async function createInboundLeadAction(source: "EMAIL" | "WEBSITE", input: z.infer<typeof inbound>) {
  const u = await admin();
  const r = await createInboundLead(z.enum(["EMAIL", "WEBSITE"]).parse(source), inbound.parse(input), { userId: u.id, sourceRef: source === "EMAIL" ? "E-Mail (manuell)" : "Webformular (manuell)" });
  refresh();
  return r;
}
