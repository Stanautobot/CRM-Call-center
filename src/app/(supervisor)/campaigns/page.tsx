import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const statusColor = { DRAFT: "bg-stone-100 text-stone-600", ACTIVE: "bg-green-100 text-green-800", PAUSED: "bg-amber-100 text-amber-800", FINISHED: "bg-stone-200 text-stone-600" };

export default async function CampaignsPage() {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const [campaigns, counts] = await Promise.all([
    prisma.campaign.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    prisma.campaignEntry.groupBy({ by: ["campaignId", "status"], _count: true }),
  ]);
  const stat = (id: string, s: string) => counts.find((c) => c.campaignId === id && c.status === s)?._count ?? 0;
  const total = (id: string) => counts.filter((c) => c.campaignId === id).reduce((a, c) => a + c._count, 0);

  return (
    <AppShell user={user}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t.campaigns.title}</h1>
        <div className="flex gap-2">
          <Link href="/import" className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm hover:bg-stone-50">
            ⬆ {t.campaigns.import}
          </Link>
          <Link href="/campaigns/new" className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800">
            + {t.campaigns.new}
          </Link>
        </div>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-50 text-stone-500">
            <tr>
              <th className="px-3 py-2">{t.campaigns.name}</th>
              <th className="px-3 py-2">{t.campaigns.status}</th>
              <th className="px-3 py-2">{t.campaigns.total}</th>
              {(["PENDING", "CALLBACK", "DONE", "FAILED", "EXCLUDED"] as const).map((s) => (
                <th key={s} className="px-3 py-2">
                  {t.entryStatus[s]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="campaigns-table">
            {campaigns.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2">
                  <Link href={`/campaigns/${c.id}`} className="font-medium hover:underline">
                    {c.name}
                  </Link>
                </td>
                <td className="px-3 py-2">
                  <Badge className={statusColor[c.status]}>{t.campaignStatus[c.status]}</Badge>
                </td>
                <td className="px-3 py-2">{total(c.id)}</td>
                {(["PENDING", "CALLBACK", "DONE", "FAILED", "EXCLUDED"] as const).map((s) => (
                  <td key={s} className="px-3 py-2">
                    {stat(c.id, s)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
