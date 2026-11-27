import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { contactName } from "@/modules/contacts/search";
import { TicketForm } from "./ticket-form";

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ callId?: string; contactId?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const sp = await searchParams;
  const call = sp.callId ? await prisma.call.findUnique({ where: { id: sp.callId } }) : null;
  const contactId = sp.contactId ?? call?.contactId ?? undefined;
  const contact = contactId ? await prisma.contact.findUnique({ where: { id: contactId } }) : null;

  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.tickets.new}</h1>
      <Card className="max-w-2xl">
        {(contact || call) && (
          <p className="mb-4 text-sm text-slate-600" data-testid="ticket-context">
            {contact && (
              <>
                {t.tickets.contact}: <strong>{contactName(contact)}</strong>
              </>
            )}
            {call && (
              <>
                {" "}
                · {t.tickets.linkedCall}: <span className="font-mono">{formatPhone(call.e164)}</span>
              </>
            )}
          </p>
        )}
        <TicketForm
          defaults={{ contactId: contact?.id, callId: call?.id }}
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
