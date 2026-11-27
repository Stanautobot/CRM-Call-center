import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Locale, Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; // ohne verwechselbare Zeichen
export const MIN_PASSWORD = 10;

/** Startpasswort: 14 Zeichen, kryptografisch zufällig, gut ablesbar. */
export function generatePassword(len = 14) {
  return Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

export type UserError = "EMAIL_EXISTS" | "EXTENSION_EXISTS" | "INVALID" | "WRONG_PASSWORD" | "TOO_SHORT" | "SELF";

export async function createUser(
  by: string | null,
  input: { name: string; email: string; role: Role; extension?: string | null; languages?: Locale[] },
): Promise<{ ok: true; password: string; id: string } | { ok: false; error: UserError }> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "INVALID" };
  if (await prisma.user.findUnique({ where: { email } })) return { ok: false, error: "EMAIL_EXISTS" };
  const extension = input.extension?.trim() || null;
  if (extension && (await prisma.user.findUnique({ where: { extension } }))) return { ok: false, error: "EXTENSION_EXISTS" };
  const password = generatePassword();
  const u = await prisma.user.create({
    data: { name, email, role: input.role, extension, languages: input.languages ?? ["de"], passwordHash: await bcrypt.hash(password, 12) },
  });
  await audit({ userId: by, action: "create", entityType: "User", entityId: u.id, meta: { role: input.role } });
  return { ok: true, password, id: u.id };
}

export async function resetPassword(by: string, userId: string) {
  const password = generatePassword();
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(password, 12) } });
  await audit({ userId: by, action: "password_reset", entityType: "User", entityId: userId });
  return password;
}

export async function setActive(by: string, userId: string, active: boolean): Promise<{ ok: boolean; error?: UserError }> {
  if (by === userId) return { ok: false, error: "SELF" }; // sich selbst nicht aussperren
  await prisma.user.update({ where: { id: userId }, data: { active, ...(active ? {} : { status: "OFFLINE" }) } });
  await audit({ userId: by, action: active ? "activate" : "deactivate", entityType: "User", entityId: userId });
  return { ok: true };
}

export async function changeOwnPassword(userId: string, current: string, next: string): Promise<{ ok: boolean; error?: UserError }> {
  if (next.length < MIN_PASSWORD) return { ok: false, error: "TOO_SHORT" };
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(current, u.passwordHash))) return { ok: false, error: "WRONG_PASSWORD" };
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(next, 12) } });
  await audit({ userId, action: "password_change", entityType: "User", entityId: userId });
  return { ok: true };
}
