import type { SlaState } from "@/modules/tickets/sla";
import { Badge } from "@/components/ui/badge";

const colors: Record<SlaState, string> = {
  ok: "bg-green-100 text-green-800",
  warning: "bg-amber-100 text-amber-800",
  overdue: "bg-red-600 text-white",
  done: "bg-slate-100 text-slate-500",
  none: "bg-slate-100 text-slate-500",
};

export function SlaBadge({ state, label, due }: { state: SlaState; label: string; due?: string }) {
  return (
    <Badge className={colors[state]}>
      <span data-sla={state}>
        {label}
        {due && state !== "done" ? ` · ${due}` : ""}
      </span>
    </Badge>
  );
}

const prio: Record<string, string> = {
  P1: "bg-red-100 text-red-800",
  P2: "bg-orange-100 text-orange-800",
  P3: "bg-sky-100 text-sky-800",
  P4: "bg-slate-100 text-slate-700",
};

export function PriorityBadge({ priority }: { priority: string }) {
  return <Badge className={prio[priority]}>{priority}</Badge>;
}

/** Zeilenhintergrund in Listen */
export const slaRowClass: Record<SlaState, string> = {
  ok: "",
  warning: "bg-amber-50",
  overdue: "bg-red-50",
  done: "text-slate-400",
  none: "",
};
