import { prisma } from "@/lib/db";
import { FCR_WINDOW_MS, agentTable, inboundMetrics, outboundMetrics, productiveSeconds, ticketMetrics } from "./metrics";
import type { Period } from "./period";

/** Lädt alle Daten für einen Zeitraum und berechnet die Kennzahlen. */
export async function buildReport(period: Pick<Period, "from" | "to">, now: Date = new Date()) {
  const { from, to } = period;
  const select = { direction: true, agentId: true, e164: true, startedAt: true, durationSec: true, wrapUpSec: true, disposition: true } as const;
  const [calls, laterInbound, logs, tickets, agents] = await Promise.all([
    prisma.call.findMany({ where: { startedAt: { gte: from, lt: to }, state: "COMPLETED" }, select }),
    prisma.call.findMany({
      where: { direction: "INBOUND", state: "COMPLETED", startedAt: { gte: to, lt: new Date(to.getTime() + FCR_WINDOW_MS) } },
      select,
    }),
    prisma.agentStatusLog.findMany({
      where: { startedAt: { lt: to }, OR: [{ endedAt: null }, { endedAt: { gt: from } }] },
      select: { userId: true, status: true, startedAt: true, endedAt: true },
    }),
    prisma.ticket.findMany({
      where: {
        OR: [{ status: { notIn: ["RESOLVED", "CLOSED"] } }, { createdAt: { gte: from, lt: to } }, { resolvedAt: { gte: from, lt: to } }],
      },
      select: { status: true, priority: true, category: true, createdAt: true, resolvedAt: true, slaDueAt: true },
    }),
    prisma.user.findMany({ where: { role: "AGENT", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const productive = productiveSeconds(logs, from, to, now);
  const totalProductive = [...productive.values()].reduce((s, x) => s + x, 0);
  return {
    inbound: inboundMetrics(calls, laterInbound),
    outbound: outboundMetrics(calls, totalProductive),
    agents: agentTable(agents, calls, productive),
    tickets: ticketMetrics(tickets, from, to, now),
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
