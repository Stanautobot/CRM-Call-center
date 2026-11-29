import Link from "next/link";
import { LeadStatus } from "@prisma/client";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { InboundLookup } from "@/components/calls/inbound-lookup";
import { inboundLabels } from "@/components/calls/labels";
import { AgentHeader } from "@/components/leads/agent-header";
import { LeadTable, filterFromParams, isLeadStatus, type LeadParams } from "@/components/leads/lead-table";
import { LEAD_BUCKETS, leadCounts, listLeads } from "@/modules/leads/status";
import { agentContext } from "@/modules/leads/agent-context";
import { cn } from "@/lib/cn";

type SP = LeadParams & { forbidden?: string };

export default async function AgentHome({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const status: LeadStatus = isLeadStatus(sp.status, LEAD_BUCKETS) ? sp.status : "NEW";
  const [counts, data] = await Promise.all([leadCounts(ctx.scope), listLeads(ctx.scope, { ...filterFromParams(sp), status })]);

  return (
    <AppShell user={user} forbidden={sp.forbidden === "1"}>
      <AgentHeader t={t} name={ctx.me.name} status={ctx.me.status} hasActiveCall={ctx.hasActiveCall} active="home" openTickets={ctx.openTickets} />

      <details className="mb-5 rounded-lg border border-slate-200 bg-white p-3" open>
        <summary className="cursor-pointer text-sm font-medium text-slate-700">📞 {t.home.inbound}</summary>
        <div className="mt-3">
          <InboundLookup labels={inboundLabels(t)} />
        </div>
      </details>

      <ul className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="lead-buckets">
        {LEAD_BUCKETS.map((b) => (
          <li key={b}>
            <Link
              href={`/agent?status=${b}`}
              aria-current={status === b ? "page" : undefined}
              data-bucket={b}
              className={cn(
                "flex items-baseline justify-between rounded-lg border px-3 py-2 text-sm",
                b === "WON"
                  ? cn("border-green-500 bg-green-50 font-semibold text-green-800 hover:bg-green-100", status === b && "ring-2 ring-green-600")
                  : cn("bg-white hover:bg-slate-50", status === b ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200"),
              )}
            >
              <span>{t.leadStatus[b]}</span>
              <span className="text-lg font-semibold tabular-nums" data-testid={`bucket-${b}`}>
                {counts[b] ?? 0}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mb-2 text-lg font-semibold" data-testid="lead-table-title">
        {t.leadStatus[status]} ({data.total})
      </h2>
      <LeadTable t={t} locale={locale} data={data} showOwner={ctx.showOwner} base="/agent" params={sp}
        activeCall={ctx.activeCallContactId && ctx.activeCallStartedAt ? { contactId: ctx.activeCallContactId, startedAt: ctx.activeCallStartedAt } : null} fixedStatus={status} />
    </AppShell>
  );
}
