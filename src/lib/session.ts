import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { auth } from "@/auth";
import { homeFor } from "./rbac";

/** Serverseitige Rollenprüfung (zusätzlich zur Middleware). */
export async function requireRole(...roles: Role[]) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (roles.length && !roles.includes(session.user.role)) redirect(`${homeFor(session.user.role)}?forbidden=1`);
  return session.user;
}
