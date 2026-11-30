"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/de";
import { applyTrackingAction, markDeliveredAction, previewTrackingAction, setTrackingAction } from "@/modules/orders/actions";
import type { TrackingMatch, TrackingRow } from "@/modules/orders/shipping";
import { MessageDialog, type MessageKind } from "./message-dialog";
import { ChatIcon, MailIcon, SmsIcon } from "./icons";
import { cn } from "@/lib/cn";

type S = Dictionary["shipping"];

/** Sendungsnummer + Versanddienst eintragen (Administrator) → „Versandt“. */
export function TrackingEditor({ orderId, number, carrier, carriers, labels }: { orderId: string; number: string | null; carrier: string | null; carriers: string[]; labels: S }) {
  const router = useRouter();
  const [nr, setNr] = useState(number ?? "");
  const [car, setCar] = useState(carrier ?? "DHL");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      setError(null);
      const r = await setTrackingAction(orderId, nr, car);
      if (!r.ok) setError(labels.errors[r.error] ?? r.error);
      router.refresh();
    });
  return (
    <span className="inline-flex flex-col gap-0.5">
      <span className="inline-flex items-center gap-1">
        <select value={car} onChange={(e) => setCar(e.target.value)} aria-label={labels.carrier} className="h-8 rounded-md border border-stone-300 bg-white px-1 text-xs" data-testid="carrier">
          {carriers.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          value={nr}
          onChange={(e) => setNr(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder={labels.trackingNumber}
          aria-label={labels.trackingNumber}
          className="h-8 w-40 rounded-md border border-stone-300 px-2 font-mono text-xs"
          data-testid="tracking-input"
        />
        <button type="button" onClick={save} disabled={pending || !nr.trim() || nr.trim() === number} className="h-8 rounded-md bg-orange-700 px-2 text-xs font-medium text-white disabled:opacity-40" data-testid="tracking-save">
          {number ? labels.update : labels.ship}
        </button>
      </span>
      {error && (
        <span role="alert" className="text-xs text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}

export function DeliveredButton({ orderId, labels }: { orderId: string; labels: S }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await markDeliveredAction(orderId);
          router.refresh();
        })
      }
      className="h-8 whitespace-nowrap rounded-md border border-green-600 px-2 text-xs font-medium text-green-800 hover:bg-green-50"
      data-testid="mark-delivered"
    >
      ✓ {labels.delivered}
    </button>
  );
}

/** Sendungsnummer an den Kunden: E-Mail / WhatsApp / SMS (gleicher Dialog wie in „Leads“). */
export function SendTrackingButtons({
  contactId,
  hasEmail,
  hasPhone,
  labels,
  dialogLabels,
}: {
  contactId: string;
  hasEmail: boolean;
  hasPhone: boolean;
  labels: Dictionary["lead"]["act"];
  dialogLabels: Dictionary["dialog"] & { orderStatus: Dictionary["orderStatus"] };
}) {
  const [kind, setKind] = useState<MessageKind | null>(null);
  const btn = "inline-flex h-8 w-7 items-center justify-center rounded-md hover:bg-stone-100 disabled:opacity-30";
  return (
    <span className="inline-flex items-center gap-0.5" data-testid="send-tracking">
      <button type="button" className={cn(btn, "text-stone-700")} disabled={!hasEmail} onClick={() => setKind("TRACKING")} title={labels.TRACKING} aria-label={labels.TRACKING}>
        <MailIcon />
      </button>
      <button type="button" className={cn(btn, "text-green-600")} disabled={!hasPhone} onClick={() => setKind("TRACKING_WHATSAPP")} title={labels.TRACKING_WHATSAPP} aria-label={labels.TRACKING_WHATSAPP}>
        <ChatIcon />
      </button>
      <button type="button" className={cn(btn, "text-orange-700")} disabled={!hasPhone} onClick={() => setKind("TRACKING_SMS")} title={labels.TRACKING_SMS} aria-label={labels.TRACKING_SMS}>
        <SmsIcon />
      </button>
      {kind && <MessageDialog contactId={contactId} kind={kind} labels={dialogLabels} onClose={() => setKind(null)} />}
    </span>
  );
}

/** Liste des Lieferanten (CSV/Excel oder eingefügt) → Vorschau der Zuordnung → übernehmen. */
export function TrackingImport({ labels }: { labels: S }) {
  const router = useRouter();
  const [rows, setRows] = useState<TrackingRow[] | null>(null);
  const [matches, setMatches] = useState<TrackingMatch[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ok = matches?.filter((m) => !m.error) ?? [];

  return (
    <details className="mb-4 rounded-lg border border-stone-200 bg-white p-3" data-testid="tracking-import">
      <summary className="cursor-pointer text-sm font-medium">📥 {labels.importTitle}</summary>
      <p className="mt-2 text-xs text-stone-500">{labels.importHint}</p>
      <form
        action={(fd) =>
          start(async () => {
            setResult(null);
            const r = await previewTrackingAction(fd);
            setRows(r.rows);
            setMatches(r.matches);
          })
        }
        className="mt-2 grid gap-2 text-sm"
      >
        <input type="file" name="file" accept=".csv,.xlsx,.txt" aria-label={labels.file} className="text-xs" data-testid="tracking-file" />
        <textarea name="text" rows={4} placeholder={labels.pastePlaceholder} aria-label={labels.paste} className="rounded-md border border-stone-300 p-2 font-mono text-xs" data-testid="tracking-text" />
        <button type="submit" disabled={pending} className="h-9 w-fit rounded-md border border-stone-300 px-3 font-medium hover:bg-stone-50" data-testid="tracking-preview">
          {labels.preview}
        </button>
      </form>
      {matches && (
        <div className="mt-3">
          <table className="w-full text-left text-xs" data-testid="tracking-matches">
            <thead className="text-stone-500">
              <tr>
                <th className="py-1 pr-2">#</th>
                <th className="pr-2">{labels.ref}</th>
                <th className="pr-2">{labels.order}</th>
                <th className="pr-2">{labels.customer}</th>
                <th className="pr-2">{labels.trackingNumber}</th>
                <th className="pr-2">{labels.carrier}</th>
                <th>{labels.result}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {matches.map((m) => (
                <tr key={m.line} data-match={m.error ? "error" : "ok"}>
                  <td className="py-1 pr-2 text-stone-400">{m.line}</td>
                  <td className="pr-2 font-mono">{m.ref}</td>
                  <td className="pr-2 font-mono">{m.orderNumber ?? "—"}</td>
                  <td className="pr-2">{m.customer ?? "—"}</td>
                  <td className="pr-2 font-mono">{m.trackingNumber}</td>
                  <td className="pr-2">{m.carrier ?? "—"}</td>
                  <td className={m.error ? "text-red-600" : "text-green-700"}>{m.error ? labels.errors[m.error] : m.delivered ? `✓ ${labels.delivered}` : `📦 ${labels.shipped}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            disabled={pending || ok.length === 0}
            onClick={() =>
              start(async () => {
                const r = await applyTrackingAction(rows!.filter((_, i) => !matches[i]?.error));
                setResult(labels.applied.replace("{shipped}", String(r.shipped)).replace("{delivered}", String(r.delivered)));
                setMatches(null);
                setRows(null);
                router.refresh();
              })
            }
            className="mt-2 h-9 rounded-md bg-orange-700 px-3 text-sm font-medium text-white disabled:opacity-40"
            data-testid="tracking-apply"
          >
            {labels.apply.replace("{n}", String(ok.length))}
          </button>
        </div>
      )}
      {result && (
        <p role="status" className="mt-2 text-sm text-green-700" data-testid="tracking-result">
          {result}
        </p>
      )}
    </details>
  );
}
