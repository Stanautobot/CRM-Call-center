"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { NewLeadDialog, type NewLeadLabels } from "@/components/leads/new-lead-dialog";
import { Input, Label } from "@/components/ui/input";

type Hit = { id: string; customerNo: number; name: string; company: string | null; phones: { e164: string; dnc: boolean }[] };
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
  newLead: NewLeadLabels;
};

/** Eingehender Anruf (im Zoiper): Nummer eintippen → Lead suchen → Karte in „Leads“ öffnen; unbekannt → „Neuer Lead“ mit vorausgefüllter Nummer. */
export function InboundLookup({ labels }: { labels: InboundLabels }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [creating, setCreating] = useState(false);
  const leadHref = (h: Hit) => `/agent/leads?q=${h.customerNo}&open=${h.id}`;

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
                <Link href={leadHref(h)} className="font-medium hover:underline">
                  {h.name}
                </Link>
                {h.company && <span className="text-slate-500"> · {h.company}</span>}
                <span className="block font-mono text-xs text-slate-500">
                  {h.phones.map((p) => p.e164 + (p.dnc ? ` (${labels.dnc})` : "")).join(", ")}
                </span>
              </span>
              <Link href={leadHref(h)} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700" data-testid="inbound-open">
                {labels.accept}
              </Link>
            </li>
          ))}
          {hits.length === 0 && (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-slate-500">{labels.noMatch}</span>
              <button type="button" onClick={() => setCreating(true)} className="text-sm font-medium underline" data-testid="inbound-new-lead">
                + {labels.createContact}
              </button>
            </li>
          )}
        </ul>
      )}
      {creating && <NewLeadDialog labels={labels.newLead} phone={q} source="INBOUND_CALL" onClose={() => setCreating(false)} />}
    </div>
  );
}
