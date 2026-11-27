"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { CallDirection, Disposition } from "@prisma/client";
import { completeCallAction } from "@/modules/calls/actions";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/format";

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
  disposition: Record<Disposition, string>;
  errors: Record<string, string>;
};

const tone: Partial<Record<Disposition, string>> = {
  SUCCESS: "bg-green-600 text-white hover:bg-green-700",
  RESOLVED: "bg-green-600 text-white hover:bg-green-700",
  DO_NOT_CALL: "border border-red-300 bg-white text-red-700 hover:bg-red-50",
};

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
    <section className="mb-6 rounded-lg border-2 border-blue-300 bg-blue-50 p-4" data-testid="active-call" aria-label={labels.active}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="rounded bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">
          {call.direction === "INBOUND" ? labels.inbound : labels.outbound}
        </span>
        <span className="font-semibold">{call.contactName ?? labels.unknownContact}</span>
        <span className="font-mono text-sm">{call.display}</span>
        <span className="font-mono text-sm text-blue-700" aria-live="off">
          {formatDuration(elapsed)}
        </span>
        {call.contactId && (
          <Link href={`/contacts/${call.contactId}`} className="text-sm text-blue-700 underline">
            {labels.openContact}
          </Link>
        )}
        <Link href={`/tickets/new?callId=${call.id}`} className="text-sm text-blue-700 underline" data-testid="ticket-from-call">
          + {labels.fromCall}
        </Link>
      </div>
      <div className="mb-3 grid gap-3 md:grid-cols-[1fr_auto]">
        <label className="text-sm">
          <span className="mb-1 block text-slate-600">{labels.note}</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-slate-300 bg-white p-2 text-sm"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-slate-600">{labels.callbackAt}</span>
          <input
            type="datetime-local"
            value={callbackAt}
            onChange={(e) => setCallbackAt(e.target.value)}
            className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          />
        </label>
      </div>
      <p className="mb-2 text-xs text-slate-600">{labels.resultHint}</p>
      <div className="flex flex-wrap gap-2">
        {dispositions.map((d) => (
          <Button key={d} type="button" variant={tone[d] ? "ghost" : "outline"} className={tone[d]} disabled={pending} onClick={() => finish(d)}>
            {labels.disposition[d]}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
