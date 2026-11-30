"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LeadStatus } from "@prisma/client";
import { setLeadStatusAction } from "@/modules/leads/status-actions";
import { cn } from "@/lib/cn";

/** gleiche Reihenfolge wie LEAD_PIPELINE / LEAD_CLOSED (Fachlogik) */
const PIPELINE: LeadStatus[] = ["NO_ANSWER", "CALLBACK", "INTERESTED", "EMAIL_SENT", "OFFER_SENT", "INVOICE_SENT", "WON"];
const CLOSED: LeadStatus[] = ["NOT_INTERESTED", "WRONG_NUMBER", "DO_NOT_CALL"];
const MANUAL: LeadStatus[] = [...PIPELINE, ...CLOSED];

/** Vorschlag für den Termin: morgen 10:00 (Ortszeit) im Format von datetime-local */
function tomorrow10() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const tone: Partial<Record<LeadStatus, string>> = {
  NEW: "text-sky-800",
  OFFER_SENT: "text-sky-800",
  INVOICE_SENT: "text-indigo-700 font-medium",
  INTERESTED: "text-green-700",
  CALLBACK: "text-amber-700 font-medium",
  WON: "border-green-500 bg-green-50 text-green-800 font-semibold",
  NOT_INTERESTED: "text-slate-500",
  WRONG_NUMBER: "text-slate-500",
  DO_NOT_CALL: "text-red-700",
};

/** Status-Dropdown in der Lead-Tabelle. Rückruf fragt nach Termin, „Nicht anrufen“ nach Bestätigung. */
export function LeadStatusSelect({
  contactId,
  status,
  options,
  labels,
  pickResult,
  disabled,
  allowWon,
}: {
  /** „Bestellung“ setzt nur die bestätigte Zahlung bzw. der Administrator */
  allowWon?: boolean;
  disabled?: boolean;
  /** Kampagnen-Modus: Auswahl = Ergebnis des Gesprächs; jeder Status wählbar, auch der bisherige */
  pickResult?: boolean;
  contactId: string;
  status: LeadStatus;
  options: LeadStatus[];
  labels: {
    status: string;
    callbackAt: string;
    ok: string;
    confirmDnc: string;
    pickResult?: string;
    changeTermin?: string;
    groups?: { pipeline: string; closed: string };
    names: Record<LeadStatus, string>;
  };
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

  function onChange(next: LeadStatus) {
    if (next === status && !pickResult) return;
    if (next === "CALLBACK") {
      setAt(tomorrow10());
      return setAskCallback(true);
    }
    if (next === "DO_NOT_CALL" && !window.confirm(labels.confirmDnc)) return;
    save(next);
  }

  // leere Liste = alle manuell setzbaren Status
  const all = (options.length ? options : MANUAL).filter((s) => allowWon || s !== "WON");
  const list = all.includes(status) || pickResult ? all : [status, ...all];
  return (
    <span className="inline-flex flex-col gap-1">
      <select
        value={askCallback ? "CALLBACK" : pickResult ? "" : status}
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
        {/* zwei Gruppen: Verkaufszyklus (bis „Bestellung“) und Ausgeschieden */}
        {[list.filter((s) => !CLOSED.includes(s)), list.filter((s) => CLOSED.includes(s))].map((group, gi) =>
          group.length === 0 ? null : (
            <optgroup key={gi} label={gi === 0 ? (labels.groups?.pipeline ?? "") : (labels.groups?.closed ?? "")}>
              {group.map((s) => (
                <option key={s} value={s} className={s === "WON" ? "bg-green-50 font-semibold text-green-800" : undefined}>
                  {labels.names[s]}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
      {status === "CALLBACK" && !askCallback && !disabled && (
        <button
          type="button"
          onClick={() => {
            setAt(tomorrow10());
            setAskCallback(true);
          }}
          className="w-fit text-[11px] text-amber-700 underline"
          data-testid="termin-change"
        >
          ⏰ {labels.changeTermin ?? "…"}
        </button>
      )}
      {askCallback && (
        <span className="flex items-center gap-1">
          <input
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            aria-label={labels.callbackAt}
            className="h-8 rounded-md border border-slate-300 px-1 text-xs"
            data-testid="termin-at"
          />
          <button type="button" onClick={() => save("CALLBACK", at)} disabled={pending || !at} className="h-8 rounded-md bg-slate-900 px-2 text-xs text-white disabled:opacity-40" data-testid="termin-save">
            {labels.ok}
          </button>
          <button type="button" onClick={() => setAskCallback(false)} className="h-8 px-1 text-xs text-slate-500" aria-label="×">
            ×
          </button>
        </span>
      )}
    </span>
  );
}
