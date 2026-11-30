import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { saveProductAction, toggleProductAction } from "@/modules/products/actions";

export default async function ProductsPage() {
  const user = await requireRole("ADMIN");
  const { t } = await getDictionary();
  const products = await prisma.product.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { contacts: true } } } });
  const P = t.products;
  return (
    <AppShell user={user}>
      <div className="mb-4 flex items-center gap-4">
        <Link href="/admin" className="text-sm text-stone-500 hover:underline">
          ← {t.admin.title}
        </Link>
        <h1 className="text-2xl font-semibold">{P.title}</h1>
      </div>
      <p className="mb-4 text-sm text-stone-500">{P.hint}</p>
      <Card className="mb-4">
        <form action={saveProductAction} className="flex flex-wrap items-end gap-2" data-testid="product-new">
          <label className="text-sm">
            <span className="block text-stone-500">{P.name}</span>
            <Input name="name" required className="w-64" />
          </label>
          <label className="text-sm">
            <span className="block text-stone-500">{P.sku}</span>
            <Input name="sku" className="w-32" />
          </label>
          <label className="text-sm">
            <span className="block text-stone-500">{P.price}</span>
            <Input name="price" inputMode="decimal" className="w-28" />
          </label>
          <label className="text-sm">
            <span className="block text-stone-500">{P.vat}</span>
            <select name="vatRate" defaultValue="19" className="h-9 rounded-md border border-stone-300 bg-white px-2">
              <option value="19">19 %</option>
              <option value="7">7 %</option>
              <option value="0">0 %</option>
            </select>
          </label>
          <Button type="submit">{P.add}</Button>
        </form>
      </Card>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <tbody className="divide-y" data-testid="products-table">
            {products.map((p) => (
              <tr key={p.id} className={p.active ? "" : "text-stone-400"}>
                <td className="px-3 py-2">
                  <form action={saveProductAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <Input name="name" defaultValue={p.name} required className="w-64" aria-label={P.name} />
                    <Input name="sku" defaultValue={p.sku ?? ""} className="w-28" aria-label={P.sku} />
                    <Input name="price" defaultValue={p.price ? String(p.price) : ""} className="w-24" aria-label={P.price} />
                    <select name="vatRate" defaultValue={String(Number(p.vatRate))} aria-label={P.vat} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm">
                      <option value="19">19 %</option>
                      <option value="7">7 %</option>
                      <option value="0">0 %</option>
                    </select>
                    <Button type="submit" variant="outline" className="h-8">
                      {P.save}
                    </Button>
                    <span className="text-xs text-stone-500">({p._count.contacts} Leads)</span>
                  </form>
                </td>
                <td className="px-3 py-2 text-right">
                  <form action={toggleProductAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="active" value={p.active ? "0" : "1"} />
                    <button type="submit" className="text-xs underline">
                      {p.active ? P.deactivate : P.activate}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
