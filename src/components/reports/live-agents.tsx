"use client";

import { useEffect, useState } from "react";
import type { LiveAgent } from "@/modules/agents/live";
import { formatDuration } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/cn";

const tone: Record<LiveAgent["status"], string> = {
  AVAILABLE: "border-l-green-500",
  ON_CALL: "border-l-orange-600",
  WRAP_UP: "border-l-amber-500",
  PAUSE: "border-l-stone-500",
  OFFLINE: "border-l-stone-300",
};
const dot: Record<LiveAgent["status"], string> = {
  AVAILABLE: "bg-green-500",
  ON_CALL: "bg-orange-600",
  WRAP_UP: "bg-amber-500",
  PAUSE: "bg-stone-500",
  OFFLINE: "bg-stone-300",
};

/** Live-Status per Server-Sent Events; Dauer zählt im Browser sekündlich hoch. */
export function LiveAgents({
  initial,
  labels,
}: {
  initial: LiveAgent[];
  labels: { title: string; liveOn: string; liveReconnect: string; onCallWith: string; unknown: string; status: Record<LiveAgent["status"], string> };
}) {
  const [agents, setAgents] = useState(initial);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const es = new EventSource("/api/live/agents");
    es.addEventListener("agents", (e) => {
      setAgents(JSON.parse((e as MessageEvent).data));
      setConnected(true);
    });
    es.onerror = () => setConnected(false);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      es.close();
      clearInterval(tick);
    };
  }, []);

  const counts = agents.reduce<Record<string, number>>((m, a) => ((m[a.status] = (m[a.status] ?? 0) + 1), m), {});

  return (
    <section aria-label={labels.title} className="rounded-lg border border-stone-200 bg-white p-4">
      <header className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{labels.title}</h2>
        <span className={cn("flex items-center gap-1 text-xs", connected ? "text-green-700" : "text-stone-400")} data-testid="live-indicator">
          <span className={cn("h-2 w-2 rounded-full", connected ? "animate-pulse bg-green-500" : "bg-stone-300")} />
          {connected ? labels.liveOn : labels.liveReconnect}
        </span>
        <span className="ml-auto flex flex-wrap gap-3 text-xs text-stone-600">
          {(Object.keys(labels.status) as LiveAgent["status"][]).map((s) => (
            <span key={s} className="flex items-center gap-1">
              <span className={cn("h-2 w-2 rounded-full", dot[s])} />
              {labels.status[s]}: <strong data-testid={`live-count-${s}`}>{counts[s] ?? 0}</strong>
            </span>
          ))}
        </span>
      </header>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5" data-testid="live-agents">
        {agents.map((a) => (
          <li key={a.id} className={cn("rounded-md border border-l-4 border-stone-200 p-2 text-sm", tone[a.status])} data-status={a.status}>
            <p className="font-medium">
              {a.name} <span className="text-xs font-normal text-stone-400">{a.extension}</span>
            </p>
            <p className="flex items-center justify-between text-xs">
              <span>{labels.status[a.status]}</span>
              <span className="font-mono text-stone-500">{formatDuration(Math.max(0, Math.round((now - new Date(a.statusSince).getTime()) / 1000)))}</span>
            </p>
            {a.call && (
              <p className="mt-1 truncate text-xs text-orange-700">
                {a.call.direction === "INBOUND" ? "↙" : "↗"} {labels.onCallWith.replace("{who}", a.call.contact ?? labels.unknown)} ·{" "}
                <span className="font-mono">{formatPhone(a.call.e164)}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
