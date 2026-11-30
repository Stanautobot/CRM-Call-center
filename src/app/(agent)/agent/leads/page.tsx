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

  const chip = (s: LeadStatus, muted = false) => (
    <Link
      key={s}
      href={`/agent/leads?status=${s}`}
      data-status-filter={s}
      title={t.leadStatus[s]}
      aria-current={status === s ? "page" : undefined}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1",
        s === "WON"
          ? status === s
            ? "border-green-700 bg-green-600 font-semibold text-white"
            : "border-green-500 bg-green-50 font-semibold text-green-800 hover:bg-green-100"
          : status === s
            ? "border-stone-900 bg-stone-900 text-white"
            : cn(muted ? "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100" : "border-stone-300 bg-white hover:bg-stone-50", !counts[s] && "text-stone-400"),
      )}
    >
      {t.leadStatusShort[s]} <span className="tabular-nums opacity-70">{counts[s] ?? 0}</span>
    </Link>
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
      {/* Zeile 1: Verkaufszyklus in Reihenfolge (› = nächster Schritt), „Bestellung“ zuletzt */}
      <nav className="mb-2 flex flex-nowrap items-center gap-1 overflow-x-auto pb-1 text-xs" aria-label={t.home.statusGroups.pipeline} data-testid="status-filter">
        <Link
          href="/agent/leads"
          aria-current={!status ? "page" : undefined}
          className={cn("mr-1 shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1", !status ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white hover:bg-stone-50")}
        >
          {t.home.allShort} <span className="tabular-nums opacity-70">{total}</span>
        </Link>
        {LEAD_PIPELINE.map((s, i) => (
          <span key={s} className="inline-flex shrink-0 items-center gap-1">
            {i > 0 && (
              <span aria-hidden="true" className="text-stone-300">
                ›
              </span>
            )}
            {chip(s)}
          </span>
        ))}
      </nav>
      {/* Zeile 2: links Ausgeschieden, rechts Versandstand der Bestellungen */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <nav className="flex flex-wrap items-center gap-1" aria-label={t.home.closedLabel} data-testid="closed-filter">
          <span className="mr-1 text-stone-500">{t.home.closedLabel}:</span>
          {LEAD_CLOSED.map((s) => chip(s, true))}
        </nav>
        <nav className="flex flex-wrap items-center gap-1" aria-label={t.leadStatus.WON} data-testid="stage-filter">
          <span className="mr-1 text-stone-500">{t.leadStatus.WON}:</span>
          {([null, "PAID", "SHIPPED", "DELIVERED"] as const).map((st) => (
            <Link
              key={st ?? "all"}
              href={`/agent/leads?status=WON${st ? `&stage=${st}` : ""}`}
              data-stage-filter={st ?? "all"}
              aria-current={status === "WON" && stage === st ? "page" : undefined}
              className={cn(
                "rounded-full border px-2 py-0.5",
                status === "WON" && stage === st ? "border-green-700 bg-green-600 text-white" : "border-green-300 bg-white text-green-800 hover:bg-green-50",
              )}
            >
              {st ? t.lead.stage[st] : t.home.allShort} <span className="tabular-nums opacity-70">{st ? (stages[st] ?? 0) : (counts.WON ?? 0)}</span>
            </Link>
          ))}
        </nav>
      </div>
      <LeadTable t={t} locale={locale} data={data} showOwner={ctx.showOwner} base="/agent/leads" params={sp} viewerRole={user.role} />
    </AppShell>
  );
}
