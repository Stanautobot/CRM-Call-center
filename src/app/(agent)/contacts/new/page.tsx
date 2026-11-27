import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { ContactForm } from "./contact-form";

export default async function NewContactPage({ searchParams }: { searchParams: Promise<{ phone?: string; source?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const sp = await searchParams;
  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.contacts.new}</h1>
      <Card className="max-w-2xl">
        <ContactForm
          defaults={{ phone: sp.phone, source: sp.source }}
          labels={{
            ...t.contacts,
            openExisting: t.call.openContact,
            errors: t.errors,
            sources: t.source,
          }}
        />
      </Card>
    </AppShell>
  );
}
