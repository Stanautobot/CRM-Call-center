import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { auth } from "@/auth";
import { homeFor } from "./rbac";
import { prisma } from "./db";

/** Serverseitige Rollenprüfung (zusätzlich zur Middleware). */
export async function requireRole(...roles: Role[]) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // Deaktivierte Benutzer verlieren sofort den Zugriff (nicht erst nach Ablauf der Sitzung)
  const active = await prisma.user.findUnique({ where: { id: session.user.id }, select: { active: true } });
  if (!active?.active) redirect("/api/session/end"); // Sitzung beenden, sonst Umleitungsschleife /login ↔ Startseite
  if (roles.length && !roles.includes(session.user.role)) redirect(`${homeFor(session.user.role)}?forbidden=1`);
  return session.user;
}
