import { cn } from "@/lib/cn";
import type { AgentStatus } from "@prisma/client";

const statusColors: Record<AgentStatus, string> = {
  AVAILABLE: "bg-green-100 text-green-800",
  ON_CALL: "bg-orange-100 text-orange-800",
  WRAP_UP: "bg-amber-100 text-amber-800",
  PAUSE: "bg-stone-200 text-stone-700",
  OFFLINE: "bg-stone-100 text-stone-500",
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
