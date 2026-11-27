"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { startCallAction } from "@/modules/calls/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Hit = { id: string; name: string; company: string | null; phones: { e164: string; dnc: boolean }[] };
export type InboundLabels = {
  title: string;
  numberLabel: string;
  placeholder: string;
  accept: string;
  acceptUnknown: string;
  noMatch: string;
  createContact: string;
  dnc: string;
  errors: Record<string, string>;
};

/** Eingehender Anruf (Stufe 0): Agent tippt die im Zoiper angezeigte Nummer ein → sofortige Kontaktsuche. */
export function InboundLookup({ labels, disabled }: { labels: InboundLabels; disabled?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (q.trim().length < 3) {
      setHits(null);
      return;
    }
    const ctrl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const r = await fetch(`/api/contacts/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) setHits(await r.json());
      } catch {
        /* abgebrochen */
      }
    }, 200);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q]);

  function accept(contactId: string | null) {
    setError(null);
    start(async () => {
      const res = await startCallAction({ number: q, direction: "INBOUND", contactId });
      if (!res.ok) {
        setError(labels.errors[res.error] ?? res.error);
        return;
      }
      setQ("");
      setHits(null);
      router.refresh();
    });
  }

  return (
    <div>
      <Label htmlFor="inbound-number">{labels.numberLabel}</Label>
      <Input
        id="inbound-number"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={labels.placeholder}
        inputMode="tel"
        autoComplete="off"
        className="mt-1"
        disabled={disabled}
      />
      {hits && (
        <ul className="mt-3 divide-y text-sm" data-testid="inbound-hits">
          {hits.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <Link href={`/contacts/${h.id}`} className="font-medium hover:underline">
                  {h.name}
                </Link>
                {h.company && <span className="text-slate-500"> · {h.company}</span>}
                <span className="block font-mono text-xs text-slate-500">
                  {h.phones.map((p) => p.e164 + (p.dnc ? ` (${labels.dnc})` : "")).join(", ")}
                </span>
              </span>
              <Button type="button" disabled={pending || disabled} onClick={() => accept(h.id)}>
                {labels.accept}
              </Button>
            </li>
          ))}
          {hits.length === 0 && (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-slate-500">{labels.noMatch}</span>
              <span className="flex gap-2">
                <Link href={`/contacts/new?phone=${encodeURIComponent(q)}&source=INBOUND_CALL`} className="text-sm underline">
                  {labels.createContact}
                </Link>
                <Button type="button" variant="outline" disabled={pending || disabled} onClick={() => accept(null)}>
                  {labels.acceptUnknown}
                </Button>
              </span>
            </li>
          )}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
