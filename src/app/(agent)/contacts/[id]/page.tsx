import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { audit } from "@/lib/audit";
import { formatPhone } from "@/lib/phone";
import { dateTimeFormatter, formatDuration } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CallButton } from "@/components/calls/call-button";
import { CallTimer } from "@/components/calls/call-timer";
import { callButtonLabels, leadStatusLabels } from "@/components/calls/labels";
import { contactName } from "@/modules/contacts/search";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { slaState } from "@/modules/tickets/sla";
import { PriorityBadge, SlaBadge } from "@/components/tickets/sla-badge";
import { EraseForm } from "@/components/privacy/erase-form";
import { LeadStatusSelect } from "@/components/leads/lead-status-select";
import { MANUAL_STATUSES } from "@/modules/leads/status";

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const { id } = await params;
  const contact = await prisma.contact.findFirst({
    where: { id, deletedAt: null },
    include: {
      phones: { orderBy: { isPrimary: "desc" } },
      consents: { orderBy: { grantedAt: "desc" } },
      company: true,
      owner: true,
      calls: { orderBy: { startedAt: "desc" }, take: 50, include: { agent: true } },
      tickets: { orderBy: { createdAt: "desc" }, take: 20 },
      tasks: { where: { status: "OPEN" }, orderBy: { dueAt: "asc" } },
    },
  });
  if (!contact) notFound();
  const myOpenCall = contact.calls.find((c) => c.state === "IN_PROGRESS" && c.agentId === user.id);
  await audit({ userId: user.id, action: "view", entityType: "Contact", entityId: contact.id });

  const dnc = new Set((await prisma.doNotCall.findMany({ where: { e164: { in: contact.phones.map((p) => p.e164) } } })).map((d) => d.e164));
  const consentOk = marketingCallAllowed(contact);
  const dt = dateTimeFormatter(locale);

  return (
    <AppShell user={user}>
      <Link href="/contacts" className="text-sm text-slate-500 hover:underline">
        ← {t.common.back}
      </Link>
      <div className="mb-4 mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold" data-testid="contact-name">
          {contactName(contact)}
        </h1>
        <span className="font-mono text-sm text-slate-500" title={t.card.customerNo} data-testid="contact-customer-no">
          #{contact.customerNo}
        </span>
        {!consentOk && <Badge className="bg-amber-100 text-amber-800">{t.contacts.noConsent}</Badge>}
        <LeadStatusSelect
          contactId={contact.id}
          status={contact.leadStatus}
          options={MANUAL_STATUSES}
          labels={leadStatusLabels(t)}
          inCall={!!myOpenCall}
        />
        {myOpenCall && <CallTimer startedAt={myOpenCall.startedAt.toISOString()} title={t.home.inCall} />}
        <Link
          href={`/tickets/new?contactId=${contact.id}${myOpenCall ? `&callId=${myOpenCall.id}` : ""}`}
          data-testid={myOpenCall ? "ticket-from-call" : undefined}
          className="ml-auto rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          + {myOpenCall ? t.tickets.fromCall : t.tickets.new}
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-3 text-sm lg:col-span-1">
          <div>
            <p className="text-slate-500">{t.contacts.phone}</p>
            <ul className="space-y-1">
              {contact.phones.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2">
                  <CallButton
                    e164={p.e164}
                    display={formatPhone(p.e164)}
                    contactId={contact.id}
                    blocked={dnc.has(p.e164)}
                    noConsent={!consentOk}
                    labels={callButtonLabels(t)}
                  />
                  {p.label && <span className="text-xs text-slate-400">{p.label}</span>}
                  {dnc.has(p.e164) && <Badge className="bg-red-100 text-red-800">{t.contacts.dnc}</Badge>}
                </li>
              ))}
            </ul>
          </div>
          <Field label={t.contacts.email} value={contact.email} />
          <Field label={t.contacts.company} value={contact.company?.name} />
          <Field label={t.contacts.language} value={contact.locale.toUpperCase()} />
          <Field label={t.contacts.source} value={`${t.source[contact.source]}${contact.sourceRef ? ` · ${contact.sourceRef}` : ""}`} />
          <Field label={t.contacts.owner} value={contact.owner?.name} />
          <Field label={t.contacts.notes} value={contact.notes} />
          <div>
            <p className="text-slate-500">{t.contacts.consents}</p>
            {contact.consents.length === 0 && <p className="text-slate-400">{t.common.empty}</p>}
            <ul>
              {contact.consents.map((c) => (
                <li key={c.id}>
                  {t.consentType[c.type]}: <strong>{t.consentStatus[c.status]}</strong>{" "}
                  <span className="text-xs text-slate-500">
                    · {c.source} · {dt.format(c.grantedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {user.role !== "AGENT" && (
            <div className="space-y-2 border-t pt-3" data-testid="privacy">
              <p className="text-slate-500">{t.privacy.title}</p>
              <a href={`/api/contacts/${contact.id}/export`} className="block text-sm underline" data-testid="privacy-export">
                ⬇ {t.privacy.export}
              </a>
              {user.role === "ADMIN" && <EraseForm contactId={contact.id} labels={t.privacy} />}
            </div>
          )}
        </Card>

        <div className="space-y-4 lg:col-span-2">
          {contact.tasks.length > 0 && (
            <Card>
              <CardTitle>{t.contacts.tasks}</CardTitle>
              <ul className="divide-y text-sm">
                {contact.tasks.map((task) => (
                  <li key={task.id} className="flex justify-between py-2">
                    <span>{task.title}</span>
                    <span className="text-slate-500">{dt.format(task.dueAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="overflow-x-auto">
            <CardTitle>{t.contacts.history}</CardTitle>
            {contact.calls.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
            <table className="w-full text-left text-sm" data-testid="call-history">
              <tbody className="divide-y">
                {contact.calls.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-500">{dt.format(c.startedAt)}</td>
                    <td className="pr-3">{c.direction === "INBOUND" ? "↙" : "↗"}</td>
                    <td className="pr-3">{c.agent?.name}</td>
                    <td className="pr-3 font-mono">{formatDuration(c.durationSec)}</td>
                    <td className="pr-3">{c.disposition ? t.disposition[c.disposition] : t.calls.inProgress}</td>
                    <td className="text-slate-600">{c.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <CardTitle>{t.contacts.tickets}</CardTitle>
            {contact.tickets.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
            <ul className="divide-y text-sm">
              {contact.tickets.map((tk) => {
                const st = slaState(tk);
                return (
                  <li key={tk.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link href={`/tickets/${tk.id}`} className="hover:underline">
                      <span className="mr-2 font-mono text-xs text-slate-500">#{tk.number}</span>
                      {tk.subject}
                    </Link>
                    <span className="flex items-center gap-2">
                      {t.ticketStatus[tk.status]}
                      <SlaBadge state={st} label={t.slaState[st]} />
                      <PriorityBadge priority={tk.priority} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-slate-500">{label}</p>
      <p className="whitespace-pre-wrap">{value || "—"}</p>
    </div>
  );
}
