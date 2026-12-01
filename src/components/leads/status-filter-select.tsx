"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/cn";

export type StatusOption = { value: string; label: string; count: number };

/** Statusfilter als Auswahlliste: Verkaufszyklus, darunter „Ausgeschieden“. Wechsel = Navigation. */
export function StatusFilterSelect({
  current,
  all,
  pipeline,
  closed,
  labels,
  hiddenCurrent,
}: {
  current: string;
  all: StatusOption;
  pipeline: StatusOption[];
  closed: StatusOption[];
  labels: { status: string; pipeline: string; closed: string };
  /** Status, der rechts gefiltert wird (Bestellung): in der Liste nur als Anzeige. */
  hiddenCurrent?: StatusOption;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const text = (o: StatusOption) => `${o.label} (${o.count})`;
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{labels.status}</span>
      <select
        data-testid="status-filter"
        value={current}
        aria-busy={pending || undefined}
        onChange={(e) => {
          const v = e.target.value;
          start(() => router.push(v ? `/agent/leads?status=${v}` : "/agent/leads"));
        }}
        className={cn(
          "h-9 min-w-[15rem] rounded-lg border border-stone-300 bg-white pl-3 pr-8 font-medium text-stone-800 shadow-sm",
          "focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-200",
          pending && "opacity-60",
        )}
      >
        <option value="">{text(all)}</option>
        <optgroup label={labels.pipeline}>
          {pipeline.map((o) => (
            <option key={o.value} value={o.value} data-status-filter={o.value}>
              {text(o)}
            </option>
          ))}
        </optgroup>
        <optgroup label={labels.closed} data-testid="closed-filter">
          {closed.map((o) => (
            <option key={o.value} value={o.value} data-status-filter={o.value}>
              {text(o)}
            </option>
          ))}
        </optgroup>
        {hiddenCurrent && (
          <option value={hiddenCurrent.value} hidden>
            {text(hiddenCurrent)}
          </option>
        )}
      </select>
    </label>
  );
}
