import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { timeFormatter } from "@/lib/format";
import { AutoRefresh } from "@/components/auto-refresh";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";

export default async function SupervisorPage({ searchParams }: { searchParams: Promise<{ forbidden?: string }> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [agents, openTickets, activeCampaigns, contacts, callsToday, overdueTickets] = await Promise.all([
    prisma.user.findMany({ where: { role: "AGENT", active: true }, orderBy: { name: "asc" } }),
    prisma.ticket.count({ where: { status: { notIn: ["RESOLVED", "CLOSED"] } } }),
    prisma.campaign.count({ where: { status: "ACTIVE" } }),
    prisma.contact.count({ where: { deletedAt: null } }),
    prisma.call.count({ where: { startedAt: { gte: startOfDay } } }),
    prisma.ticket.count({ where: { status: { notIn: ["RESOLVED", "CLOSED"] }, slaDueAt: { lt: new Date() } } }),
  ]);
  const tf = timeFormatter(locale);
  const kpis: { label: string; value: number; id: string; href?: string; alert?: boolean }[] = [
    { label: t.supervisor.openTickets, value: openTickets, id: "kpi-open-tickets", href: "/tickets" },
    { label: t.supervisor.overdueTickets, value: overdueTickets, id: "kpi-overdue-tickets", href: "/tickets?overdue=1", alert: overdueTickets > 0 },
    { label: t.supervisor.activeCampaigns, value: activeCampaigns, id: "kpi-active-campaigns" },
    { label: t.supervisor.contacts, value: contacts, id: "kpi-contacts" },
    { label: t.supervisor.callsToday, value: callsToday, id: "kpi-calls-today" },
  ];

  return (
    <AppShell user={user} forbidden={(await searchParams).forbidden === "1"}>
      <AutoRefresh seconds={10} />
      <h1 className="mb-6 text-2xl font-semibold">{t.supervisor.title}</h1>
      <div className="mb-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.id} className={k.alert ? "border-red-300 bg-red-50" : undefined}>
            <CardTitle>{k.href ? <Link href={k.href} className="hover:underline">{k.label}</Link> : k.label}</CardTitle>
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
              <span className="flex items-center gap-2">
                <span className="text-xs text-slate-400">{fmt(t.supervisor.since, { time: tf.format(a.statusSince) })}</span>
                <StatusBadge status={a.status} label={t.status[a.status]} />
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </AppShell>
  );
}
