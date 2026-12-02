import Link from "next/link";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Kpi } from "@/components/reports/kpi";
import { AgentHeader } from "@/components/leads/agent-header";
import { LEAD_BUCKETS, leadCounts, orderStageCounts } from "@/modules/leads/status";
import { agentContext } from "@/modules/leads/agent-context";
import { agentStats } from "@/modules/leads/agent-stats";
import { teamStats } from "@/modules/leads/team-stats";
import { TeamDashboard } from "@/components/leads/team-dashboard";
import { MailboxSettings } from "@/components/leads/mailbox-settings";
import { ZadarmaPanel } from "@/components/leads/zadarma-panel";
import { listOperatorExtensions, zadarmaMode } from "@/modules/telephony/zadarma";
import { companySender, listMailboxes } from "@/modules/messages/sender";
import { resolvePeriod } from "@/modules/reports/period";
import { contactName } from "@/modules/contacts/search";
import { cn } from "@/lib/cn";

type SP = { period?: string; forbidden?: string };

/** Startseite = Dashboard des Operators: Kennzahlen im Zeitraum, Verkaufszyklus, fällige Termine, letzte Aktionen. */
export default async function AgentHome({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const period = resolvePeriod({ period: sp.period === "7d" || sp.period === "30d" ? sp.period : "today" });

  // Supervisor/Administrator: Startseite = Team-Dashboard (alle Operatoren)
  if (user.role !== "AGENT") {
    const team = await teamStats(period);
    return (
      <AppShell user={user} forbidden={sp.forbidden === "1"}>
        <AgentHeader t={t} role={user.role} name={ctx.me.name} status={ctx.me.status} active="home" />
        <TeamDashboard t={t} locale={locale} periodKey={period.key} team={team} />
        {user.role === "ADMIN" && (
          <MailboxSettings
            rows={await listMailboxes()}
            labels={t.team.mailboxes}
            company={companySender()}
            domains={process.env.MAIL_FROM_DOMAINS || (process.env.SMTP_FROM ?? "").match(/@([^>\s]+)/)?.[1] || null}
          />
        )}
        {user.role === "ADMIN" && <ZadarmaPanel mode={zadarmaMode()} labels={t.team.zadarma} locale={locale} operators={await listOperatorExtensions()} />}
      </AppShell>
    );
  }
  // Kacheln: eigene Leads (auch für Supervisor/Admin — die Startseite zeigt immer die eigene Arbeit)
  const [counts, s, stages] = await Promise.all([leadCounts({ ownerId: user.id }), agentStats(user.id, period), orderStageCounts({ ownerId: user.id })]);
  const D = t.dash;
  const n = (x: number) => new Intl.NumberFormat(locale).format(x);
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const leadHref = (c: { id: string; customerNo: number }) => `/agent/leads?q=${c.customerNo}&open=${c.id}`;
  const nowMs = Date.now();

  return (
    <AppShell user={user} forbidden={sp.forbidden === "1"}>
      <AgentHeader t={t} name={ctx.me.name} role={user.role} status={ctx.me.status} active="home" />


      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold">{D.title}</h2>
        <nav className="flex rounded-md border border-stone-300 bg-white text-sm" data-testid="dash-period">
          {(
            [
              ["today", t.reports.today],
              ["7d", t.reports.last7],
              ["30d", t.reports.last30],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={`/agent?period=${k}`} aria-current={period.key === k ? "page" : undefined} className={cn("px-3 py-1.5", period.key === k ? "bg-stone-900 text-white" : "hover:bg-stone-50")}>
              {label}
            </Link>
          ))}
        </nav>
      </div>

      {/* Hauptkennzahlen: Ablauf eines Verkaufs */}
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="dash-kpis">
        <Kpi id="dash-calls" label={D.calls} value={n(s.calls)} help={D.callsHint} />
        <Kpi id="dash-emails" label={D.emails} value={n(s.emails)} />
        <Kpi id="dash-offers" label={D.offers} value={n(s.offersSent)} />
        <Kpi id="dash-invoices" label={D.invoicesSent} value={n(s.invoicesSent)} sub={fmt(D.invoicesCreated, { n: s.invoicesCreated })} />
        <Kpi id="dash-orders" label={D.orders} value={n(s.orders)} />
        <Kpi id="dash-revenue" label={D.revenue} value={eur.format(s.revenue)} />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi id="dash-new-leads" label={D.newLeads} value={n(s.newLeads)} />
        <Kpi id="dash-status" label={D.statusChanges} value={n(s.statusChanges)} />
        <Kpi id="dash-comments" label={D.comments} value={n(s.comments)} />
        <Kpi id="dash-reminders" label={D.reminders} value={n(s.reminders)} />
        <Kpi id="dash-messages" label={D.messages} value={n(s.messages)} />
        <Kpi id="dash-open" label={D.openInvoices} value={eur.format(s.openInvoices.amount)} sub={fmt(D.openCount, { n: s.openInvoices.count })} />
      </div>

      <h2 className="mb-2 text-lg font-semibold">{D.pipeline}</h2>
      <ul className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" data-testid="lead-buckets">
        {LEAD_BUCKETS.map((b) => (
          <li key={b}>
            <Link
              href={`/agent/leads?status=${b}`}
              data-bucket={b}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm leading-tight",
                b === "WON" ? "border-green-500 bg-green-50 font-semibold text-green-800 hover:bg-green-100" : "border-stone-200 bg-white hover:bg-stone-50",
              )}
            >
              <span>{t.leadStatus[b]}</span>
              <span className="text-lg font-semibold tabular-nums" data-testid={`bucket-${b}`}>
                {counts[b] ?? 0}
              </span>
            </Link>
          </li>
        ))}
        {(["SHIPPED", "DELIVERED"] as const).map((st) => (
          <li key={st}>
            <Link
              href={`/agent/leads?status=WON&stage=${st}`}
              data-bucket={st}
              className="flex items-center justify-between gap-2 rounded-lg border border-green-300 bg-white px-3 py-2 text-sm leading-tight text-green-800 hover:bg-green-50"
            >
              <span>
                {st === "SHIPPED" ? "📦" : "✓"} {t.lead.stage[st]}
              </span>
              <span className="text-lg font-semibold tabular-nums" data-testid={`bucket-${st}`}>
                {stages[st] ?? 0}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>⏰ {D.callbacks}</CardTitle>
          {s.callbacksDue.length === 0 ? (
            <p className="text-sm text-stone-400">{D.noCallbacks}</p>
          ) : (
            <ul className="divide-y text-sm" data-testid="dash-callbacks">
              {s.callbacksDue.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
                  {c.contact ? (
                    <Link href={leadHref(c.contact)} className="hover:underline">
                      <span className="mr-1 font-mono text-xs text-stone-500">#{c.contact.customerNo}</span>
                      {contactName(c.contact)}
                    </Link>
                  ) : (
                    <span>{c.title}</span>
                  )}
                  <span className={cn("whitespace-nowrap tabular-nums", c.dueAt.getTime() < nowMs ? "font-medium text-red-600" : "text-stone-500")}>{dt.format(c.dueAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardTitle>🕑 {D.recent}</CardTitle>
          {s.recent.length === 0 ? (
            <p className="text-sm text-stone-400">{D.noRecent}</p>
          ) : (
            <ul className="divide-y text-sm" data-testid="dash-recent">
              {s.recent.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-1.5" data-kind={a.type}>
                  <span className="min-w-0 truncate">
                    <span className="text-stone-500">{t.historyKind[a.type]}</span>
                    {" · "}
                    <Link href={leadHref(a.contact)} className="hover:underline">
                      {contactName(a.contact)}
                    </Link>
                  </span>
                  <span className="whitespace-nowrap tabular-nums text-stone-500">{dt.format(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
