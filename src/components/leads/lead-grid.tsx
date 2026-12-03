"use client";

import { Fragment, useState, useTransition, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LeadStatus } from "@prisma/client";
import type { Dictionary } from "@/i18n/de";
import { setLeadCommentAction, setLeadDiscountAction, setLeadProductAction, setLeadQuantityAction } from "@/modules/leads/status-actions";
import { CallButton, type CallButtonLabels } from "@/components/calls/call-button";
import { LeadStatusSelect } from "./lead-status-select";
import { LeadDetailsPanel, type CardLabels } from "./lead-details-panel";
import type { OfferProduct } from "./offer-builder";
import { MessageDialog, type MessageKind } from "./message-dialog";
import { ChatIcon, InvoiceIcon, MailIcon, SmsIcon } from "./icons";
import { InvoiceDialog } from "./invoice-dialog";
import { ConfirmPaymentButton } from "./confirm-payment-button";
import { reassignLeadAction } from "@/modules/leads/status-actions";
import { cn } from "@/lib/cn";

export type LeadRow = {
  id: string;
  index: number;
  name: string;
  company: string | null;
  phone: string | null;
  phoneDisplay: string;
  hasEmail: boolean;
  hasWhatsapp: boolean;
  productId: string | null;
  productQty: number;
  /** Positionen im Angebot (Kundenkarte); Tabelle zeigt Position 1 und „+N“ */
  offerCount: number;
  /** nur „Bestellung“: Bezahlt → Versandt → Zugestellt */
  orderStage: "PAID" | "SHIPPED" | "DELIVERED" | null;
  /** Stammkunde (hat schon bestellt) */
  isRegular: boolean;
  /** neueste Sendungsnummer */
  tracking: { orderId: string; number: string; carrier: string | null } | null;
  ownerId: string | null;
  /** unbezahlte Rechnungen (neueste zuerst) — Administrator bestätigt hier den Zahlungseingang */
  openInvoices: { id: string; number: string; gross: number }[];
  discountPct: number | null;
  comment: string | null;
  commentAt: string | null;
  commentBy: string | null;
  customerNo: number;
  status: LeadStatus;
  lastActionAt: string | null;
  callbackDue: string | null;
  blocked: boolean;
  noConsent: boolean;
  owner: string | null;
};

export type SortHeader = { key: string; label: string; href: string; active: boolean; dir: "asc" | "desc" } | { key: string; label: string; href?: undefined };

export type GridLabels = {
  lead: Dictionary["lead"];
  home: Dictionary["home"];
  leadStatus: Dictionary["leadStatus"];
  dialog: Dictionary["dialog"] & { orderStatus: Dictionary["orderStatus"] };
  invoice: Dictionary["invoice"];
  call: CallButtonLabels;
  card: CardLabels;
  payment: Dictionary["payments"];
};

const INTERACTIVE = "button, select, input, textarea, a, label, [data-noexpand]";

function CommentCell({
  contactId,
  value,
  meta,
  labels,
  readOnly,
}: {
  readOnly?: boolean;
  contactId: string;
  value: string | null;
  meta: string | null; // „28.11.26, 14:05 · Anna Becker“
  labels: Dictionary["lead"];
}) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(value ?? "");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      await setLeadCommentAction(contactId, text);
      setEdit(false);
      router.refresh();
    });
  if (!edit) {
    return (
      <span className="block">
      <button
        type="button"
        disabled={readOnly}
        onClick={() => {
          setText(value ?? "");
          setEdit(true);
        }}
        className={cn("block max-w-[11rem] truncate text-left hover:underline", !value && "text-slate-400")}
        title={value ?? labels.addComment}
        data-testid="comment-view"
      >
        {value || `+ ${labels.addComment}`}
      </button>
        {value && meta && (
          <span className="block text-[11px] text-slate-400" data-testid="comment-meta">
            ✎ {meta}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <input
        autoFocus
        value={text}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") setEdit(false);
        }}
        aria-label={labels.comment}
        className="h-8 w-44 rounded-md border border-slate-300 px-2 text-sm"
        data-testid="comment-input"
      />
      <button type="button" onClick={save} disabled={pending} className="h-8 rounded-md bg-slate-900 px-2 text-xs text-white" aria-label={labels.save}>
        ✓
      </button>
      <button type="button" onClick={() => setEdit(false)} className="h-8 px-1 text-xs text-slate-500" aria-label={labels.cancel}>
        ×
      </button>
    </span>
  );
}

/** Lead-Tabelle mit Bearbeitung in der Zeile und aufklappbarer Kundenkarte (immer nur eine offen). */
export function LeadGrid({
  rows,
  products,
  headers,
  showOwner,
  locale,
  labels,
  canConfirmPayment,
  initialOpen,
  privacy,
  operators,
}: {
  /** nur Administrator: Lead einem anderen Operator zuweisen */
  operators: { id: string; name: string }[];
  privacy: { canExport: boolean; canErase: boolean };
  canConfirmPayment: boolean;
  /** Karte dieses Leads beim Laden aufklappen (z. B. nach „Kundenkarte öffnen“ / „Neuer Lead“) */
  initialOpen?: string | null;
  rows: LeadRow[];
  products: OfferProduct[];
  headers: SortHeader[];
  showOwner: boolean;
  locale: string;
  labels: GridLabels;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(initialOpen ?? null);
  // neuer Link mit ?open=… auf derselben Seite (z. B. „Neuer Lead“ im Reiter Leads): Karte öffnen, ohne neu zu laden
  const [lastInitial, setLastInitial] = useState(initialOpen ?? null);
  if ((initialOpen ?? null) !== lastInitial) {
    setLastInitial(initialOpen ?? null);
    if (initialOpen) setOpen(initialOpen);
  }
  const [dialog, setDialog] = useState<{ contactId: string; kind: MessageKind; invoiceId?: string } | null>(null);
  const [invoiceFor, setInvoiceFor] = useState<string | null>(null);
  const [, start] = useTransition();
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const now = Date.now();
  const L = labels.lead;
  const cols = 8;

  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));
  const onRowClick = (e: MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    toggle(id);
  };
  const save = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });

  const iconBtn = "inline-flex h-8 w-7 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-30";
  // „Bestellung“: Operator kann nur noch die Sendungsnummer schicken (Administrator darf alles)
  const isLocked = (r: LeadRow) => r.status === "WON" && !canConfirmPayment;
  const statusLabels = { status: labels.home.status, callbackAt: labels.home.callbackAt, ok: labels.home.ok, confirmDnc: labels.home.confirmDnc, names: labels.leadStatus };

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="w-10 px-2 py-2"></th>
              {headers.map((h) => (
                <th key={h.key} className="whitespace-nowrap px-2 py-2 font-medium" aria-sort={h.href && h.active ? (h.dir === "asc" ? "ascending" : "descending") : undefined}>
                  {h.href ? (
                    <Link href={h.href} className="inline-flex items-center gap-1 hover:underline" data-testid={`sort-${h.key}`}>
                      {h.label}
                      <span className="text-xs text-slate-400">{h.active ? (h.dir === "asc" ? "▲" : "▼") : "↕"}</span>
                    </Link>
                  ) : (
                    h.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody data-testid="lead-table">
            {rows.map((r) => (
              <Fragment key={r.id}>
                <tr
                  data-lead={r.id}
                  data-status={r.status}
                  aria-expanded={open === r.id}
                  onClick={(e) => onRowClick(e, r.id)}
                  className={cn("cursor-pointer border-t border-slate-200 hover:bg-slate-50", open === r.id && "bg-sky-50 hover:bg-sky-50")}
                >
                  <td className="px-2 py-2 text-slate-400">{r.index}.</td>
                  <td className="min-w-[12rem] max-w-[16rem] px-2 py-2">
                    <button type="button" onClick={() => toggle(r.id)} className="whitespace-nowrap text-left font-medium hover:underline" aria-expanded={open === r.id} title={L.openCard} data-testid="lead-name">
                      <span className="mr-1 inline-block w-3 text-slate-400">{open === r.id ? "▾" : "▸"}</span>
                      {r.name}
                    </button>
                    {r.isRegular && (
                      <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800" title={L.regularHint} data-testid="regular-badge">
                        ★ {L.regular}
                      </span>
                    )}
                    <span className="block pl-4 text-xs text-slate-500">
                      <span className="font-mono text-slate-600" title={L.customerNo} data-testid="customer-no">
                        #{r.customerNo}
                      </span>{" "}
                      · {r.company && <>{r.company} · </>}
                      <span className={cn("whitespace-nowrap font-mono", r.blocked && "line-through")}>{r.phoneDisplay}</span>
                    </span>
                    {/* Supervisor/Admin: Betreuer unter dem Namen statt eigener Spalte (Tabelle passt auf 1280 px) */}
                    {showOwner && (
                      <span className="block pl-4 text-xs text-slate-500" title={labels.home.owner} data-testid="lead-owner">
                        👤{" "}
                        {operators.length > 0 ? (
                          <select
                            value={r.ownerId ?? ""}
                            onChange={(e) => e.target.value && save(() => reassignLeadAction(r.id, e.target.value))}
                            aria-label={labels.home.owner}
                            className="h-6 max-w-[9rem] rounded border border-slate-200 bg-white px-1 text-xs"
                            data-testid="lead-owner-select"
                          >
                            {!r.ownerId && <option value="">—</option>}
                            {r.ownerId && !operators.some((o) => o.id === r.ownerId) && <option value={r.ownerId}>{r.owner}</option>}
                            {operators.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          (r.owner ?? "—")
                        )}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">
                    <select
                      value={r.productQty}
                      onChange={(e) => save(() => setLeadQuantityAction(r.id, Number(e.target.value)))}
                      aria-label={L.quantity}
                      title={L.quantity}
                      disabled={!r.productId || isLocked(r)}
                      className="mr-1 h-8 w-12 rounded-md border border-slate-300 bg-white px-1 text-sm disabled:opacity-40"
                      data-testid="lead-qty"
                    >
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}×
                        </option>
                      ))}
                    </select>
                    <select
                      value={r.productId ?? ""}
                      onChange={(e) => save(() => setLeadProductAction(r.id, e.target.value || null))}
                      aria-label={L.product}
                      title={products.find((p) => p.id === r.productId)?.name ?? L.noProduct}
                      disabled={isLocked(r)}
                      className="h-8 w-40 rounded-md border border-slate-300 bg-white px-1 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                      data-testid="lead-product"
                    >
                      <option value="">{L.noProduct}</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    {r.offerCount > 1 && (
                      <button
                        type="button"
                        onClick={() => toggle(r.id)}
                        className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800 hover:bg-sky-200"
                        title={L.moreItems}
                        data-testid="offer-more"
                      >
                        +{r.offerCount - 1}
                      </button>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <select
                      value={r.discountPct ?? ""}
                      onChange={(e) => save(() => setLeadDiscountAction(r.id, e.target.value ? Number(e.target.value) : null))}
                      aria-label={L.discount}
                      disabled={isLocked(r)}
                      className="h-8 w-16 rounded-md border border-slate-300 bg-white px-1 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                      data-testid="lead-discount"
                    >
                      <option value="">{L.noDiscount}</option>
                      {[1, 2, 3, 4, 5].map((d) => (
                        <option key={d} value={d}>
                          {d}%
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <CommentCell
                      contactId={r.id}
                      value={r.comment}
                      meta={r.commentAt ? [dt.format(new Date(r.commentAt)), r.commentBy].filter(Boolean).join(" · ") : null}
                      labels={L}
                      readOnly={isLocked(r)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <LeadStatusSelect
                      contactId={r.id}
                      status={r.status}
                      options={[]}
                      labels={statusLabels}
                      disabled={isLocked(r)}
                      allowWon={canConfirmPayment}
                      callbackDue={r.callbackDue}
                      callbackDueText={r.callbackDue ? dt.format(new Date(r.callbackDue)) : null}
                      callbackOverdue={r.callbackDue ? new Date(r.callbackDue).getTime() < now : false}
                    />
                    {isLocked(r) && (
                      <span className="mt-0.5 block text-[11px] text-slate-500" title={L.lockedHint} data-testid="locked-hint">
                        🔒 {L.locked}
                      </span>
                    )}
                    {r.status === "WON" && r.orderStage && (
                      <span
                        className={cn(
                          "mt-0.5 block text-xs font-medium",
                          r.orderStage === "DELIVERED" ? "text-green-700" : r.orderStage === "SHIPPED" ? "text-sky-700" : "text-slate-600",
                        )}
                        data-testid="order-stage"
                        data-stage={r.orderStage}
                      >
                        {r.orderStage === "DELIVERED" ? "✓" : r.orderStage === "SHIPPED" ? "📦" : "💶"} {L.stage[r.orderStage]}
                        {r.tracking && r.orderStage !== "PAID" && (
                          <span className="block font-mono font-normal text-slate-500" data-testid="tracking-no">
                            {r.tracking.carrier ? `${r.tracking.carrier} ` : ""}
                            {r.tracking.number}
                          </span>
                        )}
                      </span>
                    )}
                    {canConfirmPayment &&
                      r.openInvoices.length > 0 &&
                      (r.openInvoices.length === 1 ? (
                        <ConfirmPaymentButton
                          invoiceId={r.openInvoices[0].id}
                          question={labels.payment.question.replace("{number}", r.openInvoices[0].number).replace("{amount}", eur.format(r.openInvoices[0].gross))}
                          labels={labels.payment}
                        />
                      ) : (
                        <button type="button" onClick={() => setOpen(r.id)} className="mt-1 block text-xs font-medium text-green-700 underline" data-testid="open-invoices">
                          💶 {labels.payment.several.replace("{n}", String(r.openInvoices.length))}
                        </button>
                      ))}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-600" data-testid="last-action">
                    {r.lastActionAt ? dt.format(new Date(r.lastActionAt)) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-1 py-1" data-noexpand>
                    {isLocked(r) ? (
                      <span className="inline-flex items-center gap-0.5" data-testid="tracking-actions">
                        {r.tracking ? (
                          <>
                            <span className="mr-1 text-xs text-slate-500">📦</span>
                            <button type="button" className={`${iconBtn} text-slate-700`} disabled={!r.hasEmail} onClick={() => setDialog({ contactId: r.id, kind: "TRACKING" })} title={L.act.TRACKING} aria-label={L.act.TRACKING}>
                              <MailIcon />
                            </button>
                            <button type="button" className={`${iconBtn} text-green-600`} disabled={!r.hasWhatsapp || r.blocked} onClick={() => setDialog({ contactId: r.id, kind: "TRACKING_WHATSAPP" })} title={L.act.TRACKING_WHATSAPP} aria-label={L.act.TRACKING_WHATSAPP}>
                              <ChatIcon />
                            </button>
                            <button type="button" className={`${iconBtn} text-sky-700`} disabled={!r.phone || r.blocked} onClick={() => setDialog({ contactId: r.id, kind: "TRACKING_SMS" })} title={L.act.TRACKING_SMS} aria-label={L.act.TRACKING_SMS}>
                              <SmsIcon />
                            </button>
                          </>
                        ) : r.orderStage === "PAID" || !r.orderStage ? (
                          <span className="text-xs text-slate-400" title={L.trackingPendingHint}>
                            {L.trackingPending}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </span>
                    ) : (
                    <span className="inline-flex items-center gap-0.5" data-testid="lead-actions">
                      <button type="button" className={`${iconBtn} text-indigo-700`} onClick={() => setInvoiceFor(r.id)} title={L.act.RECHNUNG} aria-label={L.act.RECHNUNG}>
                        <InvoiceIcon />
                      </button>
                      <button type="button" className={`${iconBtn} text-slate-700`} disabled={!r.hasEmail} onClick={() => setDialog({ contactId: r.id, kind: "EMAIL" })} title={L.act.EMAIL} aria-label={L.act.EMAIL}>
                        <MailIcon />
                      </button>
                      <button type="button" className={`${iconBtn} text-red-600`} disabled={!r.hasEmail} onClick={() => setDialog({ contactId: r.id, kind: "MAHNUNG" })} title={L.act.MAHNUNG} aria-label={L.act.MAHNUNG}>
                        <MailIcon />
                      </button>
                      {r.phone && <CallButton compact e164={r.phone} display={r.phoneDisplay} contactId={r.id} blocked={r.blocked} noConsent={r.noConsent} labels={labels.call} />}
                      <button type="button" className={`${iconBtn} text-green-600`} disabled={!r.hasWhatsapp || r.blocked} onClick={() => setDialog({ contactId: r.id, kind: "WHATSAPP" })} title={r.blocked ? labels.home.blocked : L.act.WHATSAPP} aria-label={L.act.WHATSAPP}>
                        <ChatIcon />
                      </button>
                      <button type="button" className={`${iconBtn} text-sky-700`} disabled={!r.phone || r.blocked} onClick={() => setDialog({ contactId: r.id, kind: "SMS" })} title={r.blocked ? labels.home.blocked : L.act.SMS} aria-label={L.act.SMS}>
                        <SmsIcon />
                      </button>
                    </span>
                    )}
                  </td>
                </tr>
                {open === r.id && (
                  <tr className="border-t border-sky-200">
                    <td colSpan={cols} className="p-0">
                      <LeadDetailsPanel
                        contactId={r.id}
                        locale={locale}
                        labels={labels.card}
                        products={products}
                        canEmail={r.hasEmail}
                        onSendEmail={() => setDialog({ contactId: r.id, kind: "EMAIL" })}
                        onInvoice={() => setInvoiceFor(r.id)}
                        canConfirmPayment={canConfirmPayment}
                        privacy={privacy}
                        reloadKey={`${r.commentAt}|${r.status}|${r.lastActionAt}`}
                        readOnly={isLocked(r)}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-slate-400">{labels.home.empty}</p>}
      </div>
      {invoiceFor && (
        <InvoiceDialog
          contactId={invoiceFor}
          locale={locale}
          labels={labels.invoice}
          onClose={() => setInvoiceFor(null)}
          onSendEmail={(invoiceId) => {
            const contactId = invoiceFor;
            setInvoiceFor(null);
            setDialog({ contactId, kind: "RECHNUNG", invoiceId });
          }}
        />
      )}
      {dialog && <MessageDialog contactId={dialog.contactId} kind={dialog.kind} invoiceId={dialog.invoiceId} labels={labels.dialog} onClose={() => setDialog(null)} />}
    </>
  );
}
