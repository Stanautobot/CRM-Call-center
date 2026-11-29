import Link from "next/link";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { formatDuration } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bars, Kpi } from "@/components/reports/kpi";
import { LiveAgents } from "@/components/reports/live-agents";
import { liveAgents } from "@/modules/agents/live";
import { buildReport } from "@/modules/reports/report";
import { resolvePeriod } from "@/modules/reports/period";
import { cn } from "@/lib/cn";

type SP = { period?: string; from?: string; to?: string; forbidden?: string };

export default async function SupervisorPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const [report, agents] = await Promise.all([buildReport(period), liveAgents()]);
  const r = t.reports;
  const pct = (x: number | null) => (x === null ? r.noData : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(x));
  const num = (x: number | null, d = 1) => (x === null ? r.noData : new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(x));
  const dur = (s: number | null) => (s === null ? r.noData : formatDuration(Math.round(s)));
  const hours = (s: number) => num(s / 3600, 1) + " h";
  const qs = `period=${period.key}&from=${period.fromDate}&to=${period.toDate}`;
  const { inbound: ib, outbound: ob, tickets: tk } = report;

  return (
    <AppShell user={user} forbidden={sp.forbidden === "1"}>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-semibold">{r.title}</h1>
        <nav className="flex rounded-md border border-slate-300 bg-white text-sm" aria-label={r.period}>
          {(
            [
              ["today", r.today],
              ["7d", r.last7],
              ["30d", r.last30],
            ] as const
          ).map(([k, label]) => (
            <Link
              key={k}
              href={`/supervisor?period=${k}`}
              aria-current={period.key === k ? "page" : undefined}
              className={cn("px-3 py-1.5", period.key === k ? "bg-slate-900 text-white" : "hover:bg-slate-50")}
            >
              {label}
            </Link>
          ))}
        </nav>
        <form className="flex items-end gap-1 text-sm">
          <input type="hidden" name="period" value="custom" />
          <label>
            <span className="block text-xs text-slate-500">{r.from}</span>
            <input type="date" name="from" defaultValue={period.fromDate} className="h-9 rounded-md border border-slate-300 bg-white px-2" />
          </label>
          <label>
            <span className="block text-xs text-slate-500">{r.to}</span>
            <input type="date" name="to" defaultValue={period.toDate} className="h-9 rounded-md border border-slate-300 bg-white px-2" />
          </label>
          <Button type="submit" variant="outline">
            {r.apply}
          </Button>
        </form>
        <details className="relative">
          <summary className="flex h-9 cursor-pointer items-center rounded-md border border-slate-300 bg-white px-3 text-sm">⬇ {r.export}</summary>
          <ul className="absolute right-0 z-10 mt-1 w-56 rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg">
            {(
              [
                ["summary", r.exportSummary],
                ["agents", r.exportAgents],
                ["calls", r.exportCalls],
                ["tickets", r.exportTickets],
              ] as const
            ).map(([s, label]) => (
              <li key={s}>
                <a href={`/api/reports/export?section=${s}&${qs}`} className="block px-3 py-1.5 hover:bg-slate-50" data-testid={`export-${s}`}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </div>
      <p className="mb-4 text-sm text-slate-500" data-testid="period-label">
        {r.period}: {period.fromDate} – {period.toDate}
      </p>

      <div className="mb-6">
        <LiveAgents initial={agents} labels={{ ...r, title: r.live, status: t.status }} />
      </div>

      <p className="mb-3 rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-600" data-testid="calls-source-note">
        ℹ️ {r.callsSource}
      </p>
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{r.inbound}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi id="in-total" label={r.total} value={num(ib.total, 0)} sub={`${num(ib.handled, 0)} ${r.handled}`} />
          <Kpi id="in-missed" label={r.missed} value={pct(ib.missedRate)} sub={`${num(ib.missed, 0)}`} help={`${r.help.missed}. ${r.missedHint}`} />
          <Kpi id="in-aht" label={r.aht} value={dur(ib.ahtSec)} help={r.help.aht} />
          <Kpi id="in-fcr" label={r.fcr} value={pct(ib.fcrRate)} help={r.help.fcr} />
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{r.outbound}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi id="out-attempts" label={r.outboundAttempts} value={num(ob.attempts, 0)} sub={`${num(ob.reached, 0)} ${r.reached} · ${num(ob.success, 0)} ${r.success}`} />
          <Kpi id="out-contact" label={r.contactRate} value={pct(ob.contactRate)} help={r.help.contactRate} />
          <Kpi id="out-conversion" label={r.conversion} value={pct(ob.conversionRate)} help={r.help.conversion} />
          <Kpi id="out-cph" label={r.callsPerHour} value={num(ob.callsPerHour)} help={r.help.callsPerHour} />
        </div>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{t.tickets.title}</h2>
        <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi id="tk-open" label={r.open} value={num(tk.open, 0)} sub={`${num(tk.created, 0)} ${r.created} · ${num(tk.resolved, 0)} ${r.resolved}`} />
          <Link href="/tickets?overdue=1" className="block">
            <Kpi id="kpi-overdue-tickets" label={r.overdue} value={num(tk.overdue, 0)} alert={tk.overdue > 0} />
          </Link>
          <Kpi id="tk-sla" label={r.slaMet} value={pct(tk.slaMetRate)} help={r.help.slaMet} />
          <Kpi id="tk-resolution" label={r.avgResolution} value={tk.avgResolutionSec === null ? r.noData : hours(tk.avgResolutionSec)} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardTitle>{r.byPriority}</CardTitle>
            <Bars testId="bars-priority" rows={tk.openByPriority.map((p) => ({ label: t.priorityHelp[p.priority].split(" — ")[0], value: p.count }))} />
          </Card>
          <Card>
            <CardTitle>{r.topCategories}</CardTitle>
            {tk.topCategories.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
            <Bars
              testId="bars-categories"
              rows={tk.topCategories.map((c) => ({ label: t.ticketCategory[c.category as keyof typeof t.ticketCategory] ?? c.category, value: c.count }))}
            />
          </Card>
        </div>
      </section>

      <Card className="overflow-x-auto p-0">
        <div className="px-4 pt-4">
          <CardTitle>{r.agentsTable}</CardTitle>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-2">{t.calls.agent}</th>
              <th className="px-3 py-2 text-right">{r.inboundHandled}</th>
              <th className="px-3 py-2 text-right">{r.outboundAttempts}</th>
              <th className="px-3 py-2 text-right">{r.reached}</th>
              <th className="px-3 py-2 text-right">{r.success}</th>
              <th className="px-3 py-2 text-right">{r.conversion}</th>
              <th className="px-3 py-2 text-right">{r.callsPerHour}</th>
              <th className="px-3 py-2 text-right">AHT</th>
              <th className="px-3 py-2 text-right">{r.productive}</th>
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums" data-testid="agents-report">
            {report.agents.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2">{a.name}</td>
                <td className="px-3 py-2 text-right">{a.inboundHandled}</td>
                <td className="px-3 py-2 text-right">{a.outboundAttempts}</td>
                <td className="px-3 py-2 text-right">{a.reached}</td>
                <td className="px-3 py-2 text-right">{a.success}</td>
                <td className="px-3 py-2 text-right">{pct(a.conversionRate)}</td>
                <td className="px-3 py-2 text-right">{num(a.callsPerHour)}</td>
                <td className="px-3 py-2 text-right">{dur(a.ahtSec)}</td>
                <td className="px-3 py-2 text-right">{hours(a.productiveSec)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
