import { prisma } from "@/lib/db";

const DELIVERED = ["SENT", "SIMULATED", "CONFIRMED_BY_AGENT"] as const;

/**
 * Dashboard „Startseite“ des Operators: was hat er im Zeitraum getan?
 * Quelle ist die Kundenhistorie (Activity) — das CRM erfasst keine Gespräche, „Anrufe“ = Klicks auf „Anrufen“ (Zoiper).
 * „Bestellungen“/„Umsatz“ = vom Administrator bestätigte Zahlungen für Rechnungen dieses Operators.
 */
export async function agentStats(userId: string, period: { from: Date; to: Date }, now: Date = new Date()) {
  const inPeriod = { gte: period.from, lt: period.to };
  const acts = await prisma.activity.groupBy({
    by: ["type"],
    where: { userId, createdAt: inPeriod, OR: [{ delivery: null }, { delivery: { in: [...DELIVERED] } }] },
    _count: true,
  });
  const byType = Object.fromEntries(acts.map((a) => [a.type, a._count])) as Record<string, number>;

  const statusTo = async (to: string) =>
    prisma.activity.count({ where: { userId, type: "STATUS_CHANGE", createdAt: inPeriod, data: { path: ["to"], equals: to } } });

  const [offersSent, invoicesSent, invoicesCreated, newLeads, paid, openInv, callbacksDue, recent] = await Promise.all([
    statusTo("OFFER_SENT"),
    prisma.activity.count({ where: { userId, type: "INVOICE", createdAt: inPeriod, delivery: { in: [...DELIVERED] } } }),
    prisma.invoice.count({ where: { userId, issuedAt: inPeriod } }),
    prisma.auditLog.count({ where: { userId, action: "create", entityType: "Contact", createdAt: inPeriod } }),
    prisma.invoice.aggregate({ where: { userId, paidAt: inPeriod }, _count: true, _sum: { grossAmount: true } }),
    prisma.invoice.aggregate({ where: { userId, paidAt: null, contact: { deletedAt: null } }, _count: true, _sum: { grossAmount: true } }),
    prisma.task.findMany({
      where: { assigneeId: userId, type: "CALLBACK", status: "OPEN", dueAt: { lt: new Date(now.getTime() + 24 * 3600_000) }, contact: { deletedAt: null } },
      orderBy: { dueAt: "asc" },
      take: 8,
      include: { contact: { select: { id: true, customerNo: true, firstName: true, lastName: true } } },
    }),
    prisma.activity.findMany({
      where: { userId, contact: { deletedAt: null } },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { contact: { select: { id: true, customerNo: true, firstName: true, lastName: true } } },
    }),
  ]);

  return {
    calls: byType.CALL_STARTED ?? 0,
    emails: byType.EMAIL ?? 0,
    offersSent,
    invoicesCreated,
    invoicesSent,
    reminders: byType.MAHNUNG ?? 0,
    messages: (byType.SMS ?? 0) + (byType.WHATSAPP ?? 0),
    statusChanges: byType.STATUS_CHANGE ?? 0,
    comments: byType.COMMENT ?? 0,
    newLeads,
    orders: paid._count,
    revenue: Number(paid._sum.grossAmount ?? 0),
    openInvoices: { count: openInv._count, amount: Number(openInv._sum.grossAmount ?? 0) },
    callbacksDue,
    recent,
  };
}
export type AgentStats = Awaited<ReturnType<typeof agentStats>>;
