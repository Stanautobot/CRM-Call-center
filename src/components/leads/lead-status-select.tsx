"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LeadStatus } from "@prisma/client";
import { setLeadStatusAction } from "@/modules/leads/status-actions";
import { CALLBACK_STATUS, CLOSED_STATUSES, MANUAL_STATUSES } from "@/modules/leads/status-order";
import { cn } from "@/lib/cn";

const tone: Partial<Record<LeadStatus, string>> = {
  NEW: "text-sky-800",
  OFFER_SENT: "text-sky-800",
  INVOICE_SENT: "text-indigo-700 font-medium",
  INTERESTED: "text-green-700",
  MEETING_SCHEDULED: "text-amber-700 font-medium",
  WON: "border-green-500 bg-green-50 text-green-800 font-semibold",
  NOT_INTERESTED: "text-slate-500",
  WRONG_NUMBER: "text-slate-500",
  DO_NOT_CALL: "text-red-700",
};

/** Wert für <input type="datetime-local"> in Ortszeit (YYYY-MM-DDTHH:mm). */
function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Vorschlag: morgen 10:00 */
function defaultCallback() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return d;
}

/**
 * Status-Dropdown in der Lead-Tabelle. „Termin“ fragt nach Datum und Uhrzeit des Rückrufs
 * (auch später änderbar über ⏰), „Nicht anrufen“ nach Bestätigung.
 */
export function LeadStatusSelect({
  contactId,
  status,
  options,
  labels,
  pickResult,
  disabled,
  allowWon,
  callbackDue,
  callbackDueText,
  callbackOverdue,
}: {
  /** „Bestellung“ setzt nur die bestätigte Zahlung bzw. der Administrator */
  allowWon?: boolean;
  disabled?: boolean;
  /** Kampagnen-Modus: Auswahl = Ergebnis des Gesprächs; jeder Status wählbar, auch der bisherige */
  pickResult?: boolean;
  contactId: string;
  status: LeadStatus;
  options: LeadStatus[];
  /** nächster offener Rückruf (ISO) — wird unter dem Status angezeigt und lässt sich ändern */
  callbackDue?: string | null;
  /** fertig formatiert (Server, Zeitzone Europe/Berlin) — vermeidet Abweichungen beim Hydratisieren */
  callbackDueText?: string | null;
  callbackOverdue?: boolean;
  labels: { status: string; callbackAt: string; ok: string; confirmDnc: string; pickResult?: string; names: Record<LeadStatus, string> };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [askCallback, setAskCallback] = useState(false);
  const [at, setAt] = useState("");

  function save(next: LeadStatus, callbackAt?: string) {
    start(async () => {
      await setLeadStatusAction({ contactId, status: next, callbackAt: callbackAt ? new Date(callbackAt).toISOString() : null });
      setAskCallback(false);
      router.refresh();
    });
  }

  function openCallback() {
    setAt(localInput(callbackDue ? new Date(callbackDue) : defaultCallback()));
    setAskCallback(true);
  }

  function onChange(next: LeadStatus) {
    if (next === CALLBACK_STATUS) return openCallback();
    if (next === status && !pickResult) return;
    if (next === "DO_NOT_CALL" && !window.confirm(labels.confirmDnc)) return;
    save(next);
  }

  // leere Liste = alle manuell setzbaren Status
  const all = (options.length ? options : MANUAL_STATUSES).filter((s) => allowWon || s !== "WON");
  const list = all.includes(status) || pickResult ? all : [status, ...all];
  const flow = list.filter((s) => !CLOSED_STATUSES.includes(s));
  const closed = list.filter((s) => CLOSED_STATUSES.includes(s));
  const opt = (s: LeadStatus) => (
    <option key={s} value={s} className={s === "WON" ? "bg-green-50 font-semibold text-green-800" : undefined}>
      {labels.names[s]}
    </option>
  );

  return (
    <span className="inline-flex flex-col gap-1">
      <select
        value={askCallback ? CALLBACK_STATUS : pickResult ? "" : status}
        onChange={(e) => onChange(e.target.value as LeadStatus)}
        disabled={pending || disabled}
        aria-label={labels.status}
        className={cn("h-8 w-40 rounded-md border border-slate-300 bg-white px-2 text-sm", tone[status])}
        data-testid="lead-status"
      >
        {pickResult && (
          <option value="" disabled>
            {labels.pickResult ?? "—"}
          </option>
        )}
        {flow.map(opt)}
        {closed.length > 0 && <option disabled>──────────</option>}
        {closed.map(opt)}
      </select>
      {callbackDue && !askCallback && (
        <button
          type="button"
          onClick={openCallback}
          disabled={pending || disabled}
          title={labels.callbackAt}
          className={cn("w-fit text-left text-xs hover:underline", callbackOverdue ? "font-medium text-red-600" : "text-slate-500")}
          data-testid="callback-due"
        >
          ⏰ {callbackDueText}
        </button>
      )}
      {askCallback && (
        <span className="flex flex-col gap-1 rounded-md border border-amber-300 bg-amber-50 p-1.5" data-testid="callback-picker">
          <span className="text-xs font-medium text-amber-800">{labels.callbackAt}</span>
          <input
            type="datetime-local"
            value={at}
            min={localInput(new Date())}
            onChange={(e) => setAt(e.target.value)}
            aria-label={labels.callbackAt}
            className="h-8 rounded-md border border-slate-300 bg-white px-1 text-xs"
            data-testid="callback-at"
            autoFocus
          />
          <span className="flex gap-1">
            <button
              type="button"
              onClick={() => save(CALLBACK_STATUS, at)}
              disabled={pending || !at}
              className="h-7 flex-1 rounded-md bg-slate-900 px-2 text-xs text-white disabled:opacity-50"
              data-testid="callback-save"
            >
              {labels.ok}
            </button>
            <button type="button" onClick={() => setAskCallback(false)} className="h-7 px-2 text-xs text-slate-500" aria-label="×">
              ×
            </button>
          </span>
        </span>
      )}
    </span>
  );
}
