import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { KbForm } from "./kb-form";

/** Neuer Artikel; mit ?ticketId= vorausgefüllt aus Betreff, Beschreibung und letztem Kommentar des Tickets. */
export default async function NewKbPage({ searchParams }: { searchParams: Promise<{ ticketId?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const { ticketId } = await searchParams;
  const ticket = ticketId
    ? await prisma.ticket.findUnique({
        where: { id: ticketId },
        include: { events: { where: { type: "comment" }, orderBy: { createdAt: "desc" }, take: 1 } },
      })
    : null;
  const lastComment = (ticket?.events[0]?.data as { text?: string } | null)?.text;

  return (
    <AppShell user={user}>
      <h1 className="mb-4 text-2xl font-semibold">{t.kb.new}</h1>
      {ticket && (
        <p className="mb-3 text-sm text-slate-500">
          #{ticket.number} · {ticket.subject}
        </p>
      )}
      <Card className="max-w-3xl">
        <KbForm
          labels={{ ...t.kb, invalid: t.escalation.allRequired }}
          defaults={{
            ticketId: ticket?.id,
            title: ticket?.subject,
            problem: ticket ? [ticket.subject, ticket.description].filter(Boolean).join("\n\n") : undefined,
            solution: lastComment,
            tags: ticket?.category ? ticket.category.toLowerCase() : undefined,
            locale,
          }}
        />
      </Card>
    </AppShell>
  );
}
