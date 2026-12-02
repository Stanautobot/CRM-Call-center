"use server";

import { auth } from "@/auth";
import { audit } from "@/lib/audit";
import { zadarmaCheck, zadarmaRecentCalls } from "./zadarma";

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
