import { describe, it, expect } from "vitest";
import { berlinMidnight, berlinToday, resolvePeriod } from "./period";

describe("Zeitraum (Europe/Berlin)", () => {
  it("Mitternacht Berlin in UTC, Winter- und Sommerzeit", () => {
    expect(berlinMidnight("2026-11-30").toISOString()).toBe("2026-11-29T23:00:00.000Z");
    expect(berlinMidnight("2026-07-01").toISOString()).toBe("2026-06-30T22:00:00.000Z");
    expect(berlinMidnight("2026-03-29").toISOString()).toBe("2026-03-28T23:00:00.000Z"); // Umstellungstag
  });
  it("heute in Berlin (kurz nach Mitternacht schon neuer Tag)", () => {
    expect(berlinToday(new Date("2026-11-29T23:30:00Z"))).toBe("2026-11-30");
  });
  it("7 Tage inklusive heute, Ende exklusiv", () => {
    const p = resolvePeriod({ period: "7d" }, new Date("2026-11-30T10:00:00Z"));
    expect([p.fromDate, p.toDate]).toEqual(["2026-11-24", "2026-11-30"]);
    expect(p.to.toISOString()).toBe("2026-11-30T23:00:00.000Z");
  });
  it("eigener Zeitraum; ungültige Werte → Standard", () => {
    expect(resolvePeriod({ period: "custom", from: "2026-11-01", to: "2026-11-15" }).fromDate).toBe("2026-11-01");
    expect(resolvePeriod({ period: "quatsch" }, new Date("2026-11-30T10:00:00Z")).key).toBe("7d");
  });
});
