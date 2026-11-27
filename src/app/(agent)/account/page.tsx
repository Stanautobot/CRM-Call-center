import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { ChangePasswordForm } from "@/components/admin/user-forms";

export default async function AccountPage() {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.account.title}</h1>
      <Card>
        <CardTitle>{t.account.changePassword}</CardTitle>
        <ChangePasswordForm labels={t.account} />
      </Card>
    </AppShell>
  );
}
