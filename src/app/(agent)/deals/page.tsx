import Link from "next/link";
import { DealStage } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { moveDealAction } from "@/modules/campaigns/actions";
import { contactName } from "@/modules/contacts/search";

const STAGES = Object.values(DealStage);
const tone: Record<DealStage, string> = {
  NEW: "border-t-slate-400",
  CONTACTED: "border-t-sky-400",
  QUALIFIED: "border-t-indigo-400",
  OFFER: "border-t-amber-400",
  WON: "border-t-green-500",
  LOST: "border-t-red-400",
};

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const mine = (await searchParams).mine === "1";
  const deals = await prisma.deal.findMany({
    where: mine ? { ownerId: user.id } : {},
    orderBy: { updatedAt: "desc" },
    include: { contact: true, owner: true },
  });
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

  return (
    <AppShell user={user}>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold">{t.deals.title}</h1>
        <Link href={mine ? "/deals" : "/deals?mine=1"} className="text-sm underline">
          {mine ? t.tickets.all : t.tickets.onlyMine}
        </Link>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2" data-testid="kanban">
        {STAGES.map((stage) => {
          const col = deals.filter((d) => d.stage === stage);
          const sum = col.reduce((s, d) => s + Number(d.amount ?? 0), 0);
          return (
            <section key={stage} className={`w-60 shrink-0 rounded-lg border border-t-4 border-slate-200 bg-slate-100/60 p-2 ${tone[stage]}`} data-stage={stage}>
              <header className="mb-2 flex items-baseline justify-between px-1">
                <h2 className="text-sm font-semibold">
                  {t.dealStage[stage]} <span className="text-slate-400">({col.length})</span>
                </h2>
                <span className="text-xs text-slate-500">{eur.format(sum)}</span>
              </header>
              <ul className="space-y-2">
                {col.map((d) => (
                  <li key={d.id} className="rounded-md border border-slate-200 bg-white p-2 text-sm shadow-sm" data-testid="deal-card">
                    <p className="font-medium">{d.title}</p>
                    <Link href={`/contacts/${d.contactId}`} className="text-xs text-slate-500 hover:underline">
                      {contactName(d.contact)}
                    </Link>
                    <p className="mt-1 text-xs text-slate-600">
                      {d.amount ? eur.format(Number(d.amount)) : "—"} · {d.probability ?? 0}% · {d.owner?.name ?? "—"}
                    </p>
                    <form action={moveDealAction} className="mt-2 flex gap-1">
                      <input type="hidden" name="dealId" value={d.id} />
                      <select
                        name="stage"
                        defaultValue={stage}
                        aria-label={`${t.deals.moveTo}: ${d.title}`}
                        className="h-7 flex-1 rounded border border-slate-300 bg-white text-xs"
                      >
                        {STAGES.map((s) => (
                          <option key={s} value={s}>
                            {t.dealStage[s]}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className="rounded border border-slate-300 px-2 text-xs hover:bg-slate-50" aria-label={t.deals.moveTo}>
                        →
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </AppShell>
  );
}
