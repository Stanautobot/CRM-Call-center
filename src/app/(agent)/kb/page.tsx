import Link from "next/link";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { searchKb } from "@/modules/tickets/service";

export default async function KbPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const q = (await searchParams).q ?? "";
  const articles = await searchKb(q);
  return (
    <AppShell user={user}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t.kb.title}</h1>
        <Link href="/kb/new" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
          + {t.kb.new}
        </Link>
      </div>
      <form className="mb-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={t.kb.search} aria-label={t.kb.search} />
        <Button type="submit">{t.contacts.searchButton}</Button>
      </form>
      <p className="mb-2 text-sm text-slate-500">{fmt(t.kb.count, { count: articles.length })}</p>
      <div className="space-y-3" data-testid="kb-list">
        {articles.map((a) => (
          <Card key={a.id} className="p-4">
            <Link href={`/kb/${a.id}`} className="font-medium hover:underline">
              {a.title}
            </Link>
            <p className="mt-1 line-clamp-2 text-sm text-slate-600">{a.problem}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              <Badge className="bg-slate-100 text-slate-600">{a.locale.toUpperCase()}</Badge>
              {a.tags.map((tag) => (
                <Badge key={tag} className="bg-sky-50 text-sky-800">
                  #{tag}
                </Badge>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
