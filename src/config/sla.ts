import type { Priority } from "@prisma/client";

/**
 * SLA je Priorität. Anpassbar ohne Code-Änderung im Rest der App.
 * unit "hours"        = Kalenderstunden
 * unit "businessDays" = Arbeitstage (Mo–Fr), Feiertage folgen später
 */
export const SLA_CONFIG: Record<Priority, { amount: number; unit: "hours" | "businessDays"; description: string }> = {
  P1: { amount: 4, unit: "hours", description: "Totalausfall / Geld / Sicherheit" },
  P2: { amount: 1, unit: "businessDays", description: "Kernfunktion defekt, kein Workaround" },
  P3: { amount: 3, unit: "businessDays", description: "Workaround vorhanden" },
  P4: { amount: 5, unit: "businessDays", description: "Frage / Wunsch" },
};

export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d;
}

export function slaDueAt(priority: Priority, createdAt: Date = new Date()): Date {
  const rule = SLA_CONFIG[priority];
  if (rule.unit === "hours") return new Date(createdAt.getTime() + rule.amount * 3600_000);
  return addBusinessDays(createdAt, rule.amount);
}
