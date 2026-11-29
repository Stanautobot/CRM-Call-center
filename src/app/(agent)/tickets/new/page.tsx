import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { contactName } from "@/modules/contacts/search";
import { TicketForm } from "./ticket-form";

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ contactId?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const sp = await searchParams;
  const contactId = sp.contactId;
  const contact = contactId ? await prisma.contact.findUnique({ where: { id: contactId } }) : null;

  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.tickets.new}</h1>
      <Card className="max-w-2xl">
        {contact && (
          <p className="mb-4 text-sm text-slate-600" data-testid="ticket-context">
            {t.tickets.contact}: <strong>{contactName(contact)}</strong>
          </p>
        )}
        <TicketForm
          defaults={{ contactId: contact?.id }}
          labels={{
            ...t.tickets,
            invalid: t.escalation.allRequired,
            priorityHelp: t.priorityHelp,
            categories: t.ticketCategory,
            channels: t.channel,
          }}
        />
      </Card>
    </AppShell>
  );
}
