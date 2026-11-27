"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AgentStatus } from "@prisma/client";
import { setStatusAction } from "@/modules/calls/actions";
import { cn } from "@/lib/cn";

const OPTIONS: AgentStatus[] = ["AVAILABLE", "PAUSE", "OFFLINE"];
const active: Record<AgentStatus, string> = {
  AVAILABLE: "bg-green-600 text-white",
  ON_CALL: "bg-blue-600 text-white",
  WRAP_UP: "bg-amber-500 text-white",
  PAUSE: "bg-slate-600 text-white",
  OFFLINE: "bg-slate-400 text-white",
};

export function StatusSwitcher({
  status,
  hasActiveCall,
  labels,
}: {
  status: AgentStatus;
  hasActiveCall: boolean;
  labels: { label: string; ready: string; status: Record<AgentStatus, string> };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (s: AgentStatus) =>
    start(async () => {
      await setStatusAction(s);
      router.refresh();
    });

  // Status ON_CALL ohne laufenden Anruf (z. B. Browser geschlossen) darf zurückgesetzt werden.
  if (hasActiveCall) {
    return <span className={cn("rounded px-3 py-1.5 text-sm font-medium", active.ON_CALL)}>{labels.status.ON_CALL}</span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={labels.label}>
      {(status === "WRAP_UP" || status === "ON_CALL") && (
        <>
          <span className={cn("rounded px-3 py-1.5 text-sm font-medium", active[status])}>{labels.status[status]}</span>
          <button
            type="button"
            disabled={pending}
            onClick={() => set("AVAILABLE")}
            className="rounded bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
          >
            {labels.ready}
          </button>
        </>
      )}
      {OPTIONS.map((s) => (
        <button
          key={s}
          type="button"
          disabled={pending}
          aria-pressed={status === s}
          onClick={() => set(s)}
          className={cn(
            "rounded px-3 py-1.5 text-sm",
            status === s ? active[s] : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
          )}
        >
          {labels.status[s]}
        </button>
      ))}
    </div>
  );
}
