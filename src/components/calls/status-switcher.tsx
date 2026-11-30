"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AgentStatus } from "@prisma/client";
import { setStatusAction } from "@/modules/calls/actions";
import { cn } from "@/lib/cn";

const OPTIONS: AgentStatus[] = ["AVAILABLE", "PAUSE", "OFFLINE"];
const active: Record<AgentStatus, string> = {
  AVAILABLE: "bg-green-600 text-white",
  ON_CALL: "bg-orange-600 text-white",
  WRAP_UP: "bg-amber-500 text-white",
  PAUSE: "bg-stone-600 text-white",
  OFFLINE: "bg-stone-400 text-white",
};

export function StatusSwitcher({
  status,
  labels,
}: {
  status: AgentStatus;
  labels: { label: string; ready: string; status: Record<AgentStatus, string> };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (s: AgentStatus) =>
    start(async () => {
      await setStatusAction(s);
      router.refresh();
    });

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={labels.label}>
      {OPTIONS.map((s) => (
        <button
          key={s}
          type="button"
          disabled={pending}
          aria-pressed={status === s}
          onClick={() => set(s)}
          className={cn(
            "rounded px-3 py-1.5 text-sm",
            status === s ? active[s] : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50",
          )}
        >
          {labels.status[s]}
        </button>
      ))}
    </div>
  );
}
