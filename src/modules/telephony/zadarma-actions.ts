"use server";

import { auth } from "@/auth";
import { audit } from "@/lib/audit";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { setOperatorExtension, zadarmaCheck, zadarmaRecentCalls } from "./zadarma";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  return s.user;
}

export async function zadarmaCheckAction() {
  const u = await admin();
  const r = await zadarmaCheck();
  await audit({ userId: u.id, action: "zadarma_check", entityType: "Telephony", meta: { ok: r.ok } });
  return r;
}

export async function zadarmaCallsAction() {
  await admin();
  return zadarmaRecentCalls(7);
}

export async function setExtensionAction(userId: string, extension: string) {
  const u = await admin();
  const r = await setOperatorExtension(u.id, z.string().min(1).parse(userId), z.string().max(20).parse(extension));
  revalidatePath("/agent");
  return r;
}
