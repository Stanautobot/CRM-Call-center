"use client";

import { useState, useTransition } from "react";
import { zadarmaCallsAction, zadarmaCheckAction } from "@/modules/telephony/zadarma-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type L = {
  title: string;
  off: string;
  sandbox: string;
  live: string;
  hintOff: string;
  hintSandbox: string;
  check: string;
  balance: string;
  sips: string;
  calls: string;
  noCalls: string;
  time: string;
  from: string;
  to: string;
  result: string;
  duration: string;
  lead: string;
  error: string;
  dispositions: Record<string, string>;
};
type Check = Awaited<ReturnType<typeof zadarmaCheckAction>>;
type Calls = Awaited<ReturnType<typeof zadarmaCallsAction>>;

/** Administrator: Zadarma-Anbindung prüfen (Testmodus = nur lesen). */
export function ZadarmaPanel({ mode, labels, locale }: { mode: "OFF" | "SANDBOX" | "LIVE"; labels: L; locale: string }) {
  const [check, setCheck] = useState<Check | null>(null);
  const [calls, setCalls] = useState<Calls | null>(null);
  const [pending, start] = useTransition();
  const money = (v: number, c: string) => new Intl.NumberFormat(locale, { style: "currency", currency: c || "EUR" }).format(v);
  const dur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <section className="mt-8 rounded-lg border border-stone-200 bg-white p-4" data-testid="zadarma">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">☎️ {labels.title}</h2>
        <span
          className={cn("rounded-full px-2 py-0.5 text-xs font-medium", mode === "OFF" ? "bg-stone-100 text-stone-500" : mode === "SANDBOX" ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-800")}
          data-testid="zadarma-mode"
        >
          {mode === "OFF" ? labels.off : mode === "SANDBOX" ? labels.sandbox : labels.live}
        </span>
      </div>
      <p className="mt-1 text-xs text-stone-500">{mode === "OFF" ? labels.hintOff : labels.hintSandbox}</p>
      {mode !== "OFF" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={pending} data-testid="zadarma-check" onClick={() => start(async () => setCheck(await zadarmaCheckAction()))}>
            {labels.check}
          </Button>
          <Button type="button" variant="outline" disabled={pending} data-testid="zadarma-calls" onClick={() => start(async () => setCalls(await zadarmaCallsAction()))}>
            {labels.calls}
          </Button>
        </div>
      )}
      {check && (
        <div className="mt-3 text-sm" data-testid="zadarma-check-result">
          {check.ok ? (
            <p className="text-green-800">
              ✓ {labels.balance}: <strong>{money(check.balance, check.currency)}</strong> · {labels.sips}: {check.sips.map((s) => `${s.id} (${s.name})`).join(", ") || "—"}
            </p>
          ) : (
            <p className="text-red-600">
              {labels.error}: {check.error}
            </p>
          )}
        </div>
      )}
      {calls && (
        <div className="mt-3 text-sm" data-testid="zadarma-calls-result">
          {!calls.ok ? (
            <p className="text-red-600">
              {labels.error}: {calls.error}
            </p>
          ) : calls.calls.length === 0 ? (
            <p className="text-stone-500">{labels.noCalls}</p>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white text-stone-500">
                  <tr>
                    <th className="py-1 pr-2">{labels.time}</th>
                    <th className="pr-2">SIP</th>
                    <th className="pr-2">{labels.from}</th>
                    <th className="pr-2">{labels.to}</th>
                    <th className="pr-2">{labels.result}</th>
                    <th className="pr-2 text-right">{labels.duration}</th>
                    <th>{labels.lead}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {calls.calls.map((c) => (
                    <tr key={c.id}>
                      <td className="whitespace-nowrap py-1 pr-2">{c.at}</td>
                      <td className="pr-2 font-mono">{c.sip}</td>
                      <td className="pr-2 font-mono">{c.from}</td>
                      <td className="pr-2 font-mono">{c.to}</td>
                      <td className={cn("pr-2", c.disposition === "answered" ? "text-green-700" : "text-stone-600")}>{c.disposition ? (labels.dispositions[c.disposition] ?? c.disposition) : "—"}</td>
                      <td className="pr-2 text-right tabular-nums">{dur(c.seconds)}</td>
                      <td>
                        {c.lead ? (
                          <a className="hover:underline" href={`/agent/leads?q=${c.lead.customerNo}&open=${c.lead.id}`}>
                            #{c.lead.customerNo} {c.lead.name}
                            {c.lead.owner ? <span className="text-stone-400"> · {c.lead.owner}</span> : null}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
