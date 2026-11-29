import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { dateTimeFormatter, formatDuration } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CallButton } from "@/components/calls/call-button";
import { callButtonLabels, leadStatusLabels } from "@/components/calls/labels";
import { CallTimer } from "@/components/calls/call-timer";
import { LeadStatusSelect } from "@/components/leads/lead-status-select";
import { MANUAL_STATUSES } from "@/modules/leads/status";
import { contactName } from "@/modules/contacts/search";
import { fillScript } from "@/modules/campaigns/script";
import { LOCK_TTL_MS } from "@/modules/campaigns/eligibility";
import { nextContactAction, skipContactAction } from "@/modules/campaigns/actions";

type SP = { campaign?: string; error?: string };

export default async function DialerPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const campaigns = await prisma.campaign.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" } });
  const campaignId = sp.campaign ?? (campaigns.length === 1 ? campaigns[0].id : undefined);
  const campaign = campaignId ? await prisma.campaign.findUnique({ where: { id: campaignId }, include: { script: true } }) : null;

  // Vom Agenten reservierter Eintrag (wird nach Anrufabschluss automatisch freigegeben)
  const entry = campaign
    ? await prisma.campaignEntry.findFirst({
        where: {
          campaignId: campaign.id,
          lockedById: user.id,
          lockedAt: { gte: new Date(Date.now() - LOCK_TTL_MS) },
          status: { in: ["PENDING", "CALLBACK"] },
        },
        include: {
          contact: {
            include: {
              phones: { orderBy: { isPrimary: "desc" } },
              company: true,
              calls: { orderBy: { startedAt: "desc" }, take: 3, include: { agent: true } },
            },
          },
        },
      })
    : null;
  const activeCall = await prisma.call.findFirst({ where: { agentId: user.id, state: "IN_PROGRESS" } });
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  const dt = dateTimeFormatter(locale);
  const script = campaign?.script
    ? fillScript(campaign.script.content, { agent: me.name, contact: entry ? contactName(entry.contact) : "…" })
    : null;
  const error = sp.error as keyof typeof t.dialer.errors | undefined;

  return (
    <AppShell user={user}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{t.dialer.title}</h1>
        <form className="flex items-center gap-2">
          <label htmlFor="campaign" className="sr-only">
            {t.dialer.choose}
          </label>
          <select id="campaign" name="campaign" defaultValue={campaignId ?? ""} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
            <option value="" disabled>
              {t.dialer.choose}
            </option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline">
            OK
          </Button>
        </form>
      </div>

      {campaigns.length === 0 && <p className="text-slate-500">{t.dialer.noActive}</p>}

      {campaign && (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            {error && t.dialer.errors[error] && (
              <p role="alert" data-testid="dialer-error" className="rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">
                {t.dialer.errors[error]}
              </p>
            )}
            {!entry && (
              <Card className="flex flex-col items-start gap-3">
                <p className="text-sm text-slate-600">{campaign.goal}</p>
                <form action={nextContactAction}>
                  <input type="hidden" name="campaignId" value={campaign.id} />
                  <Button type="submit" className="h-11 px-6 text-base" data-testid="next-contact">
                    ▶ {t.dialer.next}
                  </Button>
                </form>
              </Card>
            )}
            {entry && (
              <Card data-testid="dialer-contact">
                <CardTitle>{t.dialer.current}</CardTitle>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Link href={`/contacts/${entry.contact.id}`} className="text-xl font-semibold hover:underline" data-testid="dialer-contact-name">
                    {contactName(entry.contact)}
                  </Link>
                  {entry.contact.company && <span className="text-slate-500">· {entry.contact.company.name}</span>}
                  <Badge className="bg-slate-100 text-slate-700">{fmt(t.dialer.attempts, { n: entry.attempts + 1, max: campaign.maxAttempts })}</Badge>
                  {entry.status === "CALLBACK" && <Badge className="bg-amber-100 text-amber-800">{t.dialer.callbackDue}</Badge>}
                  <Badge className="bg-slate-100 text-slate-700">{entry.contact.locale.toUpperCase()}</Badge>
                </div>
                <div className="mb-3 flex flex-wrap items-start gap-3" data-testid="dialer-result">
                  <LeadStatusSelect
                    contactId={entry.contact.id}
                    status={entry.contact.leadStatus}
                    options={MANUAL_STATUSES}
                    labels={leadStatusLabels(t)}
                    inCall={activeCall?.contactId === entry.contact.id}
                  />
                  {activeCall?.contactId === entry.contact.id && <CallTimer startedAt={activeCall.startedAt.toISOString()} title={t.home.inCall} />}
                </div>
                <div className="mb-3 flex flex-wrap items-center gap-4">
                  {entry.contact.phones.map((p) => (
                    <CallButton
                      key={p.id}
                      e164={p.e164}
                      display={formatPhone(p.e164)}
                      contactId={entry.contact.id}
                      campaignId={campaign.id}
                      labels={callButtonLabels(t)}
                    />
                  ))}
                  {!activeCall && (
                    <form action={skipContactAction}>
                      <input type="hidden" name="campaignId" value={campaign.id} />
                      <input type="hidden" name="entryId" value={entry.id} />
                      <Button type="submit" variant="ghost" className="text-slate-500">
                        {t.dialer.skip} →
                      </Button>
                    </form>
                  )}
                </div>
                {entry.contact.notes && <p className="mb-3 whitespace-pre-wrap text-sm text-slate-600">{entry.contact.notes}</p>}
                {entry.contact.calls.length > 0 && (
                  <>
                    <p className="text-xs font-semibold uppercase text-slate-500">{t.dialer.lastCalls}</p>
                    <ul className="text-sm text-slate-600">
                      {entry.contact.calls.map((c) => (
                        <li key={c.id}>
                          {dt.format(c.startedAt)} · {c.agent?.name} · {formatDuration(c.durationSec)} ·{" "}
                          {c.disposition ? t.disposition[c.disposition] : t.calls.inProgress}
                          {c.note ? ` — ${c.note}` : ""}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>
            )}
          </div>

          <Card className="lg:col-span-2" data-testid="script">
            <CardTitle>
              {t.dialer.script}
              {campaign.script ? `: ${campaign.script.name}` : ""}
            </CardTitle>
            {!script && <p className="text-sm text-slate-400">{t.common.empty}</p>}
            {script && (
              <>
                <ol className="mb-4 list-decimal space-y-2 pl-5 text-sm">
                  {script.steps.map((s, i) => (
                    <li key={s.id ?? i}>{s.text}</li>
                  ))}
                </ol>
                {script.objections.length > 0 && (
                  <>
                    <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{t.dialer.objections}</p>
                    <dl className="space-y-2 text-sm">
                      {script.objections.map((o, i) => (
                        <details key={i} className="rounded border border-slate-200 p-2">
                          <summary className="cursor-pointer font-medium">„{o.q}“</summary>
                          <p className="mt-1 text-slate-700">{o.a}</p>
                        </details>
                      ))}
                    </dl>
                  </>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
