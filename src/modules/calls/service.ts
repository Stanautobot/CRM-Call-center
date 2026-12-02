import type { AgentStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/lib/audit";
import { getTelephony } from "@/telephony";
import { formatDialNumber } from "@/telephony/dial";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { changeStatus } from "@/modules/agents/status";

/**
 * Telefonie-Grundsatz (2026-11-29): Das Gespräch läuft ausschließlich im Zoiper.
 * „Anrufen“ im CRM übergibt nur die Nummer an Zoiper und vermerkt „Anruf gestartet“ im Kundenverlauf.
 * Es wird KEIN Anruf-Datensatz angelegt, kein Timer, kein Ergebnis, kein automatischer Agentenstatus.
 * Das Anrufjournal (Tabelle Call) wird später aus dem Fonial-Journal befüllt (Phase 6).
 */
export type DialError = "INVALID_NUMBER" | "DO_NOT_CALL" | "NO_CONSENT";
export type DialResult =
  | { ok: true; data: { e164: string; contactId: string | null; dialLink: string | null; copyText: string | null } }
  | { ok: false; error: DialError };

export async function isOnDoNotCallList(e164: string) {
  return (await prisma.doNotCall.count({ where: { e164 } })) > 0;
}

/** Klick auf „Anrufen“. Sperrliste und (Kampagne) Einwilligung werden HIER auf dem Server geprüft. */
export async function dial(input: {
  agentId: string;
  number: string;
  contactId?: string | null;
  campaignId?: string | null;
  now?: Date;
}): Promise<DialResult> {
  const e164 = normalizePhone(input.number);
  if (!e164) return { ok: false, error: "INVALID_NUMBER" };

  if (await isOnDoNotCallList(e164)) {
    await audit({ userId: input.agentId, action: "dial_blocked_dnc", entityType: "Phone", meta: { e164 } });
    return { ok: false, error: "DO_NOT_CALL" };
  }

  let contactId = input.contactId ?? null;
  if (!contactId) {
    const phone = await prisma.phone.findUnique({ where: { e164 }, select: { contactId: true } });
    contactId = phone?.contactId ?? null;
  }

  // Kampagnenanruf = Werbeanruf: B2C nur mit Einwilligung (UWG §7)
  if (input.campaignId) {
    const contact = contactId ? await prisma.contact.findUnique({ where: { id: contactId }, include: { consents: true } }) : null;
    if (!contact || !marketingCallAllowed(contact)) {
      await audit({ userId: input.agentId, action: "dial_blocked_consent", entityType: "Contact", entityId: contactId, meta: { e164 } });
      return { ok: false, error: "NO_CONSENT" };
    }
  }

  const now = input.now ?? new Date();
  if (contactId) {
    // Nachweis: Anruf ohne gespeicherte Werbe-Einwilligung (keine Rückfrage mehr, Vorgabe des Auftraggebers 2026-12-02)
    const c = await prisma.contact.findUnique({ where: { id: contactId }, include: { consents: true } });
    const withoutConsent = c ? !marketingCallAllowed(c) : false;
    await prisma.activity.create({
      data: { contactId, userId: input.agentId, type: "CALL_STARTED", data: { e164, campaignId: input.campaignId ?? null, ...(withoutConsent ? { withoutConsent: true } : {}) }, createdAt: now },
    });
  }
  await audit({ userId: input.agentId, action: "dial", entityType: "Contact", entityId: contactId, meta: { e164 } });

  const telephony = getTelephony();
  const u = await prisma.user.findUnique({ where: { id: input.agentId }, select: { dialScheme: true, dialFormat: true, sipDomain: true, copyOnDial: true } });
  const prefs = { scheme: u?.dialScheme ?? "TEL", format: u?.dialFormat ?? "E164", sipDomain: u?.sipDomain } as const;
  return {
    ok: true,
    data: {
      e164,
      contactId,
      dialLink: telephony.dialLink(e164, prefs),
      copyText: u?.copyOnDial === false ? null : formatDialNumber(e164, prefs.format),
    },
  };
}

/** Agentenstatus setzt der Agent selbst (Verfügbar / Pause / Offline). */
export async function setAgentStatus(agentId: string, status: AgentStatus, now: Date = new Date()) {
  if (status === "ON_CALL" || status === "WRAP_UP") return { ok: false as const, error: "INVALID" as const };
  await prisma.$transaction((tx) => changeStatus(tx, agentId, status, now));
  return { ok: true as const, data: { status } };
}
