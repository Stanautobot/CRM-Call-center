"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DialNumberFormat, DialScheme, Role } from "@prisma/client";
import { isValidSipDomain } from "@/telephony/dial";
import { prisma } from "@/lib/db";
import { auth } from "@/auth";
import { changeOwnPassword, createUser, resetPassword, setActive } from "./service";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN") throw new Error("Kein Zugriff");
  return s.user;
}

export type UserFormState = { error?: string; password?: string; email?: string; ok?: boolean } | undefined;

export async function createUserAction(_p: UserFormState, fd: FormData): Promise<UserFormState> {
  const me = await admin();
  const r = await createUser(me.id, {
    name: String(fd.get("name") ?? ""),
    email: String(fd.get("email") ?? ""),
    role: z.nativeEnum(Role).parse(fd.get("role")),
    extension: String(fd.get("extension") ?? ""),
  });
  revalidatePath("/admin");
  return r.ok ? { password: r.password, email: String(fd.get("email")).trim().toLowerCase() } : { error: r.error };
}

export async function resetPasswordAction(_p: UserFormState, fd: FormData): Promise<UserFormState> {
  const me = await admin();
  const password = await resetPassword(me.id, String(fd.get("userId")));
  return { password };
}

export async function toggleActiveAction(fd: FormData) {
  const me = await admin();
  await setActive(me.id, String(fd.get("userId")), fd.get("active") === "1");
  revalidatePath("/admin");
}

export async function changePasswordAction(_p: UserFormState, fd: FormData): Promise<UserFormState> {
  const s = await auth();
  if (!s?.user?.id) throw new Error("Nicht angemeldet");
  if (fd.get("next") !== fd.get("repeat")) return { error: "MISMATCH" };
  const r = await changeOwnPassword(s.user.id, String(fd.get("current") ?? ""), String(fd.get("next") ?? ""));
  return r.ok ? { ok: true } : { error: r.error };
}

export async function setDialPrefsAction(_p: UserFormState, fd: FormData): Promise<UserFormState> {
  const s = await auth();
  if (!s?.user?.id) throw new Error("Nicht angemeldet");
  const domain = String(fd.get("sipDomain") ?? "").trim().toLowerCase().replace(/^sip:/, "");
  if (domain && !isValidSipDomain(domain)) return { error: "DOMAIN" };
  await prisma.user.update({
    where: { id: s.user.id },
    data: {
      dialScheme: z.nativeEnum(DialScheme).parse(fd.get("dialScheme")),
      dialFormat: z.nativeEnum(DialNumberFormat).parse(fd.get("dialFormat")),
      sipDomain: domain || null,
      copyOnDial: fd.get("copyOnDial") === "on",
    },
  });
  revalidatePath("/account");
  return { ok: true };
}
