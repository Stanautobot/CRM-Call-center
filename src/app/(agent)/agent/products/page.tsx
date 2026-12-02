import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { AgentHeader } from "@/components/leads/agent-header";
import { ActiveToggle, ProductForm, ProductImport, SupplierForm, SyncButton } from "@/components/leads/catalog-controls";
import { agentContext } from "@/modules/leads/agent-context";

/** Administrator, Reiter „Produkte“: Lieferanten, Produkte von Hand / per Excel / per API des Lieferanten. */
export default async function ProductsTab() {
  const user = await requireRole("ADMIN");
  const { t, locale } = await getDictionary();
  const ctx = await agentContext(user);
  const [suppliers, products] = await Promise.all([
    prisma.supplier.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { products: true } } } }),
    prisma.product.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { supplier: { select: { name: true } } } }),
  ]);
  const C = t.catalog;
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const sups = suppliers.map((s) => ({ id: s.id, name: s.name }));
  const card = "mb-4 rounded-lg border border-stone-200 bg-white p-3";
  const h2 = "mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500";

  return (
    <AppShell user={user}>
      <AgentHeader t={t} role={user.role} name={ctx.me.name} status={ctx.me.status} active="products" />

      <section className={card} data-testid="suppliers">
        <h2 className={h2}>🏭 {C.suppliers}</h2>
        {suppliers.length === 0 && <p className="mb-2 text-sm text-stone-400">{C.noSuppliers}</p>}
        <ul className="mb-3 divide-y text-sm">
          {suppliers.map((s) => (
            <li key={s.id} className="py-2" data-supplier={s.name}>
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                  <strong>{s.name}</strong>
                  <span className="text-xs text-stone-500">{C.productCount.replace("{n}", String(s._count.products))}</span>
                  {s.apiUrl ? (
                    <span className="text-xs text-orange-700">API ✓{s.lastSyncAt ? ` · ${dt.format(s.lastSyncAt)}: ${s.lastSyncResult ?? ""}` : ""}</span>
                  ) : (
                    <span className="text-xs text-stone-400">{C.noApi}</span>
                  )}
                  {s.apiUrl && <SyncButton supplierId={s.id} labels={C} />}
                </summary>
                <div className="mt-2">
                  <SupplierForm labels={C} supplier={s} />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm font-medium">+ {C.addSupplier}</summary>
          <div className="mt-2">
            <SupplierForm labels={C} />
            <p className="mt-2 text-xs text-stone-500">{C.apiHint}</p>
          </div>
        </details>
      </section>

      <section className={card}>
        <h2 className={h2}>➕ {C.addProduct}</h2>
        <ProductForm labels={C} suppliers={sups} />
      </section>

      <section className={card}>
        <h2 className={h2}>📥 {C.excelTitle}</h2>
        <ProductImport labels={C} suppliers={sups} />
      </section>

      <section className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm" data-testid="catalog-table">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2">{C.productName}</th>
              <th className="px-2">{C.sku}</th>
              <th className="px-2 text-right">{C.price}</th>
              <th className="px-2 text-right">{C.costPrice}</th>
              <th className="px-2">{C.vat}</th>
              <th className="px-2">{C.supplier}</th>
              <th className="px-2">{C.origin}</th>
              <th className="px-2">{C.status}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {products.map((p) => (
              <tr key={p.id} data-product={p.name} className={p.active ? "" : "text-stone-400"}>
                <td className="px-3 py-1.5">
                  <div className="flex items-start gap-2">
                    {/* Bild vom Lieferanten (externe Adresse) */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded object-cover" />}
                    <div className="min-w-0">
                      {p.productUrl ? (
                        <a href={p.productUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                          {p.name}
                        </a>
                      ) : (
                        p.name
                      )}
                      {p.description && (
                        <details className="text-xs text-stone-500" data-testid="product-description">
                          <summary className="cursor-pointer">{C.description}</summary>
                          <p className="mt-1 max-w-xl whitespace-pre-wrap text-stone-700">{p.description}</p>
                        </details>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-2 font-mono text-xs">
                  {p.sku ?? "—"}
                  {p.externalId && <span className="block text-stone-400">{p.externalId}</span>}
                </td>
                <td className="px-2 text-right tabular-nums">{p.price ? eur.format(Number(p.price)) : "—"}</td>
                <td className="px-2 text-right tabular-nums text-stone-500">{p.costPrice ? eur.format(Number(p.costPrice)) : "—"}</td>
                <td className="px-2">{Number(p.vatRate)} %</td>
                <td className="px-2">{p.supplier?.name ?? "—"}</td>
                <td className="px-2 text-xs">{C.origins[p.origin as keyof typeof C.origins] ?? p.origin}</td>
                <td className="px-2">
                  <ActiveToggle id={p.id} active={p.active} labels={C} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}
