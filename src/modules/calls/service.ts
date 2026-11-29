import type { AgentStatus, CallDirection, Disposition } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/lib/audit";
import { getTelephony } from "@/telephony";
import { formatDialNumber } from "@/telephony/dial";
import { applyCallToLead, closeOpenCallbacks, dispositionForLeadStatus } from "@/modules/leads/status";
import type { LeadStatus } from "@prisma/client";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { applyCallToCampaign } from "@/modules/campaigns/queue";
import { changeStatus } from "@/modules/agents/status";

export type CallError = "INVALID_NUMBER" | "DO_NOT_CALL" | "NO_CONSENT" | "ACTIVE_CALL_EXISTS" | "NOT_FOUND" | "NOT_ACTIVE";
export type Result<T> = { ok: true; data: T } | { ok: false; error: CallError; callId?: string };

/** Ergebnisse, bei denen kein Gespräch stattfand. */
export const NOT_REACHED: Disposition[] = ["NO_ANSWER", "BUSY", "VOICEMAIL", "WRONG_NUMBER"];

/** Ergebnis-Buttons je Richtung (Reihenfolge = Anzeige). */
export const DISPOSITIONS: Record<CallDirection, Disposition[]> = {
  OUTBOUND: ["SUCCESS", "CONNECTED", "CALLBACK", "NOT_INTERESTED", "NO_ANSWER", "BUSY", "VOICEMAIL", "WRONG_NUMBER", "DO_NOT_CALL"],
  INBOUND: ["RESOLVED", "ESCALATED", "CALLBACK", "CONNECTED", "WRONG_NUMBER", "DO_NOT_CALL"],
};

export async function isOnDoNotCallList(e164: string) {
  return (await prisma.doNotCall.count({ where: { e164 } })) > 0;
}

/**
 * Anruf beginnen (Stufe 0: Agent klickt auf Nummer bzw. nimmt eingehenden Anruf an).
 * Sperrliste wird HIER auf dem Server geprüft — nicht nur in der Oberfläche.
 */
export async function startCall(input: {
  agentId: string;
  number: string;
  direction: CallDirection;
  contactId?: string | null;
  campaignId?: string | null;
  now?: Date;
}): Promise<Result<{ callId: string; e164: string; dialLink: string | null; copyText: string | null }>> {
  const e164 = normalizePhone(input.number);
  if (!e164) return { ok: false, error: "INVALID_NUMBER" };

  if (input.direction === "OUTBOUND" && (await isOnDoNotCallList(e164))) {
    await audit({ userId: input.agentId, action: "dial_blocked_dnc", entityType: "Phone", meta: { e164 } });
    return { ok: false, error: "DO_NOT_CALL" };
  }

  // Der Anruf selbst läuft im Zoiper: ein vergessener offener Anruf blockiert nichts, er wird ohne Ergebnis geschlossen.
  await autoCloseOpenCalls(input.agentId, input.now ?? new Date());

  let contactId = input.contactId ?? null;
  if (!contactId) {
    const phone = await prisma.phone.findUnique({ where: { e164 }, select: { contactId: true } });
    contactId = phone?.contactId ?? null;
  }

  // Kampagnenanruf = Werbeanruf: B2C nur mit Einwilligung (UWG §7) — auch hier serverseitig erzwungen.
  if (input.campaignId && input.direction === "OUTBOUND") {
    const contact = contactId ? await prisma.contact.findUnique({ where: { id: contactId }, include: { consents: true } }) : null;
    if (!contact || !marketingCallAllowed(contact)) {
      await audit({ userId: input.agentId, action: "dial_blocked_consent", entityType: "Contact", entityId: contactId, meta: { e164 } });
      return { ok: false, error: "NO_CONSENT" };
    }
  }

  const telephony = getTelephony();
  const now = input.now ?? new Date();
  const call = await prisma.$transaction(async (tx) => {
    const c = await tx.call.create({
      data: {
        direction: input.direction,
        e164,
        agentId: input.agentId,
        contactId,
        campaignId: input.campaignId ?? null,
        startedAt: now,
        provider: telephony.id,
      },
    });
    await changeStatus(tx, input.agentId, "ON_CALL", now);
    return c;
  });

  return {
    ok: true,
    data: {
      callId: call.id,
      e164,
      ...(input.direction === "OUTBOUND" ? await dialInfo(telephony, input.agentId, e164) : { dialLink: null, copyText: null }),
    },
  };
}

/** Link + Text für die Zwischenablage nach den Wählparametern des Agenten. */
async function dialInfo(telephony: ReturnType<typeof getTelephony>, agentId: string, e164: string) {
  const u = await prisma.user.findUnique({ where: { id: agentId }, select: { dialScheme: true, dialFormat: true, sipDomain: true, copyOnDial: true } });
  const prefs = { scheme: u?.dialScheme ?? "TEL", format: u?.dialFormat ?? "E164", sipDomain: u?.sipDomain } as const;
  return {
    dialLink: telephony.dialLink(e164, prefs),
    copyText: u?.copyOnDial === false ? null : formatDialNumber(e164, prefs.format),
  };
}

/** Anruf mit Ergebnis abschließen. Agent geht in Nachbearbeitung (WRAP_UP). */
export async function completeCall(input: {
  callId: string;
  agentId: string;
  disposition: Disposition;
  note?: string | null;
  callbackAt?: Date | null;
  now?: Date;
  /** Abschluss über den Lead-Status in der Tabelle: Status, Rückruf-Aufgabe und Sperrliste setzt dann setLeadStatus. */
  viaLeadStatus?: boolean;
  /** danach direkt „verfügbar“ statt Nachbearbeitung */
  thenAvailable?: boolean;
}): Promise<Result<{ callId: string; taskId?: string }>> {
  const call = await prisma.call.findUnique({ where: { id: input.callId }, include: { contact: true } });
  if (!call || call.agentId !== input.agentId) return { ok: false, error: "NOT_FOUND" };
  if (call.state !== "IN_PROGRESS") return { ok: false, error: "NOT_ACTIVE" };

  const now = input.now ?? new Date();
  const durationSec = NOT_REACHED.includes(input.disposition)
    ? 0
    : Math.max(0, Math.round((now.getTime() - call.startedAt.getTime()) / 1000));

  const taskId = await prisma.$transaction(async (tx) => {
    await tx.call.update({
      where: { id: call.id },
      data: { state: "COMPLETED", endedAt: now, durationSec, disposition: input.disposition, note: input.note?.trim() || null },
    });
    await changeStatus(tx, input.agentId, "WRAP_UP", now);

    await applyCallToCampaign(tx, call, input.disposition, now, input.callbackAt);
    if (input.viaLeadStatus) {
      if (call.contactId) await tx.contact.update({ where: { id: call.contactId }, data: { lastContactAt: now, lastActionAt: now } });
    } else {
      await applyCallToLead(tx, call.contactId, input.disposition, now, input.agentId);
    }

    if (input.disposition === "DO_NOT_CALL") {
      await tx.doNotCall.upsert({
        where: { e164: call.e164 },
        update: {},
        create: { e164: call.e164, reason: input.note?.trim() || "Ergebnis: Nicht mehr anrufen", createdBy: input.agentId },
      });
    }

    if (input.disposition === "CALLBACK" && !input.viaLeadStatus) {
      if (call.contactId) await closeOpenCallbacks(tx, call.contactId, now); // neuer Termin ersetzt den alten
      const dueAt = input.callbackAt ?? new Date(now.getTime() + 24 * 3600_000);
      const name = call.contact ? [call.contact.firstName, call.contact.lastName].filter(Boolean).join(" ") : call.e164;
      const task = await tx.task.create({
        data: {
          type: "CALLBACK",
          title: `Rückruf ${name}`,
          dueAt,
          contactId: call.contactId,
          assigneeId: input.agentId,
          createdById: input.agentId,
        },
      });
      return task.id;
    }
    return undefined;
  });

  await audit({ userId: input.agentId, action: "call_completed", entityType: "Call", entityId: call.id, meta: { disposition: input.disposition, viaLeadStatus: !!input.viaLeadStatus } });
  if (input.thenAvailable) await prisma.$transaction((tx) => changeStatus(tx, input.agentId, "AVAILABLE", now));
  return { ok: true, data: { callId: call.id, taskId } };
}

/**
 * Lead-Tabelle: Agent setzt den Status eines Leads, mit dem er gerade telefoniert → laufender Anruf wird mit
 * passendem Ergebnis abgeschlossen (Kampagne, Berichte), Agent danach verfügbar. Kein laufender Anruf → nichts.
 */
export async function closeCallForLead(agentId: string, contactId: string, status: LeadStatus, callbackAt?: Date | null, now: Date = new Date()) {
  const call = await prisma.call.findFirst({ where: { agentId, contactId, state: "IN_PROGRESS" }, select: { id: true, direction: true, ticketId: true } });
  if (!call) return null;
  const disposition = call.direction === "INBOUND" ? inboundDisposition(status, !!call.ticketId) : dispositionForLeadStatus(status);
  return completeCall({ callId: call.id, agentId, disposition, callbackAt, now, viaLeadStatus: true, thenAvailable: true });
}

/** Eingehender (Service-)Anruf: Ticket angelegt → eskaliert, sonst gelöst — außer Rückruf/Falsche Nummer/Nicht anrufen. */
export function inboundDisposition(status: LeadStatus, hasTicket: boolean): Disposition {
  if (status === "CALLBACK" || status === "WRONG_NUMBER" || status === "DO_NOT_CALL") return status;
  return hasTicket ? "ESCALATED" : "RESOLVED";
}

/**
 * Offene Anrufe des Agenten ohne Ergebnis schließen (Agent hat keinen Lead-Status gewählt).
 * Kein Ergebnis → zählt in keiner Kennzahl (AHT, Erreichbarkeit, Konversion); Dauer unbekannt.
 */
export async function autoCloseOpenCalls(agentId: string, now: Date = new Date()) {
  const open = await prisma.call.findMany({ where: { agentId, state: "IN_PROGRESS" }, select: { id: true } });
  if (!open.length) return 0;
  await prisma.call.updateMany({
    where: { id: { in: open.map((c) => c.id) }, state: "IN_PROGRESS" },
    data: { state: "COMPLETED", endedAt: now, durationSec: null, disposition: null },
  });
  for (const c of open) await audit({ userId: agentId, action: "call_auto_closed", entityType: "Call", entityId: c.id });
  return open.length;
}

/** Anruf eines unbekannten Anrufers dem neu angelegten Kontakt zuordnen (gleiche Nummer, noch offen). */
export async function attachOpenCallToContact(agentId: string, contactId: string, numbers: string[]) {
  if (!numbers.length) return 0;
  const r = await prisma.call.updateMany({ where: { agentId, state: "IN_PROGRESS", contactId: null, e164: { in: numbers } }, data: { contactId } });
  return r.count;
}

/** Agentenstatus manuell setzen. Ein offener Anruf wird dabei ohne Ergebnis geschlossen. */
export async function setAgentStatus(agentId: string, status: AgentStatus, now: Date = new Date()): Promise<Result<{ status: AgentStatus }>> {
  if (status === "ON_CALL") return { ok: false, error: "NOT_ACTIVE" }; // ON_CALL nur über startCall
  await autoCloseOpenCalls(agentId, now);
  await prisma.$transaction((tx) => changeStatus(tx, agentId, status, now));
  return { ok: true, data: { status } };
}

export async function getActiveCall(agentId: string) {
  return prisma.call.findFirst({
    where: { agentId, state: "IN_PROGRESS" },
    include: { contact: { include: { phones: true } } },
  });
}
