import { NextResponse } from "next/server";
import { auth, signOut } from "@/auth";
import { prisma } from "@/lib/db";

/**
 * Beendet die Sitzung eines deaktivierten Benutzers (Aufruf über requireRole).
 * Für aktive Benutzer passiert nichts — so kann der Link nicht zum Abmelden anderer missbraucht werden.
 */
export async function GET(req: Request) {
  const session = await auth();
  const id = session?.user?.id;
  const user = id ? await prisma.user.findUnique({ where: { id }, select: { active: true } }) : null;
  if (id && user?.active) return NextResponse.redirect(new URL("/", req.url));
  await signOut({ redirect: false });
  return NextResponse.redirect(new URL("/login?inactive=1", req.url));
}
