import type { Role } from "@prisma/client";
import Link from "next/link";
import type { LeadStatus } from "@prisma/client";
import type { Dictionary } from "@/i18n/de";
import { fmt } from "@/i18n";
import { prisma } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { contactName } from "@/modules/contacts/search";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { SORTS, type LeadFilter, type LeadSort, type listLeads } from "@/modules/leads/status";
import { callButtonLabels } from "@/components/calls/labels";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LeadGrid, type LeadRow, type SortHeader } from "./lead-grid";

type Data = Awaited<ReturnType<typeof listLeads>>;

/** URL-Parameter der Lead-Tabelle ↔ Filter (Kontext bleibt beim Blättern, Sortieren, Aufklappen erhalten). */
export type LeadParams = { status?: string; q?: string; product?: string; discount?: string; sort?: string; dir?: string; page?: string; open?: string; erased?: string; stage?: string };

export function filterFromParams(sp: LeadParams): Omit<LeadFilter, "status"> {
  const discount = sp.discount === "none" ? 0 : sp.discount && /^[1-5]$/.test(sp.discount) ? Number(sp.discount) : null;
  return {
    q: sp.q,
    productId: sp.product || null,
    discount,
    sort: (SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as LeadSort) : null,
    dir: sp.dir === "desc" ? "desc" : sp.dir === "asc" ? "asc" : null,
    page: Number(sp.page) || 1,
    stage: sp.stage === "PAID" || sp.stage === "SHIPPED" || sp.stage === "DELIVERED" ? sp.stage : null,
  };
}

function href(base: string, sp: LeadParams, patch: Partial<LeadParams>) {
  const merged = { ...sp, ...patch };
  const q = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]);
  return `${base}?${q}`;
}

export async function LeadTable({
  t,
  locale,
  data,
  showOwner,
  base,
  params,
  fixedStatus,
  viewerRole,
}: {
  /** Rolle des Betrachters: Administrator bestätigt Zahlungen und löscht (DSGVO), Supervisor/Admin exportieren */
  viewerRole: Role;
  t: Dictionary;
  locale: string;
  data: Data;
  showOwner: boolean;
  base: string; // /agent oder /agent/leads
  params: LeadParams;
  fixedStatus?: LeadStatus | null; // Startseite: Status kommt aus der Kachel
}) {
  const [products, dnc, operators] = await Promise.all([
    prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true, vatRate: true } }),
    prisma.doNotCall.findMany({ where: { e164: { in: data.rows.flatMap((r) => r.phones.map((p) => p.e164)) } } }),
    viewerRole === "ADMIN" ? prisma.user.findMany({ where: { active: true, role: "AGENT" }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  const blocked = new Set(dnc.map((d) => d.e164));
  const offset = (data.page - 1) * 50;
  const rows: LeadRow[] = data.rows.map((c, i) => {
    const phone = c.phones[0]?.e164 ?? null;
    return {
      id: c.id,
      index: offset + i + 1,
      name: contactName(c),
      company: c.company?.name ?? null,
      phone,
      phoneDisplay: phone ? formatPhone(phone) : "—",
      hasEmail: !!c.email,
      hasWhatsapp: !!(c.whatsapp ?? phone),
      productId: c.productId,
      productQty: c.productQty,
      offerCount: c._count.offerItems,
      orderStage: c.orderStage === "PAID" || c.orderStage === "SHIPPED" || c.orderStage === "DELIVERED" ? c.orderStage : null,
      isRegular: c.isRegular,
      tracking: c.orders[0]?.trackingNumber ? { orderId: c.orders[0].id, number: c.orders[0].trackingNumber, carrier: c.orders[0].carrier } : null,
      openInvoices: c.invoices.map((i) => ({ id: i.id, number: i.number, gross: Number(i.grossAmount) })),
      discountPct: c.discountPct,
      comment: c.leadComment,
      commentAt: c.leadCommentAt?.toISOString() ?? null,
      commentBy: c.leadCommentBy?.name ?? null,
      customerNo: c.customerNo,
      status: c.leadStatus,
      lastActionAt: c.lastActionAt?.toISOString() ?? null,
      callbackDue: c.tasks[0]?.dueAt.toISOString() ?? null,
      blocked: c.phones.some((p) => blocked.has(p.e164)),
      noConsent: !marketingCallAllowed(c),
      owner: c.owner?.name ?? null,
      ownerId: c.ownerId ?? null,
    };
  });

  const L = t.lead;
  const sortable = (key: LeadSort, label: string): SortHeader => {
    const active = params.sort === key;
    const dir = active && params.dir !== "desc" ? "asc" : "desc";
    return { key, label, active, dir: active ? (params.dir === "desc" ? "desc" : "asc") : "asc", href: href(base, params, { sort: key, dir: active && dir === "asc" ? "desc" : "asc", page: "" }) };
  };
  const headers: SortHeader[] = [
    sortable("name", L.name),
    sortable("product", L.product),
    sortable("discount", L.discount),
    { key: "comment", label: L.comment },
    sortable("status", L.status),
    sortable("lastAction", L.lastAction),
    { key: "actions", label: L.actions },
  ];

  const select = "h-9 rounded-md border border-stone-300 bg-white px-2 text-sm";
  return (
    <div>
      <form className="mb-3 flex flex-wrap items-end gap-2" role="search" action={base}>
        {fixedStatus && <input type="hidden" name="status" value={fixedStatus} />}
        {!fixedStatus && params.status && <input type="hidden" name="status" value={params.status} />}
        {params.sort && <input type="hidden" name="sort" value={params.sort} />}
        {params.dir && <input type="hidden" name="dir" value={params.dir} />}
        <Input name="q" defaultValue={params.q} placeholder={L.search} aria-label={L.search} className="w-64" />
        <select name="product" defaultValue={params.product ?? ""} aria-label={L.product} className={select}>
          <option value="">{L.allProducts}</option>
          <option value="none">{L.withoutProduct}</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select name="discount" defaultValue={params.discount ?? ""} aria-label={L.discount} className={select}>
          <option value="">{L.allDiscounts}</option>
          <option value="none">{L.withoutDiscount}</option>
          {[1, 2, 3, 4, 5].map((d) => (
            <option key={d} value={d}>
              {d}%
            </option>
          ))}
        </select>
        <Button type="submit">{L.filter}</Button>
        {(params.q || params.product || params.discount || params.sort) && (
          <Link href={href(base, {}, { status: fixedStatus ?? params.status })} className="self-center text-sm underline">
            {L.reset}
          </Link>
        )}
        <span className="ml-auto self-center text-sm text-stone-500" data-testid="lead-total">
          {fmt(L.total, { count: data.total })}
        </span>
      </form>

      <LeadGrid
        canConfirmPayment={viewerRole === "ADMIN"}
        operators={operators}
        privacy={{ canExport: viewerRole !== "AGENT", canErase: viewerRole === "ADMIN" }}
        initialOpen={params.open && data.rows.some((r) => r.id === params.open) ? params.open : null}
        rows={rows}
        products={products.map((p) => ({ id: p.id, name: p.name, price: p.price ? Number(p.price) : null, vatRate: Number(p.vatRate) }))}
        headers={headers}
        showOwner={showOwner}
        locale={locale}
        labels={{
          lead: L,
          home: t.home,
          leadStatus: t.leadStatus,
          dialog: { ...t.dialog, orderStatus: t.orderStatus },
          invoice: t.invoice,
          call: callButtonLabels(t),
          payment: t.payments,
          card: { stage: t.lead.stage, payments: t.payments, privacy: t.privacy, card: t.card, historyKind: t.historyKind, delivery: t.delivery, orderStatus: t.orderStatus, payment: t.payment, leadStatus: t.leadStatus, disposition: t.disposition },
        }}
      />

      <nav className="mt-3 flex items-center gap-3 text-sm" aria-label="Pagination">
        {data.page > 1 ? (
          <Link href={href(base, params, { page: String(data.page - 1), status: fixedStatus ?? params.status })} className="underline" data-testid="prev-page">
            {t.home.prev}
          </Link>
        ) : (
          <span className="text-stone-300">{t.home.prev}</span>
        )}
        <span className="text-stone-500" data-testid="page-info">
          {fmt(t.home.pageOf, { page: data.page, pages: data.pages })} · {fmt(L.total, { count: data.total })}
        </span>
        {data.page < data.pages ? (
          <Link href={href(base, params, { page: String(data.page + 1), status: fixedStatus ?? params.status })} className="underline" data-testid="next-page">
            {t.home.next}
          </Link>
        ) : (
          <span className="text-stone-300">{t.home.next}</span>
        )}
      </nav>
    </div>
  );
}

export function isLeadStatus(v: unknown, all: readonly LeadStatus[]): v is LeadStatus {
  return typeof v === "string" && (all as readonly string[]).includes(v);
}
