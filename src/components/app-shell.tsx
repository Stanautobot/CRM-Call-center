import Link from "next/link";
import type { Role } from "@prisma/client";
import { getDictionary } from "@/i18n";
import { canAccess } from "@/lib/rbac";
import { formatPhone } from "@/lib/phone";
import { logout } from "@/app/actions";
import { DISPOSITIONS, getActiveCall } from "@/modules/calls/service";
import { contactName } from "@/modules/contacts/search";
import { ActiveCallPanel } from "./calls/active-call-panel";
import { activeCallLabels } from "./calls/labels";
import { LanguageSwitcher } from "./language-switcher";
import { Button } from "./ui/button";

export async function AppShell({
  user,
  forbidden,
  children,
}: {
  user: { id: string; name?: string | null; role: Role };
  forbidden?: boolean;
  children: React.ReactNode;
}) {
  const { locale, t } = await getDictionary();
  const activeCall = await getActiveCall(user.id);
  const links = [
    { href: "/agent", label: t.nav.workspace },
    { href: "/dialer", label: t.nav.dialer },
    { href: "/contacts", label: t.nav.contacts },
    { href: "/calls", label: t.nav.calls },
    { href: "/tickets", label: t.nav.tickets },
    { href: "/kb", label: t.nav.kb },
    { href: "/deals", label: t.nav.deals },
    { href: "/campaigns", label: t.nav.campaigns },
    { href: "/supervisor", label: t.nav.supervisor },
    { href: "/admin", label: t.nav.admin },
  ].filter((l) => canAccess(user.role, l.href));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span className="font-semibold">{t.app.name}</span>
          <nav className="flex flex-wrap">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="rounded px-2 py-1.5 text-sm hover:bg-slate-100">
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher current={locale} label={t.common.language} />
            <Link href="/account" className="text-sm text-slate-600 hover:underline" data-testid="current-user" title={`${t.account.title}: ${user.name} · ${t.roles[user.role]}`}>
              {user.name} <span className="hidden xl:inline">· {t.roles[user.role]}</span>
            </Link>
            <form action={logout}>
              <Button variant="outline" type="submit">
                {t.nav.logout}
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl px-4 py-6">
        {forbidden && (
          <p role="alert" data-testid="forbidden" className="mb-4 rounded-md bg-red-50 px-4 py-2 text-sm text-red-700">
            {t.common.forbidden}
          </p>
        )}
        {activeCall && (
          <ActiveCallPanel
            key={activeCall.id}
            call={{
              id: activeCall.id,
              direction: activeCall.direction,
              display: formatPhone(activeCall.e164),
              startedAt: activeCall.startedAt.toISOString(),
              contactId: activeCall.contactId,
              contactName: activeCall.contact ? contactName(activeCall.contact) : null,
            }}
            dispositions={DISPOSITIONS[activeCall.direction]}
            labels={activeCallLabels(t)}
          />
        )}
        {children}
      </main>
    </div>
  );
}
