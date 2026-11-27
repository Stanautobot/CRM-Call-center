import Link from "next/link";
import { LeadStatus } from "@prisma/client";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { formatDuration } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Bars, Kpi } from "@/components/reports/kpi";
import { AgentHeader } from "@/components/leads/agent-header";
import { agentContext } from "@/modules/leads/agent-context";
import { leadCounts } from "@/modules/leads/status";
import { buildReport } from "@/modules/reports/report";
import { resolvePeriod } from "@/modules/reports/period";
import { cn } from "@/lib/cn";

export default async function AgentStats({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const period = resolvePeriod({ period: sp.period ?? "today" });
  const [report, counts] = await Promise.all([buildReport(period), leadCounts({ ownerId: user.id })]);
  const mine = report.agents.find((a) => a.id === user.id);
  const r = t.reports;
  const pct = (x: number | null | undefined) => (x == null ? "—" : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(x));
  const num = (x: number | null | undefined) => (x == null ? "—" : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(x));

  return (
    <AppShell user={user}>
      <AgentHeader t={t} name={ctx.me.name} status={ctx.me.status} hasActiveCall={ctx.hasActiveCall} active="stats" openTickets={ctx.openTickets} />
      <div className="mb-4 flex items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">{t.home.myStats}</h2>
        <nav className="flex rounded-md border border-slate-300 bg-white text-sm">
          {(
            [
              ["today", r.today],
              ["7d", r.last7],
              ["30d", r.last30],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={`/agent/stats?period=${k}`} className={cn("px-3 py-1.5", period.key === k ? "bg-slate-900 text-white" : "hover:bg-slate-50")}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {!mine && <p className="mb-4 text-sm text-slate-500">—</p>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi id="my-attempts" label={r.outboundAttempts} value={num(mine?.outboundAttempts)} sub={`${num(mine?.reached)} ${r.reached}`} />
        <Kpi id="my-success" label={r.success} value={num(mine?.success)} sub={`${r.conversion}: ${pct(mine?.conversionRate)}`} />
        <Kpi id="my-inbound" label={r.inboundHandled} value={num(mine?.inboundHandled)} />
        <Kpi id="my-aht" label="AHT" value={mine?.ahtSec == null ? "—" : formatDuration(Math.round(mine.ahtSec))} sub={`${r.productive}: ${num((mine?.productiveSec ?? 0) / 3600)} h · ${r.callsPerHour}: ${num(mine?.callsPerHour)}`} />
      </div>
      <Card>
        <CardTitle>{t.home.myLeads}</CardTitle>
        <Bars testId="my-lead-bars" rows={Object.values(LeadStatus).map((s) => ({ label: t.leadStatus[s], value: counts[s] ?? 0 })).filter((x) => x.value > 0)} />
      </Card>
    </AppShell>
  );
}
