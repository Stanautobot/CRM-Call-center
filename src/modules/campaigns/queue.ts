import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { checkEntry, inCallWindow, LOCK_TTL_MS } from "./eligibility";
import { entryAfterCall } from "./outcome";

export type QueueError = "NOT_FOUND" | "OUTSIDE_WINDOW" | "EMPTY";
export type NextResult =
  | { ok: true; data: { entryId: string; contactId: string; e164: string; resumed: boolean } }
  | { ok: false; error: QueueError };

const contactInclude = {
  contact: { include: { consents: true, phones: true } },
} satisfies Prisma.CampaignEntryInclude;

/**
 * Nächsten Kontakt für einen Agenten ausgeben (serverseitig — einzige Stelle, an der Kampagnen-Kontakte verteilt werden).
 * Sperrliste und Einwilligung werden bei jeder Ausgabe frisch geprüft; ungeeignete Einträge werden mit Grund ausgeschlossen.
 */
export async function nextEntry(campaignId: string, agentId: string, now: Date = new Date()): Promise<NextResult> {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return { ok: false, error: "NOT_FOUND" };
  if (!inCallWindow(campaign, now)) return { ok: false, error: "OUTSIDE_WINDOW" };

  const staleBefore = new Date(now.getTime() - LOCK_TTL_MS);
  // Bereits reservierten Eintrag fortsetzen (z. B. Seite neu geladen)
  const mine = await prisma.campaignEntry.findMany({
    where: { campaignId, lockedById: agentId, lockedAt: { gte: staleBefore }, status: { in: ["PENDING", "CALLBACK"] } },
    include: contactInclude,
    take: 1,
  });

  for (let round = 0; round < 20; round++) {
    const batch = mine.length
      ? mine.splice(0)
      : await prisma.campaignEntry.findMany({
          where: {
            campaignId,
            status: { in: ["PENDING", "CALLBACK"] },
            OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
            AND: [{ OR: [{ lockedById: null }, { lockedAt: { lt: staleBefore } }] }],
          },
          // fällige Rückrufe zuerst, dann älteste Wiedervorlage, dann Reihenfolge des Imports
          orderBy: [{ status: "desc" }, { nextAttemptAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
          include: contactInclude,
          take: 50,
        });
    if (batch.length === 0) return { ok: false, error: "EMPTY" };

    const numbers = batch.flatMap((e) => e.contact.phones.map((p) => p.e164));
    const dnc = new Set((await prisma.doNotCall.findMany({ where: { e164: { in: numbers } } })).map((d) => d.e164));

    for (const e of batch) {
      const check = checkEntry(e, dnc, campaign, now, agentId);
      if (!check.ok) {
        if (check.exclude) {
          await prisma.campaignEntry.update({
            where: { id: e.id },
            data: { status: "EXCLUDED", excludedReason: check.exclude, lockedById: null, lockedAt: null },
          });
        }
        continue;
      }
      // Atomare Reservierung: nur ein Agent bekommt den Kontakt
      const locked = await prisma.campaignEntry.updateMany({
        where: {
          id: e.id,
          status: { in: ["PENDING", "CALLBACK"] },
          OR: [{ lockedById: null }, { lockedById: agentId }, { lockedAt: { lt: staleBefore } }],
        },
        data: { lockedById: agentId, lockedAt: now },
      });
      if (locked.count === 1) {
        return { ok: true, data: { entryId: e.id, contactId: e.contactId, e164: check.e164, resumed: e.lockedById === agentId } };
      }
    }
  }
  return { ok: false, error: "EMPTY" };
}

/** Kontakt überspringen ohne Anruf: Reservierung aufheben, 15 min zurückstellen. */
export async function skipEntry(entryId: string, agentId: string, now: Date = new Date()) {
  const r = await prisma.campaignEntry.updateMany({
    where: { id: entryId, lockedById: agentId },
    data: { lockedById: null, lockedAt: null, nextAttemptAt: new Date(now.getTime() + 15 * 60_000) },
  });
  return r.count === 1;
}

/**
 * Kampagnen-Modus: Der Agent wählt nach dem Gespräch (im Zoiper) den Lead-Status → Ergebnis für den Eintrag,
 * den er gerade reserviert hat (Versuche, Wiedervorlage, Rückruf, Ausschluss) und für den Vertriebstrichter.
 * Ohne reservierten Eintrag passiert nichts (Statuswechsel außerhalb des Kampagnen-Modus).
 */
export async function applyOutcomeToCampaign(
  tx: Prisma.TransactionClient,
  who: { agentId: string; contactId: string },
  disposition: Parameters<typeof entryAfterCall>[0],
  now: Date,
  callbackAt?: Date | null,
) {
  const entry = await tx.campaignEntry.findFirst({
    where: { contactId: who.contactId, lockedById: who.agentId, lockedAt: { gte: new Date(now.getTime() - LOCK_TTL_MS) }, status: { in: ["PENDING", "CALLBACK"] } },
    include: { campaign: true },
  });
  if (!entry) return;
  const campaign = entry.campaign;
  const upd = entryAfterCall(disposition, entry, campaign, now, callbackAt);
  await tx.campaignEntry.update({
    where: { id: entry.id },
    data: { ...upd, lastAttemptAt: now, lastDisposition: disposition, lockedById: null, lockedAt: null },
  });

  // Vertriebstrichter: Erfolg → Deal gewonnen, kein Interesse → offener Deal verloren
  if (disposition === "SUCCESS" || disposition === "NOT_INTERESTED") {
    const deal = await tx.deal.findFirst({ where: { contactId: who.contactId, campaignId: campaign.id } });
    const stage = disposition === "SUCCESS" ? "WON" : "LOST";
    if (deal) {
      if (deal.stage !== "WON" && deal.stage !== "LOST") await tx.deal.update({ where: { id: deal.id }, data: { stage, probability: stage === "WON" ? 100 : 0 } });
    } else if (disposition === "SUCCESS") {
      const contact = await tx.contact.findUnique({ where: { id: who.contactId } });
      await tx.deal.create({
        data: {
          title: `${campaign.name} – ${[contact?.firstName, contact?.lastName].filter(Boolean).join(" ")}`,
          stage: "WON",
          probability: 100,
          contactId: who.contactId,
          campaignId: campaign.id,
          ownerId: who.agentId,
        },
      });
    }
  }
}

export async function campaignStats(campaignId: string) {
  const rows = await prisma.campaignEntry.groupBy({ by: ["status"], where: { campaignId }, _count: true });
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r._count])) as Record<string, number>;
  const total = rows.reduce((s, r) => s + r._count, 0);
  return { total, byStatus };
}

export async function logQueue(agentId: string, campaignId: string, action: string, entryId?: string) {
  await audit({ userId: agentId, action, entityType: "CampaignEntry", entityId: entryId, meta: { campaignId } });
}
