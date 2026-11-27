import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { CampaignForm } from "@/components/campaigns/campaign-form";

export default async function NewCampaignPage() {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const scripts = await prisma.script.findMany({ orderBy: { name: "asc" } });
  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.campaigns.new}</h1>
      <Card className="max-w-3xl">
        <CampaignForm t={t} scripts={scripts} />
      </Card>
    </AppShell>
  );
}
