import { LeadStatus } from "@prisma/client";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AgentHeader } from "@/components/leads/agent-header";
import { LeadTable, isLeadStatus } from "@/components/leads/lead-table";
import { listLeads } from "@/modules/leads/status";
import { agentContext } from "@/modules/leads/agent-context";

type SP = { status?: string; q?: string; page?: string };
const ALL = Object.values(LeadStatus);

export default async function AgentLeads({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const status = isLeadStatus(sp.status, ALL) ? sp.status : null;
  const data = await listLeads(ctx.scope, { status, q: sp.q, page: Number(sp.page) || 1 });
  const qs = (page: number) => `/agent/leads?${new URLSearchParams({ ...(status ? { status } : {}), ...(sp.q ? { q: sp.q } : {}), page: String(page) })}`;

  return (
    <AppShell user={user}>
      <AgentHeader t={t} name={ctx.me.name} status={ctx.me.status} hasActiveCall={ctx.hasActiveCall} active="leads" openTickets={ctx.openTickets} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={sp.q} placeholder={t.home.search} aria-label={t.home.search} className="max-w-xs" />
        <select name="status" defaultValue={status ?? ""} aria-label={t.home.status} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
          <option value="">{t.home.allStatuses}</option>
          {ALL.map((s) => (
            <option key={s} value={s}>
              {t.leadStatus[s]}
            </option>
          ))}
        </select>
        <Button type="submit">{t.contacts.searchButton}</Button>
      </form>
      <h2 className="mb-2 text-lg font-semibold">
        {status ? t.leadStatus[status] : t.home.allStatuses} ({data.total})
      </h2>
      <LeadTable t={t} locale={locale} data={data} showOwner={ctx.showOwner} pageHref={qs} />
    </AppShell>
  );
}
