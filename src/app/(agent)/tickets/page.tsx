import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Priority, TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { dateTimeFormatter } from "@/lib/format";
import { TICKET_CATEGORIES } from "@/config/tickets";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PriorityBadge, SlaBadge, slaRowClass } from "@/components/tickets/sla-badge";
import { CLOSED_STATUSES, slaState } from "@/modules/tickets/sla";
import { contactName } from "@/modules/contacts/search";

type SP = { status?: string; priority?: string; category?: string; mine?: string; overdue?: string; q?: string };
const select = "h-9 rounded-md border border-slate-300 bg-white px-2 text-sm";

export default async function TicketsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const status = sp.status ?? "OPEN_ALL";

  const where: Prisma.TicketWhereInput = {};
  if (status === "OPEN_ALL") where.status = { notIn: CLOSED_STATUSES };
  else if (status in TicketStatus) where.status = status as TicketStatus;
  if (sp.priority && sp.priority in Priority) where.priority = sp.priority as Priority;
  if (sp.category) where.category = sp.category;
  if (sp.mine === "1") where.assigneeId = user.id;
  if (sp.overdue === "1") {
    where.slaDueAt = { lt: new Date() };
    where.status = { notIn: CLOSED_STATUSES };
  }
  const q = sp.q?.trim();
  if (q) {
    const n = Number(q.replace(/^#/, ""));
    where.OR = [{ subject: { contains: q, mode: "insensitive" } }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : [])];
  }

  const tickets = await prisma.ticket.findMany({
    where,
    orderBy: [{ slaDueAt: "asc" }, { priority: "asc" }],
    take: 200,
    include: { contact: true, assignee: true },
  });
  const dt = dateTimeFormatter(locale);
  const now = new Date();

  return (
    <AppShell user={user}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t.tickets.title}</h1>
        <Link href="/tickets/new" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
          + {t.tickets.new}
        </Link>
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <label>
          <span className="block text-slate-500">#/{t.tickets.subject}</span>
          <Input name="q" defaultValue={q} className="w-48" />
        </label>
        <label>
          <span className="block text-slate-500">{t.tickets.status}</span>
          <select name="status" defaultValue={status} className={select}>
            <option value="OPEN_ALL">{t.tickets.open}</option>
            <option value="ALL">{t.tickets.all}</option>
            {Object.values(TicketStatus).map((s) => (
              <option key={s} value={s}>
                {t.ticketStatus[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-slate-500">{t.tickets.priority}</span>
          <select name="priority" defaultValue={sp.priority ?? ""} className={select}>
            <option value="">{t.tickets.all}</option>
            {Object.values(Priority).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-slate-500">{t.tickets.category}</span>
          <select name="category" defaultValue={sp.category ?? ""} className={select}>
            <option value="">{t.tickets.all}</option>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t.ticketCategory[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-9 items-center gap-1">
          <input type="checkbox" name="mine" value="1" defaultChecked={sp.mine === "1"} /> {t.tickets.onlyMine}
        </label>
        <label className="flex h-9 items-center gap-1">
          <input type="checkbox" name="overdue" value="1" defaultChecked={sp.overdue === "1"} /> {t.tickets.onlyOverdue}
        </label>
        <Button type="submit">{t.tickets.filter}</Button>
      </form>
      <p className="mb-2 text-sm text-slate-500">{fmt(t.tickets.count, { count: tickets.length })}</p>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">{t.tickets.subject}</th>
              <th className="px-3 py-2">{t.tickets.priority}</th>
              <th className="px-3 py-2">{t.tickets.status}</th>
              <th className="px-3 py-2">{t.tickets.sla}</th>
              <th className="px-3 py-2">{t.tickets.contact}</th>
              <th className="px-3 py-2">{t.tickets.assignee}</th>
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="tickets-table">
            {tickets.map((tk) => {
              const state = slaState(tk, now);
              return (
                <tr key={tk.id} className={slaRowClass[state]} data-sla={state}>
                  <td className="px-3 py-2 font-mono text-xs">{tk.number}</td>
                  <td className="px-3 py-2">
                    <Link href={`/tickets/${tk.id}`} className="font-medium hover:underline">
                      {tk.subject}
                    </Link>
                    <span className="block text-xs text-slate-500">
                      {tk.category ? t.ticketCategory[tk.category as keyof typeof t.ticketCategory] ?? tk.category : ""} · {t.channel[tk.channel]}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <PriorityBadge priority={tk.priority} />
                  </td>
                  <td className="px-3 py-2">{t.ticketStatus[tk.status]}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <SlaBadge state={state} label={t.slaState[state]} due={tk.slaDueAt ? dt.format(tk.slaDueAt) : undefined} />
                  </td>
                  <td className="px-3 py-2">{tk.contact ? contactName(tk.contact) : "—"}</td>
                  <td className="px-3 py-2">{tk.assignee?.name ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
