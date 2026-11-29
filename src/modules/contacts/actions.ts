"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { ContactSource, Locale } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/lib/audit";
import { attachOpenCallToContact } from "@/modules/calls/service";

export type CreateContactState = { error?: "INVALID_NUMBER" | "PHONE_EXISTS" | "REQUIRED"; existingId?: string } | undefined;

const schema = z.object({
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  locale: z.nativeEnum(Locale).default("de"),
  source: z.nativeEnum(ContactSource).default("MANUAL"),
  notes: z.string().trim().max(5000).optional(),
});

export async function createContactAction(_prev: CreateContactState, formData: FormData): Promise<CreateContactState> {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const data = schema.parse(Object.fromEntries(formData));
  if (!data.lastName && !data.firstName && !data.phone) return { error: "REQUIRED" };

  let e164: string | null = null;
  if (data.phone) {
    e164 = normalizePhone(data.phone);
    if (!e164) return { error: "INVALID_NUMBER" };
    const existing = await prisma.phone.findUnique({ where: { e164 } });
    if (existing) return { error: "PHONE_EXISTS", existingId: existing.contactId };
  }

  const contact = await prisma.contact.create({
    data: {
      firstName: data.firstName || null,
      lastName: data.lastName || null,
      email: data.email ? data.email.toLowerCase() : null,
      locale: data.locale,
      source: data.source,
      notes: data.notes || null,
      ownerId: session.user.id,
      phones: e164 ? { create: [{ e164, raw: data.phone, isPrimary: true }] } : undefined,
    },
  });
  await audit({ userId: session.user.id, action: "create", entityType: "Contact", entityId: contact.id });
  // Unbekannter Anrufer wurde gerade angelegt → laufender Anruf gehört zu diesem Kontakt
  if (e164) await attachOpenCallToContact(session.user.id, contact.id, [e164]);
  redirect(`/contacts/${contact.id}`);
}
