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
import { StatusFilterSelect } from "@/components/leads/status-filter-select";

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
      {/* Links: Statusfilter als Auswahlliste; rechts: „Bestellung“ mit Versandstand */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <StatusFilterSelect
          current={status ?? ""}
          all={{ value: "", label: t.home.allShort, count: total }}
          pipeline={LEAD_PIPELINE.filter((s) => s !== "WON").map((s) => ({ value: s, label: t.leadStatus[s], count: counts[s] ?? 0 }))}
          closed={LEAD_CLOSED.map((s) => ({ value: s, label: t.leadStatus[s], count: counts[s] ?? 0 }))}
          hiddenCurrent={status === "WON" ? { value: "WON", label: t.leadStatus.WON, count: counts.WON ?? 0 } : undefined}
          labels={{ status: t.home.statusLabel, pipeline: t.home.statusGroups.pipeline, closed: t.home.closedLabel }}
        />
        <nav className="flex flex-wrap items-center gap-2 text-xs" aria-label={t.leadStatus.WON} data-testid="stage-filter">
          <Link
            href="/agent/leads?status=WON"
            data-testid="won-filter"
            aria-current={status === "WON" && !stage ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors",
              status === "WON" ? "bg-green-600 text-white shadow-sm" : "border border-green-300 bg-green-50 text-green-800 hover:bg-green-100",
            )}
          >
            {t.leadStatus.WON}
            <span className={cn("rounded-md px-1.5 text-[11px] tabular-nums", status === "WON" ? "bg-white/20" : "bg-green-100")}>{counts.WON ?? 0}</span>
          </Link>
          <span className="inline-flex h-9 items-center gap-0.5 rounded-lg bg-green-50 p-0.5 ring-1 ring-green-200">
            {(["PAID", "SHIPPED", "DELIVERED"] as const).map((st) => {
              const active = status === "WON" && stage === st;
              return (
                <Link
                  key={st}
                  href={`/agent/leads?status=WON&stage=${st}`}
                  data-stage-filter={st}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-full items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 transition-colors",
                    active ? "bg-white font-medium text-green-900 shadow-sm ring-1 ring-green-200" : "text-green-800 hover:bg-white/60",
                  )}
                >
                  {t.lead.stage[st]}
                  <span className="tabular-nums opacity-60">{stages[st] ?? 0}</span>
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
