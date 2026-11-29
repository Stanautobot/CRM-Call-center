"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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

/** Eingehender Anruf (im Zoiper): Agent tippt die angezeigte Nummer ein → Kontaktsuche → Kundenkarte öffnen. Kein Anruf-Datensatz. */
export function InboundLookup({ labels }: { labels: InboundLabels }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);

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
              <Link href={`/contacts/${h.id}`} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700" data-testid="inbound-open">
                {labels.accept}
              </Link>
            </li>
          ))}
          {hits.length === 0 && (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-slate-500">{labels.noMatch}</span>
              <Link href={`/contacts/new?phone=${encodeURIComponent(q)}&source=INBOUND_CALL`} className="text-sm underline">
                {labels.createContact}
              </Link>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
