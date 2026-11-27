import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";

export default async function SupervisorPage({ searchParams }: { searchParams: Promise<{ forbidden?: string }> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const [agents, openTickets, activeCampaigns, contacts] = await Promise.all([
    prisma.user.findMany({ where: { role: "AGENT", active: true }, orderBy: { name: "asc" } }),
    prisma.ticket.count({ where: { status: { notIn: ["RESOLVED", "CLOSED"] } } }),
    prisma.campaign.count({ where: { status: "ACTIVE" } }),
    prisma.contact.count({ where: { deletedAt: null } }),
  ]);
  const kpis = [
    { label: t.supervisor.openTickets, value: openTickets, id: "kpi-open-tickets" },
    { label: t.supervisor.activeCampaigns, value: activeCampaigns, id: "kpi-active-campaigns" },
    { label: t.supervisor.contacts, value: contacts, id: "kpi-contacts" },
  ];

  return (
    <AppShell user={user} forbidden={(await searchParams).forbidden === "1"}>
      <h1 className="mb-6 text-2xl font-semibold">{t.supervisor.title}</h1>
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {kpis.map((k) => (
          <Card key={k.id}>
            <CardTitle>{k.label}</CardTitle>
            <p className="text-3xl font-semibold" data-testid={k.id}>
              {k.value}
            </p>
          </Card>
        ))}
      </div>
      <Card>
        <CardTitle>{t.supervisor.agents}</CardTitle>
        <ul className="divide-y text-sm">
          {agents.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2">
              <span>
                {a.name} <span className="text-slate-400">· {a.extension}</span>
              </span>
              <StatusBadge status={a.status} label={t.status[a.status]} />
            </li>
          ))}
        </ul>
      </Card>
    </AppShell>
  );
}
