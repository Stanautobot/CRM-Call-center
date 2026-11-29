"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { CallDirection, Disposition } from "@prisma/client";
import { completeCallAction } from "@/modules/calls/actions";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/cn";

export type ActiveCallLabels = {
  active: string;
  inbound: string;
  outbound: string;
  unknownContact: string;
  note: string;
  callbackAt: string;
  resultHint: string;
  openContact: string;
  fromCall: string;
  more: string;
  tableHint: string;
  disposition: Record<Disposition, string>;
  errors: Record<string, string>;
};

const tone: Partial<Record<Disposition, string>> = {
  SUCCESS: "border-green-600 bg-green-600 text-white hover:bg-green-700",
  RESOLVED: "border-green-600 bg-green-600 text-white hover:bg-green-700",
  DO_NOT_CALL: "border-red-300 bg-white text-red-700 hover:bg-red-50",
};

/**
 * Laufender Anruf als kompakte Leiste. Abschluss per Ergebnis-Knopf — oder in der Lead-Tabelle über den Status
 * (dann schließt der Server den Anruf selbst ab). Notiz und Rückruftermin nur bei Bedarf aufklappen.
 */
export function ActiveCallPanel({
  call,
  dispositions,
  labels,
}: {
  call: { id: string; direction: CallDirection; display: string; startedAt: string; contactId: string | null; contactName: string | null };
  dispositions: Disposition[];
  labels: ActiveCallLabels;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [callbackAt, setCallbackAt] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const t0 = new Date(call.startedAt).getTime();
    const tick = () => setElapsed(Math.max(0, Math.round((Date.now() - t0) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [call.startedAt]);

  function finish(disposition: Disposition) {
    setError(null);
    start(async () => {
      const res = await completeCallAction({
        callId: call.id,
        disposition,
        note,
        // datetime-local ist Ortszeit des Browsers → als ISO an den Server
        callbackAt: callbackAt ? new Date(callbackAt).toISOString() : null,
      });
      if (!res.ok) setError(labels.errors[res.error] ?? res.error);
      router.refresh();
    });
  }

  return (
    <section
      className="mb-4 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm"
      data-testid="active-call"
      aria-label={labels.active}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex items-center gap-2">
          <span className="h-2 w-2 animate-pulse rounded-full bg-blue-600" aria-hidden="true" />
          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-xs font-semibold text-white">
            {call.direction === "INBOUND" ? labels.inbound : labels.outbound}
          </span>
          {call.contactId ? (
            <Link href={`/contacts/${call.contactId}`} className="font-semibold hover:underline" title={labels.openContact}>
              {call.contactName ?? labels.unknownContact}
            </Link>
          ) : (
            <span className="font-semibold">{call.contactName ?? labels.unknownContact}</span>
          )}
          <span className="font-mono text-xs">{call.display}</span>
          <span className="font-mono text-xs text-blue-700" aria-live="off">
            {formatDuration(elapsed)}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-1" role="group" aria-label={labels.resultHint}>
          {dispositions.map((d) => (
            <button
              key={d}
              type="button"
              disabled={pending}
              onClick={() => finish(d)}
              className={cn(
                "h-7 rounded-md border px-2 text-xs font-medium disabled:opacity-50",
                // Grundfarbe nur ohne eigene Farbe — sonst überdeckt bg-white z. B. das Grün (weiße Schrift auf Weiß)
                tone[d] ?? "border-slate-300 bg-white hover:bg-slate-50",
              )}
            >
              {labels.disposition[d]}
            </button>
          ))}
        </span>
        <span className="ml-auto flex items-center gap-3 text-xs">
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-blue-700 underline" data-testid="call-more">
            ✎ {labels.more}
          </button>
          <Link href={`/tickets/new?callId=${call.id}`} className="text-blue-700 underline" data-testid="ticket-from-call">
            + {labels.fromCall}
          </Link>
        </span>
      </div>
      {open && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="min-w-[16rem] flex-1">
            <span className="block text-xs text-slate-600">{labels.note}</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} className="h-8 w-full rounded-md border border-slate-300 bg-white px-2" />
          </label>
          <label>
            <span className="block text-xs text-slate-600">{labels.callbackAt}</span>
            <input type="datetime-local" value={callbackAt} onChange={(e) => setCallbackAt(e.target.value)} className="h-8 rounded-md border border-slate-300 bg-white px-2" />
          </label>
        </div>
      )}
      {call.contactId && <p className="mt-1 text-[11px] text-slate-500">{labels.tableHint}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
