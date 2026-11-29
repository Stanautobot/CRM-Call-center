import { prisma } from "@/lib/db";

const DELIVERED = ["SENT", "SIMULATED", "CONFIRMED_BY_AGENT"] as const;

export type TeamRow = {
  userId: string;
  name: string;
  role: string;
  status: string;
  active: boolean;
  calls: number;
  emails: number;
  offersSent: number;
  invoicesCreated: number;
  invoicesSent: number;
  reminders: number;
  messages: number;
  newLeads: number;
  statusChanges: number;
  comments: number;
  orders: number;
  revenue: number;
  openInvoices: number;
  openAmount: number;
};

const COUNT_KEYS = ["calls", "emails", "offersSent", "invoicesCreated", "invoicesSent", "reminders", "messages", "newLeads", "statusChanges", "comments", "orders", "revenue", "openInvoices", "openAmount"] as const;

/**
 * Administrator: Kennzahlen aller Operatoren im Zeitraum (gleiche Definitionen wie das Dashboard des Operators, siehe agent-stats.ts).
 * Zeilen: alle aktiven Operatoren (Rolle AGENT) und alle, die im Zeitraum etwas getan haben. Plus Summenzeile.
 */
export async function teamStats(period: { from: Date; to: Date }) {
  const inPeriod = { gte: period.from, lt: period.to };
  const [acts, invoiceSent, offers, created, newLeads, paid, open, users] = await Promise.all([
    prisma.activity.groupBy({
      by: ["userId", "type"],
      where: { userId: { not: null }, createdAt: inPeriod, type: { in: ["CALL_STARTED", "EMAIL", "MAHNUNG", "SMS", "WHATSAPP", "STATUS_CHANGE", "COMMENT"] }, OR: [{ delivery: null }, { delivery: { in: [...DELIVERED] } }] },
      _count: true,
    }),
    prisma.activity.groupBy({ by: ["userId"], where: { userId: { not: null }, type: "INVOICE", createdAt: inPeriod, delivery: { in: [...DELIVERED] } }, _count: true }),
    prisma.activity.groupBy({ by: ["userId"], where: { userId: { not: null }, type: "STATUS_CHANGE", createdAt: inPeriod, data: { path: ["to"], equals: "OFFER_SENT" } }, _count: true }),
    prisma.invoice.groupBy({ by: ["userId"], where: { userId: { not: null }, issuedAt: inPeriod }, _count: true }),
    prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { not: null }, action: "create", entityType: "Contact", createdAt: inPeriod }, _count: true }),
    prisma.invoice.groupBy({ by: ["userId"], where: { userId: { not: null }, paidAt: inPeriod }, _count: true, _sum: { grossAmount: true } }),
    prisma.invoice.groupBy({ by: ["userId"], where: { userId: { not: null }, paidAt: null, contact: { deletedAt: null } }, _count: true, _sum: { grossAmount: true } }),
    prisma.user.findMany({ select: { id: true, name: true, role: true, status: true, active: true }, orderBy: { name: "asc" } }),
  ]);

  const rows = new Map<string, TeamRow>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) {
      const u = users.find((x) => x.id === id);
      r = { userId: id, name: u?.name ?? "—", role: u?.role ?? "AGENT", status: u?.status ?? "OFFLINE", active: u?.active ?? false, ...Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])) } as TeamRow;
      rows.set(id, r);
    }
    return r;
  };
  for (const u of users) if (u.role === "AGENT" && u.active) row(u.id);
  const map: Record<string, keyof TeamRow> = { CALL_STARTED: "calls", EMAIL: "emails", MAHNUNG: "reminders", STATUS_CHANGE: "statusChanges", COMMENT: "comments" };
  for (const a of acts) {
    const r = row(a.userId!);
    if (a.type === "SMS" || a.type === "WHATSAPP") r.messages += a._count;
    else (r[map[a.type]] as number) += a._count;
  }
  for (const a of invoiceSent) row(a.userId!).invoicesSent = a._count;
  for (const a of offers) row(a.userId!).offersSent = a._count;
  for (const a of created) row(a.userId!).invoicesCreated = a._count;
  for (const a of newLeads) row(a.userId!).newLeads = a._count;
  for (const a of paid) Object.assign(row(a.userId!), { orders: a._count, revenue: Number(a._sum.grossAmount ?? 0) });
  for (const a of open) Object.assign(row(a.userId!), { openInvoices: a._count, openAmount: Number(a._sum.grossAmount ?? 0) });

  const list = [...rows.values()].sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
  const total = Object.fromEntries(COUNT_KEYS.map((k) => [k, Math.round(list.reduce((s, r) => s + (r[k] as number), 0) * 100) / 100])) as Record<(typeof COUNT_KEYS)[number], number>;
  return { rows: list, total };
}
export type TeamStats = Awaited<ReturnType<typeof teamStats>>;
