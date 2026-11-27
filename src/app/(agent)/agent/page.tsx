import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ forbidden?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const [me, tasks, tickets] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.task.findMany({
      where: { assigneeId: user.id, status: "OPEN" },
      orderBy: { dueAt: "asc" },
      take: 10,
      include: { contact: true },
    }),
    prisma.ticket.findMany({
      where: { assigneeId: user.id, status: { notIn: ["RESOLVED", "CLOSED"] } },
      orderBy: [{ priority: "asc" }, { slaDueAt: "asc" }],
      take: 10,
    }),
  ]);
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

  return (
    <AppShell user={user} forbidden={(await searchParams).forbidden === "1"}>
      <div className="mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-semibold">{fmt(t.agent.welcome, { name: me.name })}</h1>
        <StatusBadge status={me.status} label={t.status[me.status]} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>{t.agent.myTasks}</CardTitle>
          {tasks.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
          <ul className="divide-y text-sm">
            {tasks.map((task) => (
              <li key={task.id} className="flex justify-between py-2">
                <span>{task.title}</span>
                <span className="text-slate-500">{dt.format(task.dueAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>{t.agent.myTickets}</CardTitle>
          {tickets.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
          <ul className="divide-y text-sm">
            {tickets.map((ticket) => (
              <li key={ticket.id} className="flex justify-between gap-2 py-2">
                <span>
                  <span className="mr-2 font-mono text-xs text-slate-500">#{ticket.number}</span>
                  {ticket.subject}
                </span>
                <span className="font-semibold">{ticket.priority}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="mt-6 text-sm text-slate-500">{t.agent.comingSoon}</p>
    </AppShell>
  );
}
