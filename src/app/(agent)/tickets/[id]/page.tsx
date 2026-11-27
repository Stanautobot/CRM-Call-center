import Link from "next/link";
import { notFound } from "next/navigation";
import { Priority, TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import type { Dictionary } from "@/i18n/de";
import { audit } from "@/lib/audit";
import { formatPhone } from "@/lib/phone";
import { dateTimeFormatter, formatDuration } from "@/lib/format";
import { EMAIL_TEMPLATE_KEYS, TICKET_CATEGORIES } from "@/config/tickets";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PriorityBadge, SlaBadge } from "@/components/tickets/sla-badge";
import { EmailComposer } from "@/components/tickets/email-composer";
import { EscalationForm } from "@/components/tickets/escalation-form";
import { CLOSED_STATUSES, slaState } from "@/modules/tickets/sla";
import { renderTemplate } from "@/modules/tickets/templates";
import { addCommentAction, updateTicketAction } from "@/modules/tickets/actions";
import { contactName } from "@/modules/contacts/search";

const select = "h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const { id } = await params;
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      contact: true,
      assignee: true,
      events: { orderBy: { createdAt: "desc" }, include: { user: true } },
      calls: { orderBy: { startedAt: "desc" }, include: { agent: true } },
      kbArticles: true,
    },
  });
  if (!ticket) notFound();
  await audit({ userId: user.id, action: "view", entityType: "Ticket", entityId: ticket.id });

  const users = await prisma.user.findMany({ where: { active: true }, orderBy: [{ role: "desc" }, { name: "asc" }] });
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const supervisor = users.find((u) => u.role === "SUPERVISOR");
  const dt = dateTimeFormatter(locale);
  const state = slaState(ticket);
  const closed = CLOSED_STATUSES.includes(ticket.status);

  const vars = {
    name: ticket.contact ? contactName(ticket.contact) : "",
    number: ticket.number,
    subject: ticket.subject,
    agent: user.name ?? "",
  };
  const contactLocale = ticket.contact?.locale ?? "de";
  const rendered = Object.fromEntries(EMAIL_TEMPLATE_KEYS.map((k) => [k, renderTemplate(k, contactLocale, vars)]));

  return (
    <AppShell user={user}>
      <Link href="/tickets" className="text-sm text-slate-500 hover:underline">
        ← {t.common.back}
      </Link>
      <div className="mb-4 mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold" data-testid="ticket-title">
          <span className="mr-2 font-mono text-slate-400">#{ticket.number}</span>
          {ticket.subject}
        </h1>
        <PriorityBadge priority={ticket.priority} />
        <span className="text-sm" data-testid="ticket-status">
          {t.ticketStatus[ticket.status]}
        </span>
        <SlaBadge state={state} label={t.slaState[state]} due={ticket.slaDueAt ? dt.format(ticket.slaDueAt) : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="space-y-2 text-sm">
            {ticket.description && <p className="whitespace-pre-wrap">{ticket.description}</p>}
            <p className="text-slate-500">
              {t.tickets.contact}:{" "}
              {ticket.contact ? (
                <Link href={`/contacts/${ticket.contact.id}`} className="text-slate-900 underline">
                  {contactName(ticket.contact)}
                </Link>
              ) : (
                "—"
              )}{" "}
              · {t.tickets.channel}: {t.channel[ticket.channel]} · {t.tickets.created}: {dt.format(ticket.createdAt)}
            </p>
            {ticket.calls.length > 0 && (
              <ul className="text-slate-500">
                {ticket.calls.map((c) => (
                  <li key={c.id}>
                    📞 {t.tickets.linkedCall}: {dt.format(c.startedAt)} · <span className="font-mono">{formatPhone(c.e164)}</span> ·{" "}
                    {c.agent?.name} · {formatDuration(c.durationSec)}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardTitle>{t.tickets.history}</CardTitle>
            <form action={addCommentAction} className="mb-4 flex gap-2">
              <input type="hidden" name="ticketId" value={ticket.id} />
              <textarea
                name="text"
                required
                rows={2}
                aria-label={t.tickets.comment}
                placeholder={t.tickets.comment}
                className="flex-1 rounded-md border border-slate-300 p-2 text-sm"
              />
              <Button type="submit" variant="outline">
                {t.tickets.addComment}
              </Button>
            </form>
            <ol className="space-y-3 text-sm" data-testid="ticket-history">
              {ticket.events.map((e) => (
                <li key={e.id} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-xs text-slate-500">
                    {dt.format(e.createdAt)} · {e.user?.name ?? "System"}
                  </p>
                  <EventText type={e.type} data={(e.data ?? {}) as Record<string, string>} t={t} userName={userName} />
                </li>
              ))}
            </ol>
          </Card>

          <Card>
            <CardTitle>{t.email.title}</CardTitle>
            <EmailComposer ticketId={ticket.id} to={ticket.contact?.email ?? null} rendered={rendered} labels={t.email} />
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardTitle>{t.tickets.actions}</CardTitle>
            <form action={updateTicketAction} className="space-y-3 text-sm">
              <input type="hidden" name="ticketId" value={ticket.id} />
              <label className="block">
                <span className="text-slate-500">{t.tickets.status}</span>
                <select name="status" defaultValue={ticket.status} className={select}>
                  {Object.values(TicketStatus).map((s) => (
                    <option key={s} value={s}>
                      {t.ticketStatus[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500">{t.tickets.priority}</span>
                <select name="priority" defaultValue={ticket.priority} className={select}>
                  {Object.values(Priority).map((p) => (
                    <option key={p} value={p}>
                      {t.priorityHelp[p]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500">{t.tickets.category}</span>
                <select name="category" defaultValue={ticket.category ?? ""} className={select}>
                  <option value="">—</option>
                  {TICKET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t.ticketCategory[c]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-500">{t.tickets.assignee}</span>
                <select name="assigneeId" defaultValue={ticket.assigneeId ?? ""} className={select}>
                  <option value="">{t.tickets.unassigned}</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" className="w-full">
                {t.tickets.save}
              </Button>
            </form>
          </Card>

          {closed ? (
            <Card>
              <CardTitle>{t.kb.title}</CardTitle>
              {ticket.kbArticles.map((a) => (
                <p key={a.id} className="mb-2 text-sm">
                  <Link href={`/kb/${a.id}`} className="underline">
                    {a.title}
                  </Link>
                </p>
              ))}
              <Link
                href={`/kb/new?ticketId=${ticket.id}`}
                className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50"
              >
                📘 {t.kb.fromTicket}
              </Link>
            </Card>
          ) : (
            <Card>
              <details>
                <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
                  {t.escalation.title}
                </summary>
                <div className="mt-3">
                  <EscalationForm
                    ticketId={ticket.id}
                    users={users.filter((u) => u.id !== user.id).map((u) => ({ id: u.id, name: u.name, role: t.roles[u.role] }))}
                    defaultTo={supervisor?.id}
                    labels={t.escalation}
                  />
                </div>
              </details>
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function EventText({
  type,
  data,
  t,
  userName,
}: {
  type: string;
  data: Record<string, string>;
  t: Dictionary;
  userName: Map<string, string>;
}) {
  const st = (s?: string) => (s && s in t.ticketStatus ? t.ticketStatus[s as TicketStatus] : (s ?? "—"));
  switch (type) {
    case "status_changed":
      return <p>{fmt(t.events.status_changed, { from: st(data.from), to: st(data.to) })}</p>;
    case "priority_changed":
      return <p>{fmt(t.events.priority_changed, { from: data.from, to: data.to })}</p>;
    case "assigned":
      return <p>{fmt(t.events.assigned, { to: (data.to && userName.get(data.to)) || t.tickets.unassigned })}</p>;
    case "comment":
      return <p className="whitespace-pre-wrap">💬 {data.text}</p>;
    case "escalated":
      return (
        <div className="rounded-md bg-red-50 p-2">
          <p className="font-medium text-red-800">{fmt(t.events.escalated, { to: userName.get(data.to) ?? "—" })}</p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {(["what", "impact", "tried", "needed", "deadline"] as const).map((k) => (
              <div key={k} className="contents">
                <dt className="text-slate-500">{t.escalation[k]}</dt>
                <dd className="whitespace-pre-wrap">{data[k]}</dd>
              </div>
            ))}
          </dl>
        </div>
      );
    case "email_prepared":
      return <p>✉ {fmt(t.events.email_prepared, { subject: data.subject })}</p>;
    case "kb_created":
      return <p>📘 {fmt(t.events.kb_created, { title: data.title })}</p>;
    case "category_changed":
      return <p>{t.events.category_changed}</p>;
    default:
      return <p>{t.events.created}</p>;
  }
}
