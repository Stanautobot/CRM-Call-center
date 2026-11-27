import type { TicketStatus } from "@prisma/client";
import { SLA_WARNING_MIN_MS, SLA_WARNING_SHARE } from "@/config/tickets";

export type SlaState = "ok" | "warning" | "overdue" | "done" | "none";

export const CLOSED_STATUSES: TicketStatus[] = ["RESOLVED", "CLOSED"];

/** Ampel für SLA: erledigt / überfällig / bald fällig / ok. */
export function slaState(t: { status: TicketStatus; slaDueAt: Date | null; createdAt: Date }, now: Date = new Date()): SlaState {
  if (CLOSED_STATUSES.includes(t.status)) return "done";
  if (!t.slaDueAt) return "none";
  const left = t.slaDueAt.getTime() - now.getTime();
  if (left < 0) return "overdue";
  const window = t.slaDueAt.getTime() - t.createdAt.getTime();
  const threshold = Math.max(window * SLA_WARNING_SHARE, SLA_WARNING_MIN_MS);
  return left <= threshold ? "warning" : "ok";
}
