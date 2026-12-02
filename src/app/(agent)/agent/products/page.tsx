import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { AgentHeader } from "@/components/leads/agent-header";
import { CatalogTable, ProductForm, ProductImport, SupplierForm, SyncButton } from "@/components/leads/catalog-controls";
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

      <CatalogTable
        labels={C}
        locale={locale}
        suppliers={sups}
        rows={products.map((p) => ({
          id: p.id,
          name: p.name,
          sku: p.sku,
          externalId: p.externalId,
          price: p.price != null ? Number(p.price) : null,
          costPrice: p.costPrice != null ? Number(p.costPrice) : null,
          vatRate: Number(p.vatRate),
          supplierId: p.supplierId,
          supplierName: p.supplier?.name ?? null,
          origin: p.origin,
          active: p.active,
          imageUrl: p.imageUrl,
          productUrl: p.productUrl,
          description: p.description,
        }))}
      />
    </AppShell>
  );
}
