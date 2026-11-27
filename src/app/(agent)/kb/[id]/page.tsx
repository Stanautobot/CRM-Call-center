import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { dateTimeFormatter } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function KbArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const { id } = await params;
  const a = await prisma.kbArticle.findUnique({ where: { id }, include: { author: true, tickets: true } });
  if (!a) notFound();
  const dt = dateTimeFormatter(locale);
  const section = (title: string, text: string | null) =>
    text ? (
      <section>
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
        <p className="whitespace-pre-wrap">{text}</p>
      </section>
    ) : null;

  return (
    <AppShell user={user}>
      <Link href="/kb" className="text-sm text-slate-500 hover:underline">
        ← {t.common.back}
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-semibold" data-testid="kb-title">
        {a.title}
      </h1>
      <p className="mb-4 text-sm text-slate-500">
        {a.author?.name ?? "—"} · {dt.format(a.updatedAt)} · {a.locale.toUpperCase()}
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-4 lg:col-span-2">
          {section(t.kb.problem, a.problem)}
          {section(t.kb.cause, a.cause)}
          {section(t.kb.solution, a.solution)}
          <div className="flex flex-wrap gap-1">
            {a.tags.map((tag) => (
              <Badge key={tag} className="bg-sky-50 text-sky-800">
                #{tag}
              </Badge>
            ))}
          </div>
        </Card>
        <Card>
          <CardTitle>{t.kb.relatedTickets}</CardTitle>
          {a.tickets.length === 0 && <p className="text-sm text-slate-400">{t.common.empty}</p>}
          <ul className="text-sm">
            {a.tickets.map((tk) => (
              <li key={tk.id}>
                <Link href={`/tickets/${tk.id}`} className="hover:underline">
                  #{tk.number} {tk.subject}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </AppShell>
  );
}
