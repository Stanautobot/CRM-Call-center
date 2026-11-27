import { cn } from "@/lib/cn";
import type { AgentStatus } from "@prisma/client";

const statusColors: Record<AgentStatus, string> = {
  AVAILABLE: "bg-green-100 text-green-800",
  ON_CALL: "bg-blue-100 text-blue-800",
  WRAP_UP: "bg-amber-100 text-amber-800",
  PAUSE: "bg-slate-200 text-slate-700",
  OFFLINE: "bg-slate-100 text-slate-500",
};

export function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", className)}>
      {children}
    </span>
  );
}

export function StatusBadge({ status, label }: { status: AgentStatus; label: string }) {
  return <Badge className={statusColors[status]}>{label}</Badge>;
}
