import Link from "next/link";
import { notFound } from "next/navigation";
import { CampaignEntryStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { dateTimeFormatter } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { CampaignForm } from "@/components/campaigns/campaign-form";
import { campaignStats } from "@/modules/campaigns/queue";
import { contactName } from "@/modules/contacts/search";

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string }> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const { id } = await params;
  const sp = await searchParams;
  const campaign = await prisma.campaign.findUnique({ where: { id } });
  if (!campaign) notFound();
  const status = sp.status && sp.status in CampaignEntryStatus ? (sp.status as CampaignEntryStatus) : undefined;
  const [stats, entries, scripts] = await Promise.all([
    campaignStats(id),
    prisma.campaignEntry.findMany({
      where: { campaignId: id, ...(status ? { status } : {}) },
      orderBy: [{ status: "asc" }, { nextAttemptAt: "asc" }],
      take: 300,
      include: { contact: { include: { phones: { where: { isPrimary: true } } } }, lockedBy: true },
    }),
    prisma.script.findMany({ orderBy: { name: "asc" } }),
  ]);
  const dt = dateTimeFormatter(locale);

  return (
    <AppShell user={user}>
      <Link href="/campaigns" className="text-sm text-stone-500 hover:underline">
        ← {t.common.back}
      </Link>
      <h1 className="mb-4 mt-2 text-2xl font-semibold">{campaign.name}</h1>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" data-testid="campaign-stats">
        <Link href={`/campaigns/${id}`} className="rounded-lg border border-stone-200 bg-white p-3 hover:bg-stone-50">
          <p className="text-xs uppercase text-stone-500">{t.campaigns.total}</p>
          <p className="text-2xl font-semibold">{stats.total}</p>
        </Link>
        {Object.values(CampaignEntryStatus).map((s) => (
          <Link
            key={s}
            href={`/campaigns/${id}?status=${s}`}
            className={`rounded-lg border bg-white p-3 hover:bg-stone-50 ${status === s ? "border-stone-900" : "border-stone-200"}`}
          >
            <p className="text-xs uppercase text-stone-500">{t.entryStatus[s]}</p>
            <p className="text-2xl font-semibold" data-testid={`stat-${s}`}>
              {stats.byStatus[s] ?? 0}
            </p>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="overflow-x-auto p-0 lg:col-span-3">
          <div className="flex items-center justify-between px-4 pt-4">
            <CardTitle>{t.campaigns.entries}</CardTitle>
            <span className="text-sm text-stone-500">{fmt(t.campaigns.count, { count: entries.length })}</span>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-50 text-stone-500">
              <tr>
                <th className="px-3 py-2">{t.contacts.name}</th>
                <th className="px-3 py-2">{t.campaigns.status}</th>
                <th className="px-3 py-2">{t.campaigns.attempts}</th>
                <th className="px-3 py-2">{t.campaigns.nextAttempt}</th>
                <th className="px-3 py-2">{t.campaigns.lastResult}</th>
              </tr>
            </thead>
            <tbody className="divide-y" data-testid="entries-table">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="px-3 py-2">
                    <Link href={`/agent/leads?q=${e.contact.customerNo}&open=${e.contactId}`} className="hover:underline">
                      {contactName(e.contact)}
                    </Link>
                    <span className="block font-mono text-xs text-stone-500">{e.contact.phones[0] ? formatPhone(e.contact.phones[0].e164) : "—"}</span>
                  </td>
                  <td className="px-3 py-2">
                    {t.entryStatus[e.status]}
                    {e.excludedReason && (
                      <span className="block text-xs text-red-700">
                        {t.excludedReason[e.excludedReason as keyof typeof t.excludedReason] ?? e.excludedReason}
                      </span>
                    )}
                    {e.lockedBy && <span className="block text-xs text-orange-700">🔒 {e.lockedBy.name}</span>}
                  </td>
                  <td className="px-3 py-2">
                    {e.attempts}/{campaign.maxAttempts}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{e.nextAttemptAt ? dt.format(e.nextAttemptAt) : "—"}</td>
                  <td className="px-3 py-2">{e.lastDisposition ? t.disposition[e.lastDisposition] : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="lg:col-span-2">
          <CardTitle>{t.campaigns.save}</CardTitle>
          <CampaignForm t={t} campaign={campaign} scripts={scripts} />
          <Link href={`/import?campaign=${id}`} className="mt-4 inline-block text-sm underline">
            ⬆ {t.campaigns.import}
          </Link>
        </Card>
      </div>
    </AppShell>
  );
}
