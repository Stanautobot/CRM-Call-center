import { describe, it, expect } from "vitest";
import { addBusinessDays, slaDueAt } from "./sla";

describe("SLA", () => {
  const fri = new Date("2026-11-27T10:00:00"); // Freitag
  it("P1 = +4 Stunden", () => {
    expect(slaDueAt("P1", fri).getTime() - fri.getTime()).toBe(4 * 3600_000);
  });
  it("Arbeitstage überspringen das Wochenende", () => {
    expect(addBusinessDays(fri, 1).getDay()).toBe(1); // Montag
    expect(slaDueAt("P2", fri).toDateString()).toBe(new Date("2026-11-30T10:00:00").toDateString());
    expect(slaDueAt("P4", fri).toDateString()).toBe(new Date("2026-12-04T10:00:00").toDateString());
  });
});
