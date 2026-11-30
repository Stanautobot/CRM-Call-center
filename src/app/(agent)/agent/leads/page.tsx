import { LeadStatus } from "@prisma/client";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { AgentHeader } from "@/components/leads/agent-header";
import { LeadTable, filterFromParams, isLeadStatus, type LeadParams } from "@/components/leads/lead-table";
import { LEAD_CLOSED, LEAD_PIPELINE, orderStageCounts, leadCounts, listLeads } from "@/modules/leads/status";
import { agentContext } from "@/modules/leads/agent-context";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { NewLeadButton } from "@/components/leads/new-lead-dialog";

const ALL = Object.values(LeadStatus);

/** Alle eigenen Leads; Status als Filterleiste mit Anzahl. */
export default async function AgentLeads({ searchParams }: { searchParams: Promise<LeadParams> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const status = isLeadStatus(sp.status, ALL) ? sp.status : null;
  const [counts, data, stages] = await Promise.all([leadCounts(ctx.scope), listLeads(ctx.scope, { ...filterFromParams(sp), status }), orderStageCounts(ctx.scope)]);
  const stage = filterFromParams(sp).stage;
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  /** Zahl als kleines Badge; aktiv = hell auf dunkel. */
  const badge = (n: number, active: boolean, tone: "stone" | "green" = "stone") => (
    <span
      className={cn(
        "min-w-[1.25rem] rounded-md px-1 text-center text-[11px] font-medium tabular-nums",
        active ? "bg-white/20 text-white" : tone === "green" ? "bg-green-100 text-green-800" : n ? "bg-stone-100 text-stone-600" : "bg-transparent text-stone-400",
      )}
    >
      {n}
    </span>
  );

  /** Segment der Hauptleiste (Verkaufszyklus). */
  const step = (s: LeadStatus | null) => {
    const active = s ? status === s : !status;
    const n = s ? (counts[s] ?? 0) : total;
    const won = s === "WON";
    return (
      <Link
        key={s ?? "all"}
        href={s ? `/agent/leads?status=${s}` : "/agent/leads"}
        data-status-filter={s ?? undefined}
        title={s ? t.leadStatus[s] : undefined}
        aria-current={active ? "page" : undefined}
        className={cn(
          "inline-flex flex-auto shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 transition-colors",
          won
            ? active
              ? "bg-green-600 font-semibold text-white shadow-sm"
              : "font-semibold text-green-800 hover:bg-green-50"
            : active
              ? "bg-stone-900 font-medium text-white shadow-sm"
              : cn("hover:bg-stone-100", n ? "text-stone-700" : "text-stone-400"),
        )}
      >
        {s ? t.leadStatusShort[s] : t.home.allShort}
        {badge(n, active, won ? "green" : "stone")}
      </Link>
    );
  };

  /** Nebenfilter (Ausgeschieden): zurückhaltend, mit grauem Punkt. */
  const closedChip = (s: LeadStatus) => {
    const active = status === s;
    const n = counts[s] ?? 0;
    return (
      <Link
        key={s}
        href={`/agent/leads?status=${s}`}
        data-status-filter={s}
        title={t.leadStatus[s]}
        aria-current={active ? "page" : undefined}
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 transition-colors",
          active ? "bg-stone-800 text-white" : cn("hover:bg-stone-200/60", n ? "text-stone-600" : "text-stone-400"),
        )}
      >
        <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-white/70" : s === "DO_NOT_CALL" ? "bg-red-400" : "bg-stone-400")} />
        {t.leadStatusShort[s]}
        <span className="tabular-nums opacity-60">{n}</span>
      </Link>
    );
  };

  const chevron = (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3 shrink-0 text-stone-300">
      <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  return (
    <AppShell user={user}>
      <AgentHeader t={t} name={ctx.me.name} role={user.role} status={ctx.me.status} active="leads" />
      <div className="mb-2 flex items-center justify-end gap-3">
        {sp.erased === "1" && (
          <p role="status" className="mr-auto rounded-md bg-green-50 px-3 py-1.5 text-sm text-green-800" data-testid="erased">
            {t.privacy.done}
          </p>
        )}
        <NewLeadButton labels={t.newLead} />
      </div>
      {/* Zeile 1: Verkaufszyklus als zusammenhängende Leiste (Chevron = nächster Schritt), „Bestellung“ zuletzt */}
      <nav
        className="mb-2 flex w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-xl border border-stone-200 bg-white p-0.5 text-[13px] shadow-sm"
        aria-label={t.home.statusGroups.pipeline}
        data-testid="status-filter"
      >
        {step(null)}
        <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-stone-200" />
        {LEAD_PIPELINE.map((s, i) => (
          <span key={s} className="contents">
            {i > 0 && chevron}
            {step(s)}
          </span>
        ))}
      </nav>
      {/* Zeile 2: links Ausgeschieden (Nebenfilter), rechts Versandstand der Bestellungen (Segmente) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-xs">
        <nav className="flex flex-wrap items-center gap-0.5" aria-label={t.home.closedLabel} data-testid="closed-filter">
          <span className="mr-1.5 text-[11px] font-medium uppercase tracking-wide text-stone-400">{t.home.closedLabel}</span>
          {LEAD_CLOSED.map(closedChip)}
        </nav>
        <nav className="flex flex-wrap items-center gap-2" aria-label={t.leadStatus.WON} data-testid="stage-filter">
          <span className="text-[11px] font-medium uppercase tracking-wide text-green-700/70">{t.leadStatus.WON}</span>
          <span className="inline-flex items-center gap-0.5 rounded-lg bg-green-50 p-0.5 ring-1 ring-green-200">
            {([null, "PAID", "SHIPPED", "DELIVERED"] as const).map((st) => {
              const active = status === "WON" && stage === st;
              return (
                <Link
                  key={st ?? "all"}
                  href={`/agent/leads?status=WON${st ? `&stage=${st}` : ""}`}
                  data-stage-filter={st ?? "all"}
                  aria-current={active ? "page" : undefined}
                  className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 transition-colors", active ? "bg-white font-medium text-green-900 shadow-sm ring-1 ring-green-200" : "text-green-800 hover:bg-white/60")}
                >
                  {st ? t.lead.stage[st] : t.home.allShort}
                  <span className="tabular-nums opacity-60">{st ? (stages[st] ?? 0) : (counts.WON ?? 0)}</span>
                </Link>
              );
            })}
          </span>
        </nav>
      </div>
      <LeadTable t={t} locale={locale} data={data} showOwner={ctx.showOwner} base="/agent/leads" params={sp} viewerRole={user.role} />
    </AppShell>
  );
}
