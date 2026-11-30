"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OfferSummary } from "@/modules/leads/offer-items";
import { addOfferItemAction, removeOfferItemAction, updateOfferItemAction } from "@/modules/leads/status-actions";
import { cn } from "@/lib/cn";

export type OfferLabels = {
  title: string;
  choose: string;
  add: string;
  empty: string;
  product: string;
  qty: string;
  unitPrice: string;
  discount: string;
  noDiscount: string;
  lineTotal: string;
  remove: string;
  subtotal: string;
  discountTotal: string;
  total: string;
  vatIncl: string;
  sendEmail: string;
  invoice: string;
  errors: Record<string, string>;
};

export type OfferProduct = { id: string; name: string; price: number | null; vatRate: number };

const QTY = Array.from({ length: 10 }, (_, i) => i + 1);
const DISCOUNTS = [1, 2, 3, 4, 5];

/** Rechte Seite der Kundenkarte: Angebot zusammenstellen (Produkt wählen → „+“), Menge, Rabatt, Gesamtsumme. */
export function OfferBuilder({
  contactId,
  initial,
  products,
  locale,
  labels,
  onSendEmail,
  onInvoice,
  canEmail,
  readOnly,
}: {
  readOnly?: boolean;
  contactId: string;
  initial: OfferSummary;
  products: OfferProduct[];
  locale: string;
  labels: OfferLabels;
  onSendEmail?: () => void;
  onInvoice?: () => void;
  canEmail?: boolean;
}) {
  const router = useRouter();
  const [offer, setOffer] = useState(initial);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const priced = products.filter((p) => p.price && p.price > 0);

  function run(fn: () => Promise<{ ok: boolean; error?: string; offer: OfferSummary }>) {
    setError(null);
    start(async () => {
      const r = await fn();
      setOffer(r.offer);
      if (!r.ok) setError(labels.errors[r.error ?? ""] ?? labels.errors.INVALID);
      router.refresh(); // Spalten der Lead-Tabelle zeigen Position 1
    });
  }

  return (
    <section className="flex h-full flex-col rounded-md border border-orange-200 bg-white p-3" data-testid="offer-builder">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-orange-800">🛒 {labels.title}</h3>

      {!readOnly && (
      <div className="mb-3 flex gap-2">
        <select
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          aria-label={labels.choose}
          className="h-9 min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2"
          data-testid="offer-product"
        >
          <option value="">{labels.choose}</option>
          {priced.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {eur.format(p.price!)}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => pick && run(() => addOfferItemAction(contactId, pick))}
          disabled={!pick || pending}
          className="h-9 w-10 shrink-0 rounded-md bg-orange-700 text-lg font-semibold text-white hover:bg-orange-800 disabled:opacity-40"
          aria-label={labels.add}
          title={labels.add}
          data-testid="offer-add"
        >
          +
        </button>
      </div>
      )}

      {offer.items.length === 0 ? (
        <p className="flex-1 text-stone-400" data-testid="offer-empty">
          {labels.empty}
        </p>
      ) : (
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left tabular-nums" data-testid="offer-items">
            <thead className="text-xs text-stone-500">
              <tr>
                <th className="py-1 pr-2">{labels.product}</th>
                <th className="pr-2">{labels.qty}</th>
                <th className="pr-2">{labels.discount}</th>
                <th className="pr-2 text-right">{labels.lineTotal}</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {offer.items.map((it) => (
                <tr key={it.id} data-offer-item={it.id}>
                  <td className="py-1.5 pr-2">
                    <span className="block font-medium">{it.productName}</span>
                    <span className="text-xs text-stone-500">
                      {labels.unitPrice}: {eur.format(it.unitPrice)}
                    </span>
                  </td>
                  <td className="pr-2">
                    <select
                      value={it.quantity}
                      disabled={pending || readOnly}
                      onChange={(e) => run(() => updateOfferItemAction(contactId, it.id, { quantity: Number(e.target.value) }))}
                      aria-label={`${labels.qty} ${it.productName}`}
                      className="h-8 w-14 rounded-md border border-stone-300 bg-white px-1"
                      data-testid="offer-qty"
                    >
                      {QTY.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="pr-2">
                    <select
                      value={it.discountPct ?? ""}
                      disabled={pending || readOnly}
                      onChange={(e) => run(() => updateOfferItemAction(contactId, it.id, { discountPct: e.target.value ? Number(e.target.value) : null }))}
                      aria-label={`${labels.discount} ${it.productName}`}
                      className="h-8 w-16 rounded-md border border-stone-300 bg-white px-1"
                      data-testid="offer-discount"
                    >
                      <option value="">{labels.noDiscount}</option>
                      {DISCOUNTS.map((d) => (
                        <option key={d} value={d}>
                          {d} %
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="pr-2 text-right">
                    {it.discountAmount > 0 && <span className="block text-xs text-stone-400 line-through">{eur.format(it.subtotal)}</span>}
                    <span data-testid="offer-line-total">{eur.format(it.total)}</span>
                  </td>
                  <td>
                    {!readOnly && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => run(() => removeOfferItemAction(contactId, it.id))}
                      className="h-7 w-6 rounded text-stone-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`${labels.remove} ${it.productName}`}
                      title={labels.remove}
                      data-testid="offer-remove"
                    >
                      ×
                    </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dl className="mt-3 space-y-0.5 border-t border-stone-200 pt-2 tabular-nums" data-testid="offer-sums">
        <div className="flex justify-between text-stone-600">
          <dt>{labels.subtotal}</dt>
          <dd>{eur.format(offer.subtotal)}</dd>
        </div>
        {offer.discountAmount > 0 && (
          <div className="flex justify-between text-green-700">
            <dt>{labels.discountTotal}</dt>
            <dd data-testid="offer-discount-total">−{eur.format(offer.discountAmount)}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between text-base font-semibold">
          <dt>{labels.total}</dt>
          <dd className="text-lg" data-testid="offer-total">
            {eur.format(offer.total)}
          </dd>
        </div>
        {offer.vat.some((v) => v.rate > 0) && (
          <p className="text-right text-xs text-stone-500">
            {offer.vat
              .filter((v) => v.rate > 0)
              .map((v) => labels.vatIncl.replace("{rate}", String(v.rate)).replace("{amount}", eur.format(v.vat)))
              .join(" · ")}
          </p>
        )}
      </dl>

      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}

      <div className={cn("mt-3 flex flex-wrap gap-2", (offer.items.length === 0 || readOnly) && "hidden")}>
        {onSendEmail && (
          <button
            type="button"
            onClick={onSendEmail}
            disabled={!canEmail}
            className="h-8 rounded-md border border-stone-300 px-3 hover:bg-stone-50 disabled:opacity-40"
            data-testid="offer-email"
          >
            ✉ {labels.sendEmail}
          </button>
        )}
        {onInvoice && (
          <button type="button" onClick={onInvoice} className="h-8 rounded-md border border-amber-300 px-3 text-amber-800 hover:bg-amber-50" data-testid="offer-invoice">
            🧾 {labels.invoice}
          </button>
        )}
      </div>
    </section>
  );
}
