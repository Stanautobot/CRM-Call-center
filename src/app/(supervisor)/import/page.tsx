import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { ImportWizard } from "./import-wizard";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const campaigns = await prisma.campaign.findMany({ where: { status: { not: "FINISHED" } }, orderBy: { name: "asc" } });
  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.import.title}</h1>
      <Card>
        <ImportWizard
          labels={{ ...t.import, sources: t.source, fmtRows: t.import.rows }}
          campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))}
          defaultCampaign={(await searchParams).campaign}
        />
      </Card>
    </AppShell>
  );
}
