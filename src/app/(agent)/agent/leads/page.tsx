import { LeadStatus } from "@prisma/client";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { AgentHeader } from "@/components/leads/agent-header";
import { LeadTable, filterFromParams, isLeadStatus, type LeadParams } from "@/components/leads/lead-table";
import { STATUS_ORDER, leadCounts, listLeads } from "@/modules/leads/status";
import { agentContext } from "@/modules/leads/agent-context";
import Link from "next/link";
import { cn } from "@/lib/cn";

const ALL = Object.values(LeadStatus);

/** Alle eigenen Leads; Status als Filterleiste mit Anzahl. */
export default async function AgentLeads({ searchParams }: { searchParams: Promise<LeadParams> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const status = isLeadStatus(sp.status, ALL) ? sp.status : null;
  const [counts, data] = await Promise.all([leadCounts(ctx.scope), listLeads(ctx.scope, { ...filterFromParams(sp), status })]);
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <AppShell user={user}>
      <AgentHeader t={t} name={ctx.me.name} status={ctx.me.status} hasActiveCall={ctx.hasActiveCall} active="leads" openTickets={ctx.openTickets} />
      <nav className="mb-4 flex flex-wrap gap-1.5 text-sm" aria-label={t.home.status} data-testid="status-filter">
        <Link href="/agent/leads" className={cn("rounded-full border px-3 py-1", !status ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:bg-slate-50")}>
          {t.home.allStatuses} ({total})
        </Link>
        {STATUS_ORDER.filter((s) => counts[s]).map((s) => (
          <Link
            key={s}
            href={`/agent/leads?status=${s}`}
            data-status-filter={s}
            className={cn(
              "rounded-full border px-3 py-1",
              s === "WON"
                ? status === s
                  ? "border-green-700 bg-green-600 font-semibold text-white"
                  : "border-green-500 bg-green-50 font-semibold text-green-800 hover:bg-green-100"
                : status === s
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-white hover:bg-slate-50",
            )}
          >
            {t.leadStatus[s]} ({counts[s]})
          </Link>
        ))}
      </nav>
      <LeadTable t={t} locale={locale} data={data} showOwner={ctx.showOwner} base="/agent/leads" params={sp}
        activeCall={ctx.activeCallContactId && ctx.activeCallStartedAt ? { contactId: ctx.activeCallContactId, startedAt: ctx.activeCallStartedAt } : null} />
    </AppShell>
  );
}
