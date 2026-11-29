"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LeadStatus } from "@prisma/client";
import { setLeadStatusAction } from "@/modules/leads/status-actions";
import { cn } from "@/lib/cn";

const MANUAL: LeadStatus[] = [
  "IN_PROGRESS",
  "NO_ANSWER",
  "CALLBACK",
  "INTERESTED",
  "MEETING_SCHEDULED",
  "OFFER_SENT",
  "EMAIL_SENT",
  "NOT_INTERESTED",
  "WRONG_NUMBER",
  "DO_NOT_CALL",
  "WON", // „Bestellung“ zuletzt
];

const tone: Partial<Record<LeadStatus, string>> = {
  NEW: "text-sky-800",
  IN_PROGRESS: "text-green-700",
  INTERESTED: "text-green-700",
  MEETING_SCHEDULED: "text-green-700",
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
  inCall,
}: {
  contactId: string;
  status: LeadStatus;
  options: LeadStatus[];
  labels: { status: string; callbackAt: string; ok: string; confirmDnc: string; callResult?: string; inCall?: string; names: Record<LeadStatus, string> };
  /** Agent telefoniert gerade (im Zoiper) mit diesem Lead: Auswahl = Ergebnis, auch derselbe Status wie vorher. */
  inCall?: boolean;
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
    if (next === status && !inCall) return;
    if (next === "CALLBACK") return setAskCallback(true);
    if (next === "DO_NOT_CALL" && !window.confirm(labels.confirmDnc)) return;
    save(next);
  }

  // leere Liste = alle manuell setzbaren Status
  const all = options.length ? options : MANUAL;
  const list = all.includes(status) || inCall ? all : [status, ...all];
  return (
    <span className="inline-flex flex-col gap-1">
      <select
        value={askCallback ? "CALLBACK" : inCall ? "" : status}
        onChange={(e) => onChange(e.target.value as LeadStatus)}
        disabled={pending}
        aria-label={labels.status}
        className={cn(
          "h-8 w-40 rounded-md border border-slate-300 bg-white px-2 text-sm",
          inCall && !askCallback ? "border-sky-600 font-medium text-sky-800 ring-2 ring-sky-500" : tone[status],
        )}
        title={inCall ? labels.inCall : undefined}
        data-testid="lead-status"
        data-in-call={inCall ? "1" : undefined}
      >
        {inCall && (
          <option value="" disabled>
            {labels.callResult ?? "📞"}
          </option>
        )}
        {list.map((s) => (
          <option key={s} value={s} className={s === "WON" ? "bg-green-50 font-semibold text-green-800" : undefined}>
            {s === "IN_PROGRESS" ? "★ " : ""}
            {labels.names[s]}
          </option>
        ))}
      </select>
      {askCallback && (
        <span className="flex items-center gap-1">
          <input
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            aria-label={labels.callbackAt}
            className="h-8 rounded-md border border-slate-300 px-1 text-xs"
          />
          <button type="button" onClick={() => save("CALLBACK", at)} disabled={pending} className="h-8 rounded-md bg-slate-900 px-2 text-xs text-white">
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
