import Link from "next/link";
import type { LeadStatus } from "@prisma/client";
import type { Dictionary } from "@/i18n/de";
import { fmt } from "@/i18n";
import { prisma } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { dateTimeFormatter } from "@/lib/format";
import { contactName } from "@/modules/contacts/search";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { MANUAL_STATUSES, type listLeads } from "@/modules/leads/status";
import { callButtonLabels } from "@/components/calls/labels";
import { LeadStatusSelect } from "./lead-status-select";
import { LeadActions } from "./lead-actions";

type Data = Awaited<ReturnType<typeof listLeads>>;

/** Lead-Tabelle (Startseite und Reiter „Leads“). */
export async function LeadTable({
  t,
  locale,
  data,
  showOwner,
  pageHref,
}: {
  t: Dictionary;
  locale: string;
  data: Data;
  showOwner: boolean;
  pageHref: (page: number) => string;
}) {
  const numbers = data.rows.flatMap((r) => r.phones.map((p) => p.e164));
  const dnc = new Set((await prisma.doNotCall.findMany({ where: { e164: { in: numbers } } })).map((d) => d.e164));
  const dt = dateTimeFormatter(locale);
  const statusLabels = { status: t.home.status, callbackAt: t.home.callbackAt, ok: t.home.ok, confirmDnc: t.home.confirmDnc, names: t.leadStatus };
  const actionLabels = { ...t.home, call: callButtonLabels(t) };
  const offset = (data.page - 1) * 50;
  const now = new Date();

  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="w-10 px-3 py-2"></th>
              <th className="px-3 py-2 font-medium">{t.home.leadName}</th>
              <th className="px-3 py-2 font-medium">{t.home.company}</th>
              <th className="px-3 py-2 font-medium">{t.home.phone}</th>
              <th className="px-3 py-2 font-medium">{t.home.lastContact}</th>
              {showOwner && <th className="px-3 py-2 font-medium">{t.home.owner}</th>}
              <th className="px-3 py-2 font-medium">{t.home.status}</th>
              <th className="px-3 py-2 font-medium">{t.home.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="lead-table">
            {data.rows.map((c, i) => {
              const phone = c.phones[0]?.e164 ?? null;
              const blocked = c.phones.some((p) => dnc.has(p.e164));
              return (
                <tr key={c.id} data-lead={c.id} data-status={c.leadStatus}>
                  <td className="px-3 py-2 text-slate-400">{offset + i + 1}.</td>
                  <td className="px-3 py-2">
                    <Link href={`/contacts/${c.id}`} className="font-medium hover:underline">
                      {contactName(c)}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{c.company?.name ?? "—"}</td>
                  <td className={`whitespace-nowrap px-3 py-2 font-mono ${blocked ? "text-slate-400 line-through" : ""}`}>{phone ? formatPhone(phone) : "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{c.lastContactAt ? dt.format(c.lastContactAt) : "—"}</td>
                  {showOwner && <td className="px-3 py-2 text-slate-600">{c.owner?.name ?? "—"}</td>}
                  <td className="px-3 py-2">
                    <LeadStatusSelect contactId={c.id} status={c.leadStatus} options={MANUAL_STATUSES} labels={statusLabels} />
                    {c.tasks[0] && (
                      <span className={`mt-0.5 block text-xs ${c.tasks[0].dueAt < now ? "font-medium text-red-600" : "text-slate-500"}`} data-testid="callback-due">
                        ⏰ {dt.format(c.tasks[0].dueAt)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1">
                    <LeadActions
                      contactId={c.id}
                      e164={phone}
                      display={phone ? formatPhone(phone) : ""}
                      hasEmail={!!c.email}
                      blocked={blocked}
                      noConsent={!marketingCallAllowed(c)}
                      labels={actionLabels}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {data.rows.length === 0 && <p className="p-4 text-sm text-slate-400">{t.home.empty}</p>}
      </div>
      {data.pages > 1 && (
        <div className="mt-3 flex items-center gap-3 text-sm">
          {data.page > 1 && (
            <Link href={pageHref(data.page - 1)} className="underline">
              {t.home.prev}
            </Link>
          )}
          <span className="text-slate-500">{fmt(t.home.pageOf, { page: data.page, pages: data.pages })}</span>
          {data.page < data.pages && (
            <Link href={pageHref(data.page + 1)} className="underline" data-testid="next-page">
              {t.home.next}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export function isLeadStatus(v: unknown, all: readonly LeadStatus[]): v is LeadStatus {
  return typeof v === "string" && (all as readonly string[]).includes(v);
}
