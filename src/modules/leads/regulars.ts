import { prisma } from "@/lib/db";

export const REORDER_DAYS = 30;

/**
 * Stammkunden: 30 Tage nach „Bestellung“ (Zeitpunkt des Statuswechsels, i. d. R. bestätigte Zahlung)
 * kommt der Lead beim selben Operator zurück in „Neue Leads“, markiert als Stammkunde.
 * Läuft beim Öffnen des Arbeitsplatzes und im täglichen Job — idempotent.
 */
export async function recycleRegulars(now: Date = new Date()) {
  const due = await prisma.contact.findMany({
    where: { leadStatus: "WON", deletedAt: null, leadStatusAt: { lte: new Date(now.getTime() - REORDER_DAYS * 24 * 3600_000) } },
    select: { id: true, regularSince: true },
    take: 500,
  });
  if (!due.length) return 0;
  await prisma.$transaction(async (tx) => {
    for (const c of due) {
      const r = await tx.contact.updateMany({
        where: { id: c.id, leadStatus: "WON" },
        data: { leadStatus: "NEW", leadStatusAt: now, isRegular: true, regularSince: c.regularSince ?? now, orderStage: null, lastActionAt: now },
      });
      if (r.count) {
        await tx.activity.create({ data: { contactId: c.id, userId: null, type: "STATUS_CHANGE", data: { from: "WON", to: "NEW", via: "reorder" }, createdAt: now } });
      }
    }
  });
  return due.length;
}
