import { describe, it, expect } from "vitest";
import { slaState } from "./sla";

const H = 3600_000;
const created = new Date("2026-11-27T08:00:00Z");

describe("slaState", () => {
  const due = new Date(created.getTime() + 24 * H); // Fenster 24 h → Warnung ab 4,8 h Rest
  it("ok", () => expect(slaState({ status: "OPEN", slaDueAt: due, createdAt: created }, new Date(created.getTime() + H))).toBe("ok"));
  it("bald fällig", () =>
    expect(slaState({ status: "OPEN", slaDueAt: due, createdAt: created }, new Date(due.getTime() - 4 * H))).toBe("warning"));
  it("überfällig", () =>
    expect(slaState({ status: "PENDING", slaDueAt: due, createdAt: created }, new Date(due.getTime() + 1))).toBe("overdue"));
  it("gelöst zählt nie als überfällig", () =>
    expect(slaState({ status: "RESOLVED", slaDueAt: due, createdAt: created }, new Date(due.getTime() + 99 * H))).toBe("done"));
  it("kurzes Fenster: Warnung mindestens 1 h vorher", () => {
    const d = new Date(created.getTime() + 4 * H); // P1
    expect(slaState({ status: "NEW", slaDueAt: d, createdAt: created }, new Date(d.getTime() - 50 * 60_000))).toBe("warning");
  });
  it("ohne SLA", () => expect(slaState({ status: "OPEN", slaDueAt: null, createdAt: created })).toBe("none"));
});
