import { LeadStatus } from "@prisma/client";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { AgentHeader } from "@/components/leads/agent-header";
import { LeadTable, filterFromParams, isLeadStatus, type LeadParams } from "@/components/leads/lead-table";
import { CLOSED_STATUSES, FLOW_STATUSES, orderStageCounts, leadCounts, listLeads } from "@/modules/leads/status";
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
      {/* Status in einer Zeile: Ablauf bis „Bestellung“, dann abgetrennt die negativen */}
      <nav className="mb-4 flex flex-nowrap gap-[3px] overflow-x-auto pb-1 text-xs" aria-label={t.home.status} data-testid="status-filter">
        <Link
          href="/agent/leads"
          className={cn("shrink-0 whitespace-nowrap rounded-full border px-[7px] py-1", !status ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:bg-slate-50")}
        >
          {t.home.allShort} <span className="tabular-nums opacity-70">{total}</span>
        </Link>
        {FLOW_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/agent/leads?status=${s}`}
            data-status-filter={s}
            title={t.leadStatus[s]}
            aria-current={status === s ? "page" : undefined}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full border px-[7px] py-1",
              s === "WON"
                ? status === s
                  ? "border-green-700 bg-green-600 font-semibold text-white"
                  : "border-green-500 bg-green-50 font-semibold text-green-800 hover:bg-green-100"
                : status === s
                  ? "border-slate-900 bg-slate-900 text-white"
                  : cn(
                      "border-slate-300 bg-white hover:bg-slate-50",
                      s === "MEETING_SCHEDULED" && !!counts[s] && "border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100",
                      !counts[s] && "text-slate-400",
                    ),
            )}
          >
            {t.leadStatusShort[s]} <span className="tabular-nums opacity-70">{counts[s] ?? 0}</span>
          </Link>
        ))}
        <span className="mx-1 shrink-0 self-stretch border-l border-slate-300" aria-hidden />
        {CLOSED_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/agent/leads?status=${s}`}
            data-status-filter={s}
            title={t.leadStatus[s]}
            aria-current={status === s ? "page" : undefined}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full border px-[7px] py-1",
              status === s ? "border-slate-700 bg-slate-700 text-white" : "border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:bg-slate-100",
            )}
          >
            {t.leadStatusShort[s]} <span className="tabular-nums opacity-70">{counts[s] ?? 0}</span>
          </Link>
        ))}
      </nav>
      {/* „Bestellung“ immer mit Versandstand: Bezahlt / Versandt / Zugestellt */}
      {(
        <nav className="-mt-2 mb-4 flex flex-wrap items-center justify-end gap-1 text-xs" aria-label={t.leadStatus.WON} data-testid="stage-filter">
          <span className="mr-1 text-slate-500">{t.leadStatus.WON}:</span>
          {([null, "PAID", "SHIPPED", "DELIVERED"] as const).map((st) => (
            <Link
              key={st ?? "all"}
              href={`/agent/leads?status=WON${st ? `&stage=${st}` : ""}`}
              data-stage-filter={st ?? "all"}
              aria-current={stage === st ? "page" : undefined}
              className={cn("rounded-full border px-2 py-0.5", stage === st ? "border-green-700 bg-green-600 text-white" : "border-green-300 bg-white text-green-800 hover:bg-green-50")}
            >
              {st ? t.lead.stage[st] : t.home.allShort} <span className="tabular-nums opacity-70">{st ? (stages[st] ?? 0) : (counts.WON ?? 0)}</span>
            </Link>
          ))}
        </nav>
      )}
      <LeadTable t={t} locale={locale} data={data} showOwner={ctx.showOwner} base="/agent/leads" params={sp} viewerRole={user.role} />
    </AppShell>
  );
}
