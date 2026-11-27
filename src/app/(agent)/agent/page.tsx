import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { dateTimeFormatter } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { StatusSwitcher } from "@/components/calls/status-switcher";
import { InboundLookup } from "@/components/calls/inbound-lookup";
import { CallButton } from "@/components/calls/call-button";
import { callButtonLabels, inboundLabels } from "@/components/calls/labels";
import { formatPhone } from "@/lib/phone";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { slaState } from "@/modules/tickets/sla";
import { PriorityBadge, SlaBadge } from "@/components/tickets/sla-badge";

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ forbidden?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const [me, activeCalls, tasks, tickets] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.call.count({ where: { agentId: user.id, state: "IN_PROGRESS" } }),
    prisma.task.findMany({
      where: { assigneeId: user.id, status: "OPEN" },
      orderBy: { dueAt: "asc" },
      take: 10,
      include: { contact: { include: { phones: { orderBy: { isPrimary: "desc" }, take: 1 }, consents: true } } },
    }),
    prisma.ticket.findMany({
      where: { assigneeId: user.id, status: { notIn: ["RESOLVED", "CLOSED"] } },
      orderBy: [{ priority: "asc" }, { slaDueAt: "asc" }],
      take: 10,
    }),
  ]);
  const dnc = new Set(
    (await prisma.doNotCall.findMany({ where: { e164: { in: tasks.flatMap((x) => x.contact?.phones.map((p) => p.e164) ?? []) } } })).map((d) => d.e164),
  );
  const dt = dateTimeFormatter(locale);
  const now = Date.now();

  return (
    <AppShell user={user} forbidden={(await searchParams).forbidden === "1"}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{fmt(t.agent.welcome, { name: me.name })}</h1>
        <StatusSwitcher status={me.status} hasActiveCall={activeCalls > 0} labels={{ ...t.statusSwitch, status: t.status }} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="md:col-span-2">
          <CardTitle>{t.inbound.title}</CardTitle>
          <InboundLookup labels={inboundLabels(t)} disabled={activeCalls > 0} />
        </Card>
        <Card>
          <CardTitle>{t.agent.myTasks}</CardTitle>
          {tasks.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
          <ul className="divide-y text-sm">
            {tasks.map((task) => {
              const phone = task.contact?.phones[0];
              const overdue = task.dueAt.getTime() < now;
              return (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {task.contactId ? (
                      <Link href={`/contacts/${task.contactId}`} className="hover:underline">
                        {task.title}
                      </Link>
                    ) : (
                      task.title
                    )}
                    <span className={overdue ? "block text-xs text-red-600" : "block text-xs text-slate-500"}>
                      {dt.format(task.dueAt)} {overdue && `· ${t.agent.overdue}`}
                    </span>
                  </span>
                  {phone && task.contact && (
                    <CallButton
                      e164={phone.e164}
                      display={formatPhone(phone.e164)}
                      contactId={task.contactId}
                      blocked={dnc.has(phone.e164)}
                      noConsent={!marketingCallAllowed(task.contact)}
                      labels={callButtonLabels(t)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
        <Card>
          <CardTitle>{t.agent.myTickets}</CardTitle>
          {tickets.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
          <ul className="divide-y text-sm">
            {tickets.map((ticket) => {
              const st = slaState(ticket);
              return (
                <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/tickets/${ticket.id}`} className="hover:underline">
                    <span className="mr-2 font-mono text-xs text-slate-500">#{ticket.number}</span>
                    {ticket.subject}
                  </Link>
                  <span className="flex items-center gap-1">
                    <SlaBadge state={st} label={t.slaState[st]} />
                    <PriorityBadge priority={ticket.priority} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}
