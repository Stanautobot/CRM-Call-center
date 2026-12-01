"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/i18n/de";
import type { LeadDetails, HistoryItem } from "@/modules/leads/details";
import { leadDetailsAction } from "@/modules/leads/status-actions";
import { formatPhone } from "@/lib/phone";
import { OfferBuilder, type OfferProduct } from "./offer-builder";
import { ConfirmPaymentButton } from "./confirm-payment-button";
import { EraseForm } from "@/components/privacy/erase-form";

export type CardLabels = {
  stage: Dictionary["lead"]["stage"];
  payments: Dictionary["payments"];
  privacy: Dictionary["privacy"];
  card: Dictionary["card"];
  historyKind: Dictionary["historyKind"];
  delivery: Dictionary["delivery"];
  orderStatus: Dictionary["orderStatus"];
  payment: Dictionary["payment"];
  leadStatus: Dictionary["leadStatus"];
  disposition: Dictionary["disposition"];
};

const KIND_ICON: Record<HistoryItem["kind"], string> = {
  CALL_STARTED: "📞",
  PAYMENT: "💶",
  SHIPMENT: "📦",
  TRACKING: "🔎",
  OWNER_CHANGE: "👤",
  EMAIL: "✉",
  MAHNUNG: "✉",
  SMS: "💬",
  WHATSAPP: "🟢",
  STATUS_CHANGE: "⇄",
  COMMENT: "✎",
  PRODUCT_CHANGE: "📦",
  DISCOUNT_CHANGE: "％",
  INVOICE: "🧾",
};

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-2 py-0.5">
      <dt className="break-words text-stone-500">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{value || "—"}</dd>
    </div>
  );
}

/** Aufklappbare Kundenkarte direkt unter der Tabellenzeile (lädt beim Öffnen). */
export function LeadDetailsPanel({
  contactId,
  locale,
  labels,
  products,
  onSendEmail,
  onInvoice,
  canEmail,
  canConfirmPayment,
  privacy,
  reloadKey,
  readOnly,
}: {
  /** „Bestellung“ beim Operator: Angebot nur ansehen */
  readOnly?: boolean;
  /** ändert sich, wenn in der Tabellenzeile etwas gespeichert wurde (Kommentar, Status …) → Karte neu laden */
  reloadKey?: string;
  canConfirmPayment?: boolean;
  privacy?: { canExport: boolean; canErase: boolean };
  contactId: string;
  locale: string;
  labels: CardLabels;
  products: OfferProduct[];
  onSendEmail?: () => void;
  onInvoice?: () => void;
  canEmail?: boolean;
}) {
  const [d, setD] = useState<LeadDetails | null | undefined>(undefined);
  const [version, setVersion] = useState(0); // nach Zahlungsbestätigung neu laden
  useEffect(() => {
    let alive = true;
    leadDetailsAction(contactId).then((x) => alive && setD(x));
    return () => {
      alive = false;
    };
  }, [contactId, version, reloadKey]);

  const L = labels.card;
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Berlin" });
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const ph = (x: string | null) => (x ? formatPhone(x) : null);

  if (d === undefined) return <p className="p-4 text-sm text-stone-500">{L.loading}</p>;
  if (d === null) return <p className="p-4 text-sm text-red-600">—</p>;

  const detail = (h: HistoryItem) => {
    const x = h.data as Record<string, string | number | null>;
    const status = (s: unknown) => (s ? (labels.leadStatus[s as keyof typeof labels.leadStatus] ?? String(s)) : "—");
    switch (h.kind) {
      case "CALL_STARTED":
        return ph(x.e164 as string | null) ?? "—";
      case "STATUS_CHANGE":
        return `${status(x.from)} → ${status(x.to)}`;
      case "PRODUCT_CHANGE":
        return `${x.from ?? "—"} → ${x.to ?? "—"}`;
      case "DISCOUNT_CHANGE":
        return `${x.from != null ? `${x.from} %` : "—"} → ${x.to != null ? `${x.to} %` : "—"}`;
      case "COMMENT":
        return h.text ?? "—";
      case "SHIPMENT":
        return [x.orderNumber, x.carrier, x.trackingNumber, x.stage === "DELIVERED" ? labels.stage.DELIVERED : labels.stage.SHIPPED].filter(Boolean).join(" · ");
      case "TRACKING":
        return [x.channel, x.carrier, x.trackingNumber, x.delivery ? labels.delivery[x.delivery as keyof typeof labels.delivery] : null].filter(Boolean).join(" · ");
      case "OWNER_CHANGE":
        return `${x.from ?? "—"} → ${x.to ?? "—"}`;
      case "PAYMENT":
        return [x.invoiceNumber ? `Nr. ${x.invoiceNumber}` : null, x.gross != null ? eur.format(Number(x.gross)) : null, x.orderNumber ? `→ ${x.orderNumber}` : null]
          .filter(Boolean)
          .join(" · ");
      case "INVOICE":
        return [
          x.invoiceNumber ? `Nr. ${x.invoiceNumber}` : null,
          x.gross != null ? new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(Number(x.gross)) : null,
          x.action === "sent" ? "✉" : null,
          x.delivery ? labels.delivery[x.delivery as keyof typeof labels.delivery] : null,
        ]
          .filter(Boolean)
          .join(" · ");
      default:
        return [h.text, x.orderNumber ? `#${x.orderNumber}` : null, x.delivery ? labels.delivery[x.delivery as keyof typeof labels.delivery] : null]
          .filter(Boolean)
          .join(" · ");
    }
  };

  return (
    <div className="grid gap-4 bg-stone-50 p-4 text-sm lg:grid-cols-2" data-testid="lead-card">
      {/* links: Kundendaten (A–C) · rechts: Angebot */}
      <div className="space-y-4" data-testid="card-left">
        <section className="rounded-md border border-stone-200 bg-white p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">A · {L.personal}</h3>
          <dl>
            <Field label={L.customerNo} value={`#${d.personal.customerNo}`} />
            {d.personal.regularSince && <Field label={L.regularSince} value={`★ ${day.format(new Date(d.personal.regularSince))}`} />}
            <Field label={L.name} value={[d.personal.firstName, d.personal.lastName].filter(Boolean).join(" ")} />
            {d.personal.company && <Field label={L.company} value={d.personal.company} />}
            <Field label={L.street} value={d.personal.street} />
            <Field label={L.zip} value={d.personal.zip} />
            <Field label={L.city} value={d.personal.city} />
            <Field label={L.country} value={d.personal.country} />
          </dl>
        </section>
        <section className="rounded-md border border-stone-200 bg-white p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">B · {L.contactData}</h3>
          <dl>
            <Field label={L.phone} value={ph(d.contact.phone)} />
            <Field label={L.phone2} value={ph(d.contact.phone2)} />
            <Field label={L.email} value={d.contact.email} />
            <Field label={L.whatsapp} value={ph(d.contact.whatsapp ?? d.contact.phone)} />
            <Field
              label={L.consent}
              value={
                d.consents.length
                  ? d.consents.map((c) => `${c.type} ${c.status === "GRANTED" ? "✓" : "✗"} (${c.source ?? "—"}, ${day.format(new Date(c.at))})`).join(" · ")
                  : L.noConsent
              }
            />
          </dl>
        </section>
        {(d.fileData.extra.length > 0 || d.fileData.notes) && (
          <section className="rounded-md border border-stone-200 bg-white p-3" data-testid="card-file-data">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{L.fileData}</h3>
            <dl>
              {d.fileData.extra.map((e, i) => (
                <Field key={i} label={e.label} value={e.value} />
              ))}
              {d.fileData.notes && <Field label={L.fileNote} value={d.fileData.notes} />}
              {d.fileData.sourceRef && <Field label={L.fileSource} value={d.fileData.sourceRef} />}
            </dl>
          </section>
        )}
        <section className="rounded-md border border-stone-200 bg-white p-3" data-testid="card-comment">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">✎ {L.comment}</h3>
          {d.comment ? (
            <div className="rounded-md bg-amber-50 p-2">
              <p className="whitespace-pre-wrap break-words text-stone-800" data-testid="card-comment-text">
                {d.comment.text}
              </p>
              <p className="mt-1 text-xs text-stone-500" data-testid="card-comment-meta">
                {[d.comment.at ? dt.format(new Date(d.comment.at)) : null, d.comment.by].filter(Boolean).join(" · ")}
              </p>
            </div>
          ) : (
            <p className="text-stone-400">{L.noComment}</p>
          )}
          {d.previousComments.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-stone-100 pt-2 text-xs text-stone-600" data-testid="card-comment-previous">
              {d.previousComments.map((c) => (
                <li key={c.id}>
                  <span className="text-stone-400">
                    {dt.format(new Date(c.at))}
                    {c.by ? ` · ${c.by}` : ""}:
                  </span>{" "}
                  {c.text}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-md border border-stone-200 bg-white p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">C · {L.orders}</h3>
          {d.openInvoices.length > 0 && (
            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-2" data-testid="card-open-invoices">
              <p className="mb-1 text-xs font-semibold text-amber-900">🧾 {labels.payments.openInvoices}</p>
              <ul className="space-y-1">
                {d.openInvoices.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2" data-invoice={i.number}>
                    <span>
                      <span className="font-mono">{i.number}</span> · {day.format(new Date(i.issuedAt))} · <strong className="tabular-nums">{eur.format(i.gross)}</strong>
                    </span>
                    {canConfirmPayment ? (
                      <ConfirmPaymentButton
                        invoiceId={i.id}
                        question={labels.payments.question.replace("{number}", i.number).replace("{amount}", eur.format(i.gross))}
                        labels={labels.payments}
                        onDone={() => setVersion((v) => v + 1)}
                      />
                    ) : (
                      <span className="text-xs text-amber-800">{labels.payments.open}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {d.orders.length === 0 ? (
            <p className="text-stone-400">{L.noOrders}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left" data-testid="card-orders">
                <thead className="text-stone-500">
                  <tr>
                    <th className="py-1 pr-3">{L.orderNo}</th>
                    <th className="pr-3">{L.date}</th>
                    <th className="pr-3">{L.product}</th>
                    <th className="pr-3 text-right">{L.amount}</th>
                    <th className="pr-3 text-right">{L.discount}</th>
                    <th className="pr-3">{L.orderStatus}</th>
                    <th>{L.payment}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {d.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-1 pr-3 font-mono">{o.number}</td>
                      <td className="pr-3">{day.format(new Date(o.orderedAt))}</td>
                      <td className="pr-3">{o.product}</td>
                      <td className="pr-3 text-right tabular-nums">{eur.format(o.amount)}</td>
                      <td className="pr-3 text-right">{o.discountPct ? `${o.discountPct} %` : "—"}</td>
                      <td className={`pr-3 ${o.status === "OVERDUE" ? "font-medium text-red-700" : ""}`}>{labels.orderStatus[o.status as keyof typeof labels.orderStatus]}</td>
                      <td>{labels.payment[o.paymentMethod as keyof typeof labels.payment]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {privacy?.canExport && (
          <section className="rounded-md border border-stone-200 bg-white p-3" data-testid="privacy">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{labels.privacy.title}</h3>
            <a href={`/api/contacts/${contactId}/export`} className="mb-2 block underline" data-testid="privacy-export">
              ⬇ {labels.privacy.export}
            </a>
            {privacy.canErase && <EraseForm contactId={contactId} labels={labels.privacy} />}
          </section>
        )}
      </div>
      <div data-testid="card-right">
        <OfferBuilder
          contactId={contactId}
          initial={d.offer}
          products={products}
          locale={locale}
          labels={L.offer}
          onSendEmail={onSendEmail}
          onInvoice={onInvoice}
          canEmail={canEmail}
          readOnly={readOnly}
        />
      </div>
      <section className="rounded-md border border-stone-200 bg-white p-3 lg:col-span-2">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">D · {L.history}</h3>
        {d.history.length === 0 ? (
          <p className="text-stone-400">{L.noHistory}</p>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-left" data-testid="card-history">
              <thead className="sticky top-0 bg-white text-stone-500">
                <tr>
                  <th className="py-1 pr-3">{L.time}</th>
                  <th className="pr-3">{L.type}</th>
                  <th className="pr-3">{L.user}</th>
                  <th>{L.details}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {d.history.map((h) => (
                  <tr key={h.id} data-kind={h.kind}>
                    <td className="whitespace-nowrap py-1 pr-3 text-stone-600">{dt.format(new Date(h.at))}</td>
                    <td className={`whitespace-nowrap pr-3 ${h.kind === "MAHNUNG" ? "text-red-700" : h.kind === "PAYMENT" ? "font-medium text-green-700" : ""}`}>
                      <span aria-hidden="true" className={h.kind === "MAHNUNG" ? "text-red-600" : ""}>
                        {KIND_ICON[h.kind]}{" "}
                      </span>
                      {labels.historyKind[h.kind]}
                    </td>
                    <td className="pr-3">{h.user ?? L.system}</td>
                    <td className="text-stone-700">
                      {h.message ? (
                        <details data-testid="history-message">
                          <summary className="cursor-pointer">{detail(h)}</summary>
                          <p className="mt-1 whitespace-pre-wrap rounded bg-stone-50 p-2 text-stone-800">{h.message}</p>
                        </details>
                      ) : (
                        detail(h)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
