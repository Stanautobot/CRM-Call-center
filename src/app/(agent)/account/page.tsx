import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { ChangePasswordForm } from "@/components/admin/user-forms";
import { DialSettings } from "@/components/admin/dial-settings";

export default async function AccountPage() {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const me = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { dialScheme: true, dialFormat: true, sipDomain: true, copyOnDial: true },
  });
  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.account.title}</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>{t.account.dial.title}</CardTitle>
          <DialSettings
            current={{ scheme: me.dialScheme, format: me.dialFormat, sipDomain: me.sipDomain ?? "" }}
            copyOnDial={me.copyOnDial}
            labels={t.account.dial}
          />
        </Card>
        <Card>
          <CardTitle>{t.account.changePassword}</CardTitle>
          <ChangePasswordForm labels={t.account} />
        </Card>
      </div>
    </AppShell>
  );
}
