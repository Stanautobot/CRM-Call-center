"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/de";
import { createInvoiceAction, invoiceDraftAction } from "@/modules/leads/status-actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Draft = NonNullable<Awaited<ReturnType<typeof invoiceDraftAction>>>;

/** Rechnung erstellen: Grundlage wählen, Betrag prüfen, erstellen → Nummer; danach drucken oder per E-Mail senden. */
export function InvoiceDialog({
  contactId,
  locale,
  labels,
  onClose,
  onSendEmail,
}: {
  contactId: string;
  locale: string;
  labels: Dictionary["invoice"];
  onClose: () => void;
  onSendEmail: (invoiceId: string) => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [orderId, setOrderId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");
  const [created, setCreated] = useState<{ id: string; number: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const eur = useMemo(() => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }), [locale]);

  function load(order: string) {
    start(async () => {
      const d = await invoiceDraftAction(contactId, order || null);
      if (!d) return;
      setDraft(d);
      setOrderId(d.orderId ?? "");
      setDescription(d.description);
      setQty(String(d.quantity));
      setUnit(d.unitPrice ? d.unitPrice.toFixed(2).replace(".", ",") : "");
    });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(""), []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const quantity = Math.max(1, Math.floor(Number(qty) || 1));
  const unitPrice = Number(unit.replace(/\./g, "").replace(",", ".")) || 0;
  const discount = draft?.discountPct ?? 0;
  const subtotal = Math.round(unitPrice * quantity * 100) / 100;
  const discountAmount = Math.round(((subtotal * discount) / 100) * 100) / 100;
  const amount = Math.round((subtotal - discountAmount) * 100) / 100;
  const rate = draft?.vatRate ?? 19;
  const net = Math.round((amount / (1 + rate / 100)) * 100) / 100;

  function create() {
    setError(null);
    start(async () => {
      const r = await createInvoiceAction({ contactId, orderId: orderId || null, description, quantity, unitPrice, discountPct: draft?.discountPct ?? null });
      if (!r.ok) return setError(labels.invalid);
      setCreated({ id: r.id, number: r.number });
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={labels.title} className="mt-8 w-full max-w-2xl rounded-lg bg-white p-5 shadow-xl" data-testid="invoice-dialog">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">🧾 {labels.title}</h2>
          <button type="button" onClick={onClose} aria-label={labels.close} className="text-xl text-slate-400 hover:text-slate-700">
            ×
          </button>
        </div>
        {!draft && <p className="text-sm text-slate-500">…</p>}
        {draft && (
          <div className="space-y-3 text-sm">
            {draft.problems.length > 0 && (
              <div role="note" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900" data-testid="invoice-problems">
                <p className="font-medium">⚠ {labels.problemsTitle}</p>
                <ul className="ml-5 list-disc">
                  {draft.problems.map((p) => (
                    <li key={p}>{labels.problems[p as keyof typeof labels.problems] ?? p}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-slate-200 p-2">
                <p className="text-xs uppercase text-slate-500">{labels.recipient}</p>
                <p className="font-medium">{draft.recipient.name}</p>
                <p>{draft.recipient.street ?? "—"}</p>
                <p>
                  {draft.recipient.zip} {draft.recipient.city}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 p-2" data-testid="invoice-bank">
                <p className="text-xs uppercase text-slate-500">{labels.bank}</p>
                <p>
                  {labels.holder}: <strong>{draft.seller.name}</strong>
                </p>
                <p className="font-mono">IBAN {draft.seller.iban}</p>
                <p className="font-mono">SWIFT {draft.seller.bic}</p>
                {draft.seller.bank && <p>{draft.seller.bank}</p>}
              </div>
            </div>
            {!created && (
              <>
                <div className="space-y-1">
                  <Label htmlFor="inv-source">{labels.source}</Label>
                  <select id="inv-source" value={orderId} onChange={(e) => load(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2">
                    <option value="">{labels.fromProduct}</option>
                    {draft.orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.number} · {o.product} · {eur.format(o.amount)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_6rem_9rem]">
                  <div className="space-y-1">
                    <Label htmlFor="inv-desc">{labels.description}</Label>
                    <Input id="inv-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="inv-qty">{labels.quantity}</Label>
                    <Input id="inv-qty" type="number" min={1} max={999} value={qty} onChange={(e) => setQty(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="inv-unit">{labels.unitPrice}</Label>
                    <Input id="inv-unit" value={unit} onChange={(e) => setUnit(e.target.value)} inputMode="decimal" />
                  </div>
                </div>
                <p className="text-xs text-slate-600" data-testid="invoice-line">
                  {quantity} × {description || "—"} · {eur.format(unitPrice)} = {eur.format(subtotal)}
                  {discount ? ` − ${discount} % (${eur.format(discountAmount)})` : ""} = <strong>{eur.format(amount)}</strong>
                </p>
                <dl className="grid grid-cols-3 gap-2 rounded-md bg-slate-50 p-2 tabular-nums" data-testid="invoice-sums">
                  <div>
                    <dt className="text-xs text-slate-500">{labels.net}</dt>
                    <dd>{eur.format(net)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">
                      {labels.vat} {rate} %
                    </dt>
                    <dd>{eur.format(Math.round((amount - net) * 100) / 100)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">{labels.total}</dt>
                    <dd className="font-semibold">{eur.format(amount)}</dd>
                  </div>
                </dl>
                {draft.discountPct ? (
                  <p className="text-xs text-slate-500">
                    {labels.discount}: {draft.discountPct} %
                  </p>
                ) : null}
                <p className="text-xs text-slate-500">
                  {labels.number}: {labels.numberAuto}
                </p>
                {error && (
                  <p role="alert" className="text-red-600">
                    {error}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button type="button" onClick={create} disabled={pending}>
                    {labels.create}
                  </Button>
                  <Button type="button" variant="ghost" onClick={onClose}>
                    {labels.close}
                  </Button>
                </div>
              </>
            )}
            {created && (
              <div className="space-y-3 rounded-md border border-green-300 bg-green-50 p-3" data-testid="invoice-created">
                <p role="status" className="font-medium text-green-800">
                  {labels.created.replace("{number}", created.number)}
                </p>
                <p className="font-mono text-2xl" data-testid="invoice-number">
                  {created.number}
                </p>
                <div className="flex flex-wrap gap-2">
                  <a href={`/invoices/${created.id}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 font-medium hover:bg-slate-50" data-testid="invoice-print">
                    🖨 {labels.print}
                  </a>
                  <Button type="button" onClick={() => onSendEmail(created.id)}>
                    ✉ {labels.sendEmail}
                  </Button>
                  <Button type="button" variant="ghost" onClick={onClose}>
                    {labels.close}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
