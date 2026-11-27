import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getDictionary } from "@/i18n";
import { buildReport } from "@/modules/reports/report";
import { resolvePeriod } from "@/modules/reports/period";
import { toCsv } from "@/modules/reports/csv";
import { contactName } from "@/modules/contacts/search";

export const dynamic = "force-dynamic";

const pct = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 10);
const min = (s: number | null) => (s === null ? null : Math.round((s / 60) * 100) / 100);

/** CSV-Export: section = summary | agents | calls | tickets */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user || !["SUPERVISOR", "ADMIN"].includes(session.user.role)) return new Response("forbidden", { status: 403 });
  const url = new URL(req.url);
  const section = url.searchParams.get("section") ?? "summary";
  const period = resolvePeriod(Object.fromEntries(url.searchParams));
  const { t } = await getDictionary();
  const r = t.reports;
  let csv: string;

  if (section === "calls") {
    // Einzelnachweis — enthält personenbezogene Daten, daher im Audit-Log
    const calls = await prisma.call.findMany({
      where: { startedAt: { gte: period.from, lt: period.to } },
      orderBy: { startedAt: "asc" },
      include: { agent: true, contact: true, campaign: true },
    });
    csv = toCsv(
      [t.calls.time, t.calls.direction, t.calls.number, t.calls.contact, t.calls.agent, `${t.calls.duration} (s)`, `${r.wrapUp} (s)`, t.calls.result, t.campaigns.title],
      calls.map((c) => [
        c.startedAt.toISOString(),
        c.direction,
        c.e164,
        c.contact ? contactName(c.contact) : "",
        c.agent?.name ?? "",
        c.durationSec,
        c.wrapUpSec,
        c.disposition ?? "",
        c.campaign?.name ?? "",
      ]),
    );
  } else if (section === "tickets") {
    const tickets = await prisma.ticket.findMany({
      where: { createdAt: { gte: period.from, lt: period.to } },
      orderBy: { createdAt: "asc" },
      include: { assignee: true },
    });
    csv = toCsv(
      ["#", t.tickets.subject, t.tickets.category, t.tickets.priority, t.tickets.status, t.tickets.channel, t.tickets.created, r.resolvedAt, t.tickets.sla, r.slaMet, t.tickets.assignee],
      tickets.map((x) => [
        x.number,
        x.subject,
        x.category ?? "",
        x.priority,
        x.status,
        x.channel,
        x.createdAt.toISOString(),
        x.resolvedAt?.toISOString() ?? "",
        x.slaDueAt?.toISOString() ?? "",
        x.resolvedAt && x.slaDueAt ? (x.resolvedAt <= x.slaDueAt ? "ja" : "nein") : "",
        x.assignee?.name ?? "",
      ]),
    );
  } else {
    const rep = await buildReport(period);
    if (section === "agents") {
      csv = toCsv(
        [t.calls.agent, r.inboundHandled, r.outboundAttempts, r.reached, r.success, `${r.conversion} (%)`, r.callsPerHour, `${r.aht} (min)`, `${r.productive} (h)`],
        rep.agents.map((a) => [
          a.name,
          a.inboundHandled,
          a.outboundAttempts,
          a.reached,
          a.success,
          pct(a.conversionRate),
          a.callsPerHour,
          min(a.ahtSec),
          Math.round((a.productiveSec / 3600) * 100) / 100,
        ]),
      );
    } else {
      csv = toCsv(
        [r.metric, r.value],
        [
          [r.period, `${period.fromDate} – ${period.toDate}`],
          [`${r.inbound}: ${r.total}`, rep.inbound.total],
          [`${r.inbound}: ${r.missed} (%)`, pct(rep.inbound.missedRate)],
          [`${r.inbound}: ${r.aht} (min)`, min(rep.inbound.ahtSec)],
          [`${r.inbound}: FCR (%)`, pct(rep.inbound.fcrRate)],
          [`${r.outbound}: ${r.outboundAttempts}`, rep.outbound.attempts],
          [`${r.outbound}: ${r.contactRate} (%)`, pct(rep.outbound.contactRate)],
          [`${r.outbound}: ${r.conversion} (%)`, pct(rep.outbound.conversionRate)],
          [`${r.outbound}: ${r.callsPerHour}`, rep.outbound.callsPerHour],
          [`${t.tickets.title}: ${r.open}`, rep.tickets.open],
          [`${t.tickets.title}: ${r.overdue}`, rep.tickets.overdue],
          [`${t.tickets.title}: ${r.slaMet} (%)`, pct(rep.tickets.slaMetRate)],
        ],
      );
    }
  }

  await audit({ userId: session.user.id, action: "export", entityType: "Report", meta: { section, from: period.fromDate, to: period.toDate } });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bericht-${section}-${period.fromDate}_${period.toDate}.csv"`,
    },
  });
}
