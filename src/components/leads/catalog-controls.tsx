"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/de";
import { deleteProductsAction, saveCatalogProductAction, saveSupplierAction, syncSupplierAction, toggleCatalogProductAction } from "@/modules/products/catalog-actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/cn";

type C = Dictionary["catalog"];
type Sup = { id: string; name: string };
const sel = "h-9 w-full rounded-md border border-stone-300 bg-white px-2 text-sm";

function useAction() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return { msg, setMsg, pending, run: (fn: () => Promise<void>) => start(async () => (await fn(), router.refresh())) };
}

export function SupplierForm({ labels, supplier }: { labels: C; supplier?: { id: string; name: string; contactName: string | null; email: string | null; phone: string | null; website: string | null; apiUrl: string | null; apiKeyEnv: string | null; notes: string | null } }) {
  const a = useAction();
  return (
    <form
      action={(fd) =>
        a.run(async () => {
          const r = await saveSupplierAction(fd);
          a.setMsg(r.ok ? { ok: true, text: labels.saved } : { ok: false, text: labels.errors[r.error] ?? r.error });
        })
      }
      className="grid gap-2 text-sm sm:grid-cols-4"
      data-testid={supplier ? "supplier-edit" : "supplier-new"}
    >
      {supplier && <input type="hidden" name="id" value={supplier.id} />}
      {(
        [
          ["name", labels.supplierName, supplier?.name],
          ["contactName", labels.contactName, supplier?.contactName],
          ["email", labels.email, supplier?.email],
          ["phone", labels.phone, supplier?.phone],
          ["website", labels.website, supplier?.website],
          ["apiUrl", labels.apiUrl, supplier?.apiUrl],
          ["apiKeyEnv", labels.apiKeyEnv, supplier?.apiKeyEnv],
          ["notes", labels.notes, supplier?.notes],
        ] as const
      ).map(([k, l, v]) => (
        <div key={k}>
          <Label htmlFor={`${supplier?.id ?? "new"}-${k}`}>{l}</Label>
          <Input id={`${supplier?.id ?? "new"}-${k}`} name={k} defaultValue={v ?? ""} required={k === "name"} placeholder={k === "apiUrl" ? "https://…" : k === "apiKeyEnv" ? "SUPPLIER_NAME_KEY" : undefined} />
        </div>
      ))}
      <div className="flex items-center gap-3 sm:col-span-4">
        <Button type="submit" disabled={a.pending} data-testid="supplier-save">
          {supplier ? labels.save : labels.addSupplier}
        </Button>
        {a.msg && (
          <span role="status" className={cn("text-sm", a.msg.ok ? "text-green-700" : "text-red-600")}>
            {a.msg.text}
          </span>
        )}
      </div>
    </form>
  );
}

export function SyncButton({ supplierId, labels }: { supplierId: string; labels: C }) {
  const a = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={a.pending}
        data-testid="supplier-sync"
        onClick={() =>
          a.run(async () => {
            const r = await syncSupplierAction(supplierId);
            a.setMsg(r.ok ? { ok: true, text: labels.synced.replace("{created}", String(r.created)).replace("{updated}", String(r.updated)) } : { ok: false, text: `${labels.errors[r.error] ?? r.error}${"detail" in r && r.detail ? `: ${r.detail}` : ""}` });
          })
        }
      >
        ⟳ {labels.sync}
      </Button>
      {a.msg && (
        <span role="status" className={cn("text-xs", a.msg.ok ? "text-green-700" : "text-red-600")}>
          {a.msg.text}
        </span>
      )}
    </span>
  );
}

export function ProductForm({ labels, suppliers }: { labels: C; suppliers: Sup[] }) {
  const a = useAction();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      action={(fd) =>
        a.run(async () => {
          const r = await saveCatalogProductAction(fd);
          a.setMsg(r.ok ? { ok: true, text: labels.saved } : { ok: false, text: labels.errors[r.error] ?? r.error });
          if (r.ok) ref.current?.reset();
        })
      }
      className="grid items-end gap-2 text-sm sm:grid-cols-6"
      data-testid="product-form"
    >
      <div className="sm:col-span-2">
        <Label htmlFor="p-name">{labels.productName}</Label>
        <Input id="p-name" name="name" required />
      </div>
      <div>
        <Label htmlFor="p-sku">{labels.sku}</Label>
        <Input id="p-sku" name="sku" />
      </div>
      <div>
        <Label htmlFor="p-price">{labels.price}</Label>
        <Input id="p-price" name="price" inputMode="decimal" placeholder="29,90" />
      </div>
      <div>
        <Label htmlFor="p-vat">{labels.vat}</Label>
        <select id="p-vat" name="vatRate" defaultValue="7" className={sel}>
          {["0", "7", "19"].map((v) => (
            <option key={v} value={v}>
              {v} %
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="p-sup">{labels.supplier}</Label>
        <select id="p-sup" name="supplierId" className={sel} defaultValue="">
          <option value="">—</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-3 sm:col-span-6">
        <Button type="submit" disabled={a.pending} data-testid="product-save">
          + {labels.addProduct}
        </Button>
        {a.msg && (
          <span role="status" className={cn("text-sm", a.msg.ok ? "text-green-700" : "text-red-600")}>
            {a.msg.text}
          </span>
        )}
      </div>
    </form>
  );
}

type PrevItem = { row: number; sku: string | null; externalId: string | null; name: string; price: number | null; costPrice: number | null; vatRate: number | null; imageUrl: string | null; update: boolean };
type Prev = { ok: true; total: number; count: number; currency: "USD" | "EUR"; supliful: boolean; missingName: boolean; errors: { row: number; reason: keyof C["reasons"]; value: string }[]; items: PrevItem[] };
type Fail = { ok: false; error: string; detail?: string };

async function postProducts<T>(f: FormData): Promise<T | Fail> {
  try {
    const res = await fetch("/api/products/import", { method: "POST", body: f });
    const text = await res.text();
    try {
      return JSON.parse(text) as T | Fail;
    } catch {
      return { ok: false, error: "SERVER", detail: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
  } catch (e) {
    return { ok: false, error: "SERVER", detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Produkt-Import: Einheitsformat oder Export des Lieferanten (z. B. Supliful, Preise in USD → Kurs angeben). */
export function ProductImport({ labels, suppliers }: { labels: C; suppliers: Sup[] }) {
  const a = useAction();
  const file = useRef<HTMLInputElement>(null);
  const [supplierId, setSupplierId] = useState("");
  const [rate, setRate] = useState("1");
  const [vat, setVat] = useState("7");
  const [prev, setPrev] = useState<Prev | null>(null);
  const fd = (mode: "preview" | "run") => {
    const f = new FormData();
    const x = file.current?.files?.[0];
    if (x) f.set("file", x);
    f.set("mode", mode);
    f.set("supplierId", supplierId);
    f.set("rate", rate);
    f.set("defaultVat", vat);
    return f;
  };
  const err = (r: Fail) => (labels.errors[r.error as keyof C["errors"]] ?? r.error) + (r.detail ? ` — ${r.detail}` : "");
  const preview = () =>
    a.run(async () => {
      a.setMsg(null);
      setPrev(null);
      if (!file.current?.files?.[0]) return;
      const r = await postProducts<Prev>(fd("preview"));
      if (!r.ok) return a.setMsg({ ok: false, text: err(r) });
      setPrev(r);
    });
  const n2 = (v: number | null) => (v === null ? "—" : v.toFixed(2).replace(".", ","));
  const rateNum = Number(rate.replace(",", ".")) || 1;
  const shown = (v: number | null) => (v === null ? null : prev?.currency === "USD" ? Math.round(v * rateNum * 100) / 100 : v);
  return (
    <div data-testid="product-import">
      <p className="mb-2 text-xs text-stone-500">
        {labels.importHint}{" "}
        <a href="/api/products/template" className="font-medium underline">
          ⬇ {labels.template}
        </a>
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input ref={file} type="file" accept=".xlsx,.csv,.txt" aria-label={labels.file} data-testid="product-file" onChange={preview} />
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} aria-label={labels.defaultSupplier} className="h-9 rounded-md border border-stone-300 bg-white px-2">
          <option value="">{labels.defaultSupplier}: {prev?.supliful ? "Supliful" : "—"}</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {labels.defaultSupplier}: {s.name}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-1">
          <span className="text-xs text-stone-500">{labels.defaultVat}</span>
          <select value={vat} onChange={(e) => setVat(e.target.value)} className="h-9 rounded-md border border-stone-300 bg-white px-2" data-testid="product-default-vat">
            {["7", "19", "0"].map((v) => (
              <option key={v} value={v}>
                {v} %
              </option>
            ))}
          </select>
        </label>
        <Button type="button" variant="outline" disabled={a.pending} data-testid="product-preview" onClick={preview}>
          {labels.preview}
        </Button>
      </div>
      {prev && (
        <div className="mt-2 text-sm">
          <p data-testid="product-preview-summary">{labels.previewSummary.replace("{n}", String(prev.count)).replace("{total}", String(prev.total)).replace("{errors}", String(prev.errors.length))}</p>
          {prev.supliful && <p className="text-xs text-stone-600" data-testid="product-supliful">✓ {labels.suplifulDetected}</p>}
          {prev.currency === "USD" && (
            <label className="mt-1 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" data-testid="product-rate">
              <span className="font-medium">{labels.usdRate}</span>
              <input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" className="h-8 w-20 rounded border border-amber-300 bg-white px-2 text-right" aria-label={labels.usdRate} />
              <span>{labels.usdRateHint}</span>
            </label>
          )}
          {prev.missingName && <p className="text-red-600">{labels.errors.NO_NAME_COLUMN}</p>}
          <div className="mt-1 max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-stone-500">
                <tr>
                  <th />
                  <th className="pr-2">{labels.sku}</th>
                  <th className="pr-2">{labels.productName}</th>
                  <th className="pr-2 text-right">{labels.price} €</th>
                  <th className="pr-2 text-right">{labels.costPrice} €</th>
                  <th className="pr-2">{labels.vat}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y">
                {prev.items.slice(0, 50).map((i) => (
                  <tr key={i.row}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <td className="py-0.5 pr-2">{i.imageUrl ? <img src={i.imageUrl} alt="" className="h-8 w-8 rounded object-cover" loading="lazy" /> : null}</td>
                    <td className="pr-2 font-mono">{i.sku ?? "—"}</td>
                    <td className="pr-2">{i.name}</td>
                    <td className="pr-2 text-right tabular-nums">{n2(shown(i.price))}</td>
                    <td className="pr-2 text-right tabular-nums text-stone-500">{n2(shown(i.costPrice))}</td>
                    <td className="pr-2">{i.vatRate ?? vat} %</td>
                    <td className={i.update ? "text-orange-700" : "text-green-700"}>{i.update ? labels.willUpdate : labels.willCreate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {prev.errors.length > 0 && (
            <ul className="mt-1 text-xs text-red-700">
              {prev.errors.map((e, k) => (
                <li key={k}>
                  {labels.row} {e.row}: {labels.reasons[e.reason]} {e.value && `(${e.value})`}
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            className="mt-2"
            disabled={a.pending || prev.count === 0}
            data-testid="product-import-run"
            onClick={() =>
              a.run(async () => {
                const r = await postProducts<{ ok: true; created: number; updated: number; errors: number }>(fd("run"));
                a.setMsg(r.ok ? { ok: true, text: labels.imported.replace("{created}", String(r.created)).replace("{updated}", String(r.updated)).replace("{errors}", String(r.errors)) } : { ok: false, text: err(r) });
                if (r.ok) setPrev(null);
              })
            }
          >
            {labels.importRun.replace("{n}", String(prev.count))}
          </Button>
        </div>
      )}
      {a.msg && (
        <p role="status" className={cn("mt-2 text-sm", a.msg.ok ? "text-green-700" : "text-red-600")} data-testid="product-import-result">
          {a.msg.text}
        </p>
      )}
    </div>
  );
}

export function ActiveToggle({ id, active, labels }: { id: string; active: boolean; labels: C }) {
  const a = useAction();
  return (
    <button
      type="button"
      disabled={a.pending}
      onClick={() => a.run(async () => void (await toggleCatalogProductAction(id, !active)))}
      className={cn("rounded-full px-2 py-0.5 text-xs", active ? "bg-green-100 text-green-800" : "bg-stone-100 text-stone-500")}
      data-testid="product-active"
    >
      {active ? labels.active : labels.inactive}
    </button>
  );
}

export type CatalogRow = {
  id: string;
  name: string;
  sku: string | null;
  externalId: string | null;
  price: number | null;
  costPrice: number | null;
  vatRate: number;
  supplierId: string | null;
  supplierName: string | null;
  origin: string;
  active: boolean;
  imageUrl: string | null;
  productUrl: string | null;
  description: string | null;
};

/** Produktliste mit Auswahl: alle / alle eines Lieferanten / einzeln → löschen (mit Bestellungen nur deaktivieren). */
export function CatalogTable({ rows, labels, suppliers, locale }: { rows: CatalogRow[]; labels: C; suppliers: Sup[]; locale: string }) {
  const a = useAction();
  const [sel, setSel] = useState<string[]>([]);
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const all = rows.length > 0 && sel.length === rows.length;
  const toggle = (id: string, on: boolean) => setSel((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
  const remove = () => {
    if (!window.confirm(labels.deleteConfirm.replace("{n}", String(sel.length)))) return;
    a.run(async () => {
      const r = await deleteProductsAction(sel);
      a.setMsg({ ok: true, text: labels.deleted.replace("{deleted}", String(r.deleted)).replace("{deactivated}", String(r.deactivated)) });
      setSel([]);
    });
  };
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-white p-2 text-sm" data-testid="catalog-bulk">
        <span className="font-medium">{labels.selected.replace("{n}", String(sel.length))}</span>
        <select
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return;
            setSel(rows.filter((r) => (v === "__none" ? !r.supplierId : v === "__inactive" ? !r.active : r.supplierId === v)).map((r) => r.id));
          }}
          className="h-9 rounded-md border border-stone-300 bg-white px-2"
          aria-label={labels.selectBy}
          data-testid="catalog-select-by"
        >
          <option value="">{labels.selectBy} …</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {labels.supplier}: {s.name}
            </option>
          ))}
          <option value="__none">{labels.supplier}: —</option>
          <option value="__inactive">{labels.inactive}</option>
        </select>
        <Button type="button" variant="outline" disabled={a.pending || sel.length === 0} onClick={remove} className="border-red-300 text-red-700 hover:bg-red-50" data-testid="catalog-delete">
          🗑 {labels.deleteSelected.replace("{n}", String(sel.length))}
        </Button>
        {sel.length > 0 && (
          <button type="button" className="text-xs underline" onClick={() => setSel([])}>
            {labels.clearSelection}
          </button>
        )}
        {a.msg && (
          <span role="status" className="text-sm text-green-700" data-testid="catalog-delete-result">
            {a.msg.text}
          </span>
        )}
      </div>
      <section className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm" data-testid="catalog-table">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="w-8 px-3 py-2">
                <input type="checkbox" checked={all} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.id) : [])} aria-label={labels.selectAll} data-testid="catalog-select-all" />
              </th>
              <th className="px-2 py-2">{labels.productName}</th>
              <th className="px-2">{labels.sku}</th>
              <th className="px-2 text-right">{labels.price}</th>
              <th className="px-2 text-right">{labels.costPrice}</th>
              <th className="px-2">{labels.vat}</th>
              <th className="px-2">{labels.supplier}</th>
              <th className="px-2">{labels.origin}</th>
              <th className="px-2">{labels.status}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((p) => (
              <tr key={p.id} data-product={p.name} className={cn(p.active ? "" : "text-stone-400", sel.includes(p.id) && "bg-red-50/60")}>
                <td className="px-3 py-1.5">
                  <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} aria-label={p.name} data-testid="catalog-select" />
                </td>
                <td className="px-2 py-1.5">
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
                          <summary className="cursor-pointer">{labels.description}</summary>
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
                <td className="px-2 text-right tabular-nums">{p.price != null ? eur.format(p.price) : "—"}</td>
                <td className="px-2 text-right tabular-nums text-stone-500">{p.costPrice != null ? eur.format(p.costPrice) : "—"}</td>
                <td className="px-2">{p.vatRate} %</td>
                <td className="px-2">{p.supplierName ?? "—"}</td>
                <td className="px-2 text-xs">{labels.origins[p.origin as keyof C["origins"]] ?? p.origin}</td>
                <td className="px-2">
                  <ActiveToggle id={p.id} active={p.active} labels={labels} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
