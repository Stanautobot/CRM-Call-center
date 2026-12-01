import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AgentHeader } from "@/components/leads/agent-header";
import { InboundLeadForm, LeadImport, PoolTable } from "@/components/leads/pool-controls";
import { agentContext } from "@/modules/leads/agent-context";
import { isPool, listPool } from "@/modules/leads/pool";
import { contactName } from "@/modules/contacts/search";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/cn";

/** Server-Aktionen dieser Seite (Excel-Import) dürfen länger laufen (Vercel). */
export const maxDuration = 60;

type SP = { f?: string; q?: string; page?: string };

/**
 * Administrator: neue Leads je Herkunft — „New Leads for Operator“ (Excel-Import + manuell), „New Leads Email“, „Leads from WS“ (Webseite).
 * Nicht zugewiesene zuerst sichtbar; auswählen → einem Operator zuweisen oder reihum verteilen.
 */
export default async function PoolPage({ params, searchParams }: { params: Promise<{ pool: string }>; searchParams: Promise<SP> }) {
  const user = await requireRole("ADMIN");
  const { pool } = await params;
  if (!isPool(pool)) notFound();
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const unassigned = sp.f !== "all";
  const [data, operators] = await Promise.all([
    listPool(pool, { unassigned, q: sp.q, page: Number(sp.page) || 1 }),
    prisma.user.findMany({ where: { active: true, role: "AGENT" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const P = t.pool;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? "crm"}`;
  const webhookReady = (process.env.LEAD_WEBHOOK_SECRET ?? "").length >= 16;
  const rows = data.rows.map((c) => ({
    id: c.id,
    customerNo: c.customerNo,
    name: contactName(c),
    phone: c.phones[0] ? formatPhone(c.phones[0].e164) : null,
    email: c.email,
    source: t.source[c.source],
    sourceRef: c.sourceRef,
    createdAt: c.createdAt.toISOString(),
    owner: c.owner?.name ?? null,
    notes: c.notes,
  }));
  const active = pool === "operator" ? "pool-operator" : pool === "email" ? "pool-email" : "pool-website";
  const href = (f: string) => `/agent/pool/${pool}?f=${f}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`;

  return (
    <AppShell user={user}>
      <AgentHeader t={t} role={user.role} name={ctx.me.name} status={ctx.me.status} active={active} />
      <p className="mb-3 text-sm text-stone-600">{P.intro[pool]}</p>

      {pool === "operator" && <LeadImport operators={operators} labels={P} fieldNames={t.import.fields} />}
      {pool !== "operator" && <InboundLeadForm source={pool === "email" ? "EMAIL" : "WEBSITE"} labels={P} />}
      {pool === "email" && <p className="mb-4 rounded-md bg-stone-100 px-3 py-2 text-xs text-stone-600">ℹ️ {P.emailHint}</p>}
      {pool === "website" && (
        <div className="mb-4 rounded-md border border-stone-200 bg-white p-3 text-xs text-stone-600" data-testid="webhook-info">
          <p className="mb-1 font-medium text-stone-700">🔗 {P.webhookTitle}</p>
          <p>
            <code className="rounded bg-stone-100 px-1">POST {origin}/api/leads/website</code> · <code className="rounded bg-stone-100 px-1">Authorization: Bearer LEAD_WEBHOOK_SECRET</code>
          </p>
          <p className="mt-1">{P.webhookFields}</p>
          <p className={cn("mt-1 font-medium", webhookReady ? "text-green-700" : "text-amber-700")}>{webhookReady ? `✓ ${P.webhookReady}` : `⚠ ${P.webhookMissing}`}</p>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(
          [
            ["unassigned", P.unassignedTab, data.counts.unassigned],
            ["all", P.allTab, data.counts.all],
          ] as const
        ).map(([k, label, n]) => (
          <Link
            key={k}
            href={href(k)}
            aria-current={(k === "all") !== unassigned ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1 text-sm", (k === "all") !== unassigned ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white hover:bg-stone-50")}
            data-testid={`pool-filter-${k}`}
          >
            {label} <span className="tabular-nums opacity-70">{n}</span>
          </Link>
        ))}
        <form className="ml-auto flex shrink-0 items-center gap-2">
          <input type="hidden" name="f" value={unassigned ? "unassigned" : "all"} />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder={P.search} aria-label={P.search} className="w-64" />
          <Button type="submit" variant="outline" data-testid="pool-search">
            🔍 {P.searchButton}
          </Button>
        </form>
      </div>

      <PoolTable rows={rows} operators={operators} labels={P} locale={locale} />
      {data.pages > 1 && (
        <p className="mt-2 text-sm text-stone-500">
          {fmt(t.home.pageOf, { page: data.page, pages: data.pages })} ·{" "}
          {data.page < data.pages && (
            <Link href={`${href(unassigned ? "unassigned" : "all")}&page=${data.page + 1}`} className="underline">
              {t.home.next}
            </Link>
          )}
        </p>
      )}
    </AppShell>
  );
}
