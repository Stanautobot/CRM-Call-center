import Link from "next/link";
import type { Dictionary } from "@/i18n/de";
import { Kpi } from "@/components/reports/kpi";
import type { TeamStats } from "@/modules/leads/team-stats";
import { cn } from "@/lib/cn";

const STATUS_DOT: Record<string, string> = { AVAILABLE: "bg-green-500", PAUSE: "bg-amber-500", OFFLINE: "bg-stone-300", ON_CALL: "bg-orange-500", WRAP_UP: "bg-orange-300" };

/** Supervisor/Administrator: was haben die Operatoren im Zeitraum getan (gleiche Kennzahlen wie das Operator-Dashboard). */
export function TeamDashboard({ t, locale, periodKey, team }: { t: Dictionary; locale: string; periodKey: string; team: TeamStats }) {
  const D = t.dash;
  const T = t.team;
  const n = (x: number) => new Intl.NumberFormat(locale).format(x);
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const cols: { key: keyof TeamStats["total"]; label: string; money?: boolean }[] = [
    { key: "calls", label: D.calls },
    { key: "emails", label: D.emails },
    { key: "offersSent", label: D.offers },
    { key: "invoicesCreated", label: T.invoicesCreated },
    { key: "invoicesSent", label: D.invoicesSent },
    { key: "reminders", label: D.reminders },
    { key: "messages", label: D.messages },
    { key: "newLeads", label: D.newLeads },
    { key: "statusChanges", label: D.statusChanges },
    { key: "comments", label: D.comments },
    { key: "orders", label: D.orders },
    { key: "revenue", label: D.revenue, money: true },
    { key: "openAmount", label: D.openInvoices, money: true },
  ];
  const fmtCell = (v: number, money?: boolean) => (money ? eur.format(v) : n(v));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">{T.title}</h2>
        <nav className="flex rounded-md border border-stone-300 bg-white text-sm" data-testid="dash-period">
          {(
            [
              ["today", t.reports.today],
              ["7d", t.reports.last7],
              ["30d", t.reports.last30],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={`/agent?period=${k}`} aria-current={periodKey === k ? "page" : undefined} className={cn("px-3 py-1.5", periodKey === k ? "bg-stone-900 text-white" : "hover:bg-stone-50")}>
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" data-testid="team-kpis">
        <Kpi id="team-calls" label={D.calls} value={n(team.total.calls)} help={D.callsHint} />
        <Kpi id="team-emails" label={D.emails} value={n(team.total.emails)} />
        <Kpi id="team-offers" label={D.offers} value={n(team.total.offersSent)} />
        <Kpi id="team-invoices" label={D.invoicesSent} value={n(team.total.invoicesSent)} sub={t.dash.invoicesCreated.replace("{n}", String(team.total.invoicesCreated))} />
        <Kpi id="team-orders" label={D.orders} value={n(team.total.orders)} />
        <Kpi id="team-revenue" label={D.revenue} value={eur.format(team.total.revenue)} />
        <Kpi id="team-open" label={D.openInvoices} value={eur.format(team.total.openAmount)} sub={D.openCount.replace("{n}", String(team.total.openInvoices))} />
      </div>

      <h2 className="mb-2 text-lg font-semibold">{T.perOperator}</h2>
      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm tabular-nums" data-testid="team-table">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2">{T.operator}</th>
              {cols.map((c) => (
                <th key={c.key} className="px-1.5 py-2 text-right leading-tight">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {team.rows.map((r) => (
              <tr key={r.userId} data-user={r.name}>
                <td className="whitespace-nowrap px-3 py-2">
                  <span className={cn("mr-2 inline-block h-2 w-2 rounded-full", STATUS_DOT[r.status] ?? "bg-stone-300")} title={t.status[r.status as keyof typeof t.status]} />
                  <Link href={`/agent/invoices?user=${r.userId}`} className="hover:underline" title={T.showInvoices}>
                    {r.name}
                  </Link>
                  {r.role !== "AGENT" && <span className="ml-1 text-xs text-stone-400">({t.roles[r.role as keyof typeof t.roles]})</span>}
                </td>
                {cols.map((c) => (
                  <td key={c.key} className={cn("px-1.5 py-2 text-right", (r[c.key] as number) === 0 && "text-stone-300")} data-col={c.key}>
                    {fmtCell(r[c.key] as number, c.money)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-stone-300 bg-stone-50 font-semibold">
            <tr data-testid="team-total">
              <td className="px-3 py-2">{T.total}</td>
              {cols.map((c) => (
                <td key={c.key} className="px-1.5 py-2 text-right" data-col={c.key}>
                  {fmtCell(team.total[c.key], c.money)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-stone-500">{T.hint}</p>
    </>
  );
}
