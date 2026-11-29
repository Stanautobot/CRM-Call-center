import type { ContactSource, Locale } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/lib/audit";

export type CreateLeadError = "REQUIRED" | "INVALID_NUMBER" | "INVALID_EMAIL" | "PHONE_EXISTS";
export type CreateLeadResult =
  | { ok: true; id: string; customerNo: number }
  | { ok: false; error: CreateLeadError; existing?: { id: string; customerNo: number } };

/** Neuen Lead direkt im Bereich „Leads“ anlegen (z. B. unbekannter Anrufer). Betreuer = anlegender Agent. */
export async function createLead(
  userId: string,
  input: { firstName?: string; lastName?: string; phone?: string; email?: string; locale?: Locale; source?: ContactSource },
): Promise<CreateLeadResult> {
  const firstName = input.firstName?.trim().slice(0, 100) || null;
  const lastName = input.lastName?.trim().slice(0, 100) || null;
  const email = input.email?.trim().toLowerCase().slice(0, 200) || null;
  const raw = input.phone?.trim().slice(0, 40) || "";
  if (!firstName && !lastName) return { ok: false, error: "REQUIRED" };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "INVALID_EMAIL" };
  let e164: string | null = null;
  if (raw) {
    e164 = normalizePhone(raw);
    if (!e164) return { ok: false, error: "INVALID_NUMBER" };
    const existing = await prisma.phone.findUnique({ where: { e164 }, include: { contact: { select: { id: true, customerNo: true, deletedAt: true } } } });
    if (existing && !existing.contact.deletedAt) return { ok: false, error: "PHONE_EXISTS", existing: { id: existing.contact.id, customerNo: existing.contact.customerNo } };
  }
  const c = await prisma.contact.create({
    data: {
      firstName,
      lastName,
      email,
      locale: input.locale ?? "de",
      source: input.source ?? "MANUAL",
      ownerId: userId,
      lastActionAt: new Date(),
      phones: e164 ? { create: [{ e164, raw, isPrimary: true }] } : undefined,
    },
  });
  await audit({ userId, action: "create", entityType: "Contact", entityId: c.id, meta: { via: "leads" } });
  return { ok: true, id: c.id, customerNo: c.customerNo };
}
