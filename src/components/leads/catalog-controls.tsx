"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/de";
import { previewProductImportAction, runProductImportAction, saveCatalogProductAction, saveSupplierAction, syncSupplierAction, toggleCatalogProductAction } from "@/modules/products/catalog-actions";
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

type Prev = Extract<Awaited<ReturnType<typeof previewProductImportAction>>, { ok: true }>;

export function ProductImport({ labels, suppliers }: { labels: C; suppliers: Sup[] }) {
  const a = useAction();
  const file = useRef<HTMLInputElement>(null);
  const [supplierId, setSupplierId] = useState("");
  const [prev, setPrev] = useState<Prev | null>(null);
  const fd = () => {
    const f = new FormData();
    const x = file.current?.files?.[0];
    if (x) f.set("file", x);
    f.set("supplierId", supplierId);
    return f;
  };
  return (
    <div data-testid="product-import">
      <p className="mb-2 text-xs text-stone-500">
        {labels.importHint}{" "}
        <a href="/api/products/template" className="font-medium underline">
          ⬇ {labels.template}
        </a>
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input ref={file} type="file" accept=".xlsx,.csv" aria-label={labels.file} data-testid="product-file" onChange={() => setPrev(null)} />
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} aria-label={labels.defaultSupplier} className="h-9 rounded-md border border-stone-300 bg-white px-2">
          <option value="">{labels.defaultSupplier}: —</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {labels.defaultSupplier}: {s.name}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          disabled={a.pending}
          data-testid="product-preview"
          onClick={() =>
            a.run(async () => {
              a.setMsg(null);
              const r = await previewProductImportAction(fd());
              if (!r.ok) return a.setMsg({ ok: false, text: labels.errors[String(r.error) as keyof C["errors"]] ?? String(r.error) });
              setPrev(r);
            })
          }
        >
          {labels.preview}
        </Button>
      </div>
      {prev && (
        <div className="mt-2 text-sm">
          <p data-testid="product-preview-summary">{labels.previewSummary.replace("{n}", String(prev.count)).replace("{total}", String(prev.total)).replace("{errors}", String(prev.errors.length))}</p>
          {prev.missingName && <p className="text-red-600">{labels.errors.NO_NAME_COLUMN}</p>}
          <table className="mt-1 w-full text-left text-xs">
            <tbody className="divide-y">
              {prev.items.slice(0, 10).map((i) => (
                <tr key={i.row}>
                  <td className="py-0.5 pr-2 font-mono">{i.sku ?? "—"}</td>
                  <td className="pr-2">{i.name}</td>
                  <td className="pr-2 tabular-nums">{i.price ?? "—"}</td>
                  <td className="pr-2">{i.vatRate ?? 19} %</td>
                  <td className="pr-2">{i.supplier ?? ""}</td>
                  <td className={i.update ? "text-orange-700" : "text-green-700"}>{i.update ? labels.willUpdate : labels.willCreate}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
                const r = await runProductImportAction(fd());
                a.setMsg(r.ok ? { ok: true, text: labels.imported.replace("{created}", String(r.created)).replace("{updated}", String(r.updated)).replace("{errors}", String(r.errors)) } : { ok: false, text: labels.errors[String(r.error) as keyof C["errors"]] ?? String(r.error) });
                setPrev(null);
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
