import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { dateTimeFormatter } from "@/lib/format";
import { berlinMidnight } from "@/modules/reports/period";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type SP = { action?: string; user?: string; entity?: string; from?: string; to?: string };
const select = "h-9 rounded-md border border-slate-300 bg-white px-2 text-sm";
const iso = /^\d{4}-\d{2}-\d{2}$/;

/** Wer hat wann was angesehen/geändert/exportiert (nur Admin). */
export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const where: Prisma.AuditLogWhereInput = {};
  if (sp.action) where.action = sp.action;
  if (sp.user) where.userId = sp.user;
  if (sp.entity) where.entityType = sp.entity;
  if ((sp.from && iso.test(sp.from)) || (sp.to && iso.test(sp.to))) {
    where.createdAt = {
      ...(sp.from && iso.test(sp.from) ? { gte: berlinMidnight(sp.from) } : {}),
      ...(sp.to && iso.test(sp.to) ? { lt: new Date(berlinMidnight(sp.to).getTime() + 86400_000) } : {}),
    };
  }
  const [logs, actions, entities, users] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 500, include: { user: true } }),
    prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
    prisma.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } }),
    prisma.user.findMany({ orderBy: { name: "asc" } }),
  ]);
  const dt = dateTimeFormatter(locale);
  const link = (type: string, id: string | null) =>
    id && type === "Contact" ? `/contacts/${id}` : id && type === "Ticket" ? `/tickets/${id}` : id && type === "Campaign" ? `/campaigns/${id}` : null;

  return (
    <AppShell user={user}>
      <div className="mb-4 flex items-center gap-4">
        <Link href="/admin" className="text-sm text-slate-500 hover:underline">
          ← {t.admin.title}
        </Link>
        <h1 className="text-2xl font-semibold">{t.audit.title}</h1>
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <label>
          <span className="block text-slate-500">{t.audit.action}</span>
          <select name="action" defaultValue={sp.action ?? ""} className={select}>
            <option value="">{t.audit.all}</option>
            {actions.map((a) => (
              <option key={a.action}>{a.action}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-slate-500">{t.audit.entity}</span>
          <select name="entity" defaultValue={sp.entity ?? ""} className={select}>
            <option value="">{t.audit.all}</option>
            {entities.map((e) => (
              <option key={e.entityType}>{e.entityType}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-slate-500">{t.audit.user}</span>
          <select name="user" defaultValue={sp.user ?? ""} className={select}>
            <option value="">{t.audit.all}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-slate-500">{t.reports.from}</span>
          <input type="date" name="from" defaultValue={sp.from} className={select} />
        </label>
        <label>
          <span className="block text-slate-500">{t.reports.to}</span>
          <input type="date" name="to" defaultValue={sp.to} className={select} />
        </label>
        <Button type="submit">{t.audit.filter}</Button>
      </form>
      <p className="mb-2 text-sm text-slate-500">{fmt(t.audit.count, { count: logs.length })}</p>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-2">{t.audit.time}</th>
              <th className="px-3 py-2">{t.audit.user}</th>
              <th className="px-3 py-2">{t.audit.action}</th>
              <th className="px-3 py-2">{t.audit.entity}</th>
              <th className="px-3 py-2">{t.audit.details}</th>
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="audit-table">
            {logs.map((l) => {
              const href = link(l.entityType, l.entityId);
              return (
                <tr key={l.id}>
                  <td className="px-3 py-1.5 whitespace-nowrap">{dt.format(l.createdAt)}</td>
                  <td className="px-3 py-1.5">{l.user?.name ?? t.audit.system}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{l.action}</td>
                  <td className="px-3 py-1.5">
                    {href ? (
                      <Link href={href} className="underline">
                        {l.entityType}
                      </Link>
                    ) : (
                      l.entityType
                    )}
                  </td>
                  <td className="max-w-md truncate px-3 py-1.5 font-mono text-xs text-slate-500" title={l.meta ? JSON.stringify(l.meta) : ""}>
                    {l.meta ? JSON.stringify(l.meta) : ""}
                    {l.ip ? ` · ${l.ip}` : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
