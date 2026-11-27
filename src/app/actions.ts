"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { isLocale, LOCALE_COOKIE } from "@/i18n";
import { auth, signOut } from "@/auth";
import { prisma } from "@/lib/db";
import { changeStatus } from "@/modules/agents/status";

export async function setLocale(formData: FormData) {
  const locale = formData.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function logout() {
  // Beim Abmelden offline gehen (sofern kein Anruf läuft), damit die Produktivzeit stimmt.
  const session = await auth();
  if (session?.user?.id) {
    const id = session.user.id;
    const active = await prisma.call.count({ where: { agentId: id, state: "IN_PROGRESS" } });
    if (!active) await prisma.$transaction((tx) => changeStatus(tx, id, "OFFLINE", new Date()));
  }
  await signOut({ redirectTo: "/login" });
}
