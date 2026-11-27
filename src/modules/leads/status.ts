import type { Disposition, LeadStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { marketingCallAllowed } from "@/modules/contacts/consent";

type Tx = Prisma.TransactionClient;

/** Startseite: Kacheln (Reihenfolge wie im Entwurf). */
export const LEAD_BUCKETS: LeadStatus[] = ["NEW", "NO_ANSWER", "CALLBACK", "OFFER_SENT", "EMAIL_SENT"];

/** Auswahl im Dropdown (manuell setzbar). NEW ist nur Ausgangszustand. */
export const MANUAL_STATUSES: LeadStatus[] = [
  "IN_PROGRESS",
  "NO_ANSWER",
  "CALLBACK",
  "INTERESTED",
  "MEETING_SCHEDULED",
  "OFFER_SENT",
  "EMAIL_SENT",
  "WON",
  "NOT_INTERESTED",
  "WRONG_NUMBER",
  "DO_NOT_CALL",
];

/** Anrufergebnis → Lead-Status. null = Status bleibt (z. B. Support-Anruf). */
export function leadStatusForDisposition(d: Disposition): LeadStatus | null {
  switch (d) {
    case "NO_ANSWER":
    case "BUSY":
    case "VOICEMAIL":
      return "NO_ANSWER";
    case "CALLBACK":
      return "CALLBACK";
    case "NOT_INTERESTED":
      return "NOT_INTERESTED";
    case "WRONG_NUMBER":
      return "WRONG_NUMBER";
    case "DO_NOT_CALL":
      return "DO_NOT_CALL";
    case "SUCCESS":
      return "WON";
    case "CONNECTED":
      return "IN_PROGRESS";
    default:
      return null; // RESOLVED, ESCALATED: Support, kein Vertriebsstatus
  }
}

/** Nach Anrufabschluss (in derselben Transaktion wie der Anruf). */
export async function applyCallToLead(tx: Tx, contactId: string | null, d: Disposition, now: Date) {
  if (!contactId) return;
  const status = leadStatusForDisposition(d);
  await tx.contact.update({
    where: { id: contactId },
    data: { lastContactAt: now, ...(status ? { leadStatus: status, leadStatusAt: now } : {}) },
  });
}

export type LeadError = "NOT_FOUND" | "INVALID" | "DO_NOT_CALL" | "NO_CONSENT";

/** Manuelle Änderung im Dropdown. DO_NOT_CALL → Sperrliste, CALLBACK → Rückruf-Aufgabe. */
export async function setLeadStatus(
  userId: string,
  contactId: string,
  status: LeadStatus,
  opts: { callbackAt?: Date | null; now?: Date } = {},
): Promise<{ ok: true } | { ok: false; error: LeadError }> {
  if (!MANUAL_STATUSES.includes(status)) return { ok: false, error: "INVALID" };
  const now = opts.now ?? new Date();
  const c = await prisma.contact.findFirst({ where: { id: contactId, deletedAt: null }, include: { phones: true } });
  if (!c) return { ok: false, error: "NOT_FOUND" };

  await prisma.$transaction(async (tx) => {
    await tx.contact.update({ where: { id: c.id }, data: { leadStatus: status, leadStatusAt: now } });
    if (status === "DO_NOT_CALL") {
      for (const p of c.phones) {
        await tx.doNotCall.upsert({ where: { e164: p.e164 }, update: {}, create: { e164: p.e164, reason: "Lead-Status: Nicht mehr anrufen", createdBy: userId } });
      }
    }
    if (status === "CALLBACK") {
      await tx.task.create({
        data: {
          type: "CALLBACK",
          title: `Rückruf ${[c.firstName, c.lastName].filter(Boolean).join(" ")}`,
          dueAt: opts.callbackAt ?? new Date(now.getTime() + 24 * 3600_000),
          contactId: c.id,
          assigneeId: c.ownerId ?? userId,
          createdById: userId,
        },
      });
    }
  });
  await audit({ userId, action: "lead_status", entityType: "Contact", entityId: c.id, meta: { from: c.leadStatus, to: status } });
  return { ok: true };
}

export type Channel = "EMAIL" | "SMS" | "WHATSAPP";
const EARLY: LeadStatus[] = ["NEW", "IN_PROGRESS", "NO_ANSWER"];

/**
 * E-Mail / SMS / WhatsApp an einen Lead (Link öffnet das Programm des Agenten).
 * SMS/WhatsApp: nicht an Nummern auf der Sperrliste. B2C ohne Einwilligung nur nach Bestätigung (Servicezweck).
 */
export async function contactLead(
  userId: string,
  contactId: string,
  channel: Channel,
  opts: { confirmedWithoutConsent?: boolean; now?: Date } = {},
): Promise<{ ok: true; target: string } | { ok: false; error: LeadError }> {
  const now = opts.now ?? new Date();
  const c = await prisma.contact.findFirst({
    where: { id: contactId, deletedAt: null },
    include: { phones: { orderBy: { isPrimary: "desc" } }, consents: true },
  });
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const target = channel === "EMAIL" ? c.email : c.phones[0]?.e164;
  if (!target) return { ok: false, error: "INVALID" };
  if (channel !== "EMAIL" && (await prisma.doNotCall.count({ where: { e164: { in: c.phones.map((p) => p.e164) } } }))) {
    return { ok: false, error: "DO_NOT_CALL" };
  }
  if (!marketingCallAllowed(c) && !opts.confirmedWithoutConsent) return { ok: false, error: "NO_CONSENT" };

  await prisma.contact.update({
    where: { id: c.id },
    data: {
      lastContactAt: now,
      ...(channel === "EMAIL" && EARLY.includes(c.leadStatus) ? { leadStatus: "EMAIL_SENT" as const, leadStatusAt: now } : {}),
    },
  });
  await audit({ userId, action: `contact_${channel.toLowerCase()}`, entityType: "Contact", entityId: c.id, meta: { withoutConsent: !marketingCallAllowed(c) } });
  return { ok: true, target };
}

export type LeadScope = { ownerId?: string | null };

export async function leadCounts(scope: LeadScope) {
  const rows = await prisma.contact.groupBy({
    by: ["leadStatus"],
    where: { deletedAt: null, ...(scope.ownerId ? { ownerId: scope.ownerId } : {}) },
    _count: true,
  });
  return Object.fromEntries(rows.map((r) => [r.leadStatus, r._count])) as Partial<Record<LeadStatus, number>>;
}

export const PAGE_SIZE = 50;

export async function listLeads(scope: LeadScope, filter: { status?: LeadStatus | null; q?: string; page?: number }) {
  const q = filter.q?.trim();
  const where: Prisma.ContactWhereInput = {
    deletedAt: null,
    ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
    ...(filter.status ? { leadStatus: filter.status } : {}),
    ...(q
      ? {
          OR: [
            { firstName: { contains: q, mode: "insensitive" } },
            { lastName: { contains: q, mode: "insensitive" } },
            { company: { name: { contains: q, mode: "insensitive" } } },
            { phones: { some: { e164: { contains: q.replace(/\D/g, "").replace(/^0/, "49") || q } } } },
          ],
        }
      : {}),
  };
  const page = Math.max(1, filter.page ?? 1);
  const [total, rows] = await Promise.all([
    prisma.contact.count({ where }),
    prisma.contact.findMany({
      where,
      // Rückrufe nach Fälligkeit, sonst zuletzt kontaktierte zuerst, neue Leads in Importreihenfolge
      orderBy: filter.status === "NEW" ? [{ createdAt: "asc" }] : [{ lastContactAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        company: true,
        phones: { orderBy: { isPrimary: "desc" } },
        consents: true,
        owner: { select: { name: true } },
        // nächster offener Rückruf (Anzeige „wann zurückrufen“)
        tasks: { where: { status: "OPEN", type: "CALLBACK" }, orderBy: { dueAt: "asc" }, take: 1, select: { dueAt: true } },
      },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), rows };
}
