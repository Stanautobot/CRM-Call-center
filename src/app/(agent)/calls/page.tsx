import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { CallDirection, Disposition } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { dateTimeFormatter, formatDuration } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { contactName } from "@/modules/contacts/search";

type SP = { direction?: string; disposition?: string; agent?: string; from?: string; to?: string };

const select = "h-9 rounded-md border border-slate-300 bg-white px-2 text-sm";

export default async function CallsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const isLead = user.role !== "AGENT";

  const where: Prisma.CallWhereInput = {};
  // Agenten sehen nur eigene Anrufe (Datenminimierung)
  if (!isLead) where.agentId = user.id;
  else if (sp.agent) where.agentId = sp.agent;
  if (sp.direction && sp.direction in CallDirection) where.direction = sp.direction as CallDirection;
  if (sp.disposition && sp.disposition in Disposition) where.disposition = sp.disposition as Disposition;
  if (sp.from || sp.to) {
    where.startedAt = {
      ...(sp.from ? { gte: new Date(`${sp.from}T00:00:00`) } : {}),
      ...(sp.to ? { lte: new Date(`${sp.to}T23:59:59`) } : {}),
    };
  }

  const [calls, agents] = await Promise.all([
    prisma.call.findMany({ where, orderBy: { startedAt: "desc" }, take: 200, include: { contact: true, agent: true } }),
    isLead ? prisma.user.findMany({ where: { role: "AGENT" }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  const dt = dateTimeFormatter(locale);

  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.calls.title}</h1>
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <label>
          <span className="block text-slate-500">{t.calls.direction}</span>
          <select name="direction" defaultValue={sp.direction ?? ""} className={select}>
            <option value="">{t.calls.all}</option>
            <option value="INBOUND">{t.call.inbound}</option>
            <option value="OUTBOUND">{t.call.outbound}</option>
          </select>
        </label>
        <label>
          <span className="block text-slate-500">{t.calls.result}</span>
          <select name="disposition" defaultValue={sp.disposition ?? ""} className={select}>
            <option value="">{t.calls.all}</option>
            {Object.values(Disposition).map((d) => (
              <option key={d} value={d}>
                {t.disposition[d]}
              </option>
            ))}
          </select>
        </label>
        {isLead && (
          <label>
            <span className="block text-slate-500">{t.calls.agent}</span>
            <select name="agent" defaultValue={sp.agent ?? ""} className={select}>
              <option value="">{t.calls.all}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span className="block text-slate-500">{t.calls.from}</span>
          <input type="date" name="from" defaultValue={sp.from} className={select} />
        </label>
        <label>
          <span className="block text-slate-500">{t.calls.to}</span>
          <input type="date" name="to" defaultValue={sp.to} className={select} />
        </label>
        <Button type="submit">{t.calls.filter}</Button>
      </form>
      <p className="mb-2 text-sm text-slate-500">{fmt(t.calls.count, { count: calls.length })}</p>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-2">{t.calls.time}</th>
              <th className="px-3 py-2">{t.calls.direction}</th>
              <th className="px-3 py-2">{t.calls.number}</th>
              <th className="px-3 py-2">{t.calls.contact}</th>
              {isLead && <th className="px-3 py-2">{t.calls.agent}</th>}
              <th className="px-3 py-2">{t.calls.duration}</th>
              <th className="px-3 py-2">{t.calls.result}</th>
              <th className="px-3 py-2">{t.calls.note}</th>
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="calls-table">
            {calls.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2 whitespace-nowrap">{dt.format(c.startedAt)}</td>
                <td className="px-3 py-2">{c.direction === "INBOUND" ? t.call.inbound : t.call.outbound}</td>
                <td className="px-3 py-2 font-mono whitespace-nowrap">{formatPhone(c.e164)}</td>
                <td className="px-3 py-2">
                  {c.contact ? (
                    <Link href={`/contacts/${c.contact.id}`} className="hover:underline">
                      {contactName(c.contact)}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
                {isLead && <td className="px-3 py-2">{c.agent?.name}</td>}
                <td className="px-3 py-2 font-mono">{formatDuration(c.durationSec)}</td>
                <td className="px-3 py-2">{c.disposition ? t.disposition[c.disposition] : t.calls.inProgress}</td>
                <td className="max-w-xs truncate px-3 py-2 text-slate-600">{c.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
