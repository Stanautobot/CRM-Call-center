import { describe, it, expect } from "vitest";
import { berlinClock, checkEntry, inCallWindow, type EntryInput } from "./eligibility";

const NOW = new Date("2026-11-30T10:00:00Z"); // Montag, 11:00 in Berlin (Winterzeit)
const consent = [{ type: "CALLS" as const, status: "GRANTED" as const, grantedAt: new Date("2026-01-01") }];

function entry(over: Partial<EntryInput> = {}, contact: Partial<EntryInput["contact"]> = {}): EntryInput {
  return {
    status: "PENDING",
    attempts: 0,
    nextAttemptAt: null,
    lockedById: null,
    lockedAt: null,
    ...over,
    contact: { deletedAt: null, isB2C: true, consents: consent, phones: [{ e164: "+493511111111", isPrimary: true }], ...contact },
  };
}
const camp = { maxAttempts: 3 };

describe("checkEntry — rechtliche Ausschlüsse haben Vorrang", () => {
  it("normaler Kontakt mit Einwilligung ist wählbar", () => {
    expect(checkEntry(entry(), new Set(), camp, NOW)).toEqual({ ok: true, e164: "+493511111111" });
  });

  it("Nummer auf Sperrliste wird NIE ausgegeben — egal welcher Status", () => {
    for (const status of ["PENDING", "CALLBACK"] as const) {
      expect(checkEntry(entry({ status }), new Set(["+493511111111"]), camp, NOW)).toEqual({ ok: false, exclude: "DO_NOT_CALL" });
    }
  });

  it("Sperrliste greift auch, wenn nur die Zweitnummer gesperrt ist", () => {
    const e = entry({}, { phones: [{ e164: "+493511111111", isPrimary: true }, { e164: "+491511111111", isPrimary: false }] });
    expect(checkEntry(e, new Set(["+491511111111"]), camp, NOW)).toMatchObject({ exclude: "DO_NOT_CALL" });
  });

  it("B2C ohne Einwilligung wird NIE ausgegeben — auch nicht als vereinbarter Rückruf", () => {
    expect(checkEntry(entry({}, { consents: [] }), new Set(), camp, NOW)).toMatchObject({ exclude: "NO_CONSENT" });
    expect(checkEntry(entry({ status: "CALLBACK" }, { consents: [] }), new Set(), camp, NOW)).toMatchObject({ exclude: "NO_CONSENT" });
  });

  it("widerrufene Einwilligung zählt als keine", () => {
    const revoked = [...consent, { type: "CALLS" as const, status: "REVOKED" as const, grantedAt: new Date("2026-06-01") }];
    expect(checkEntry(entry({}, { consents: revoked }), new Set(), camp, NOW)).toMatchObject({ exclude: "NO_CONSENT" });
  });

  it("B2B ohne ausdrückliche Einwilligung ist erlaubt", () => {
    expect(checkEntry(entry({}, { isB2C: false, consents: [] }), new Set(), camp, NOW).ok).toBe(true);
  });

  it("gelöschter Kontakt / keine Nummer", () => {
    expect(checkEntry(entry({}, { deletedAt: NOW }), new Set(), camp, NOW)).toMatchObject({ exclude: "DELETED" });
    expect(checkEntry(entry({}, { phones: [] }), new Set(), camp, NOW)).toMatchObject({ exclude: "NO_PHONE" });
  });
});

describe("checkEntry — Versuche, Intervall, Sperre", () => {
  it("Max. Versuche erreicht", () => {
    expect(checkEntry(entry({ attempts: 3 }), new Set(), camp, NOW)).toMatchObject({ wait: "MAX_ATTEMPTS" });
  });
  it("vereinbarter Rückruf zählt nicht gegen das Limit", () => {
    expect(checkEntry(entry({ status: "CALLBACK", attempts: 3 }), new Set(), camp, NOW).ok).toBe(true);
  });
  it("nächster Versuch liegt in der Zukunft", () => {
    expect(checkEntry(entry({ nextAttemptAt: new Date(NOW.getTime() + 60_000) }), new Set(), camp, NOW)).toMatchObject({ wait: "NOT_YET" });
  });
  it("abgeschlossene Einträge", () => {
    for (const status of ["DONE", "FAILED", "EXCLUDED", "IN_PROGRESS"] as const)
      expect(checkEntry(entry({ status }), new Set(), camp, NOW)).toMatchObject({ wait: "STATUS" });
  });
  it("von anderem Agenten gesperrt; abgelaufene Sperre gilt nicht", () => {
    const locked = entry({ lockedById: "a2", lockedAt: new Date(NOW.getTime() - 60_000) });
    expect(checkEntry(locked, new Set(), camp, NOW, "a1")).toMatchObject({ wait: "LOCKED" });
    expect(checkEntry(locked, new Set(), camp, NOW, "a2").ok).toBe(true);
    const stale = entry({ lockedById: "a2", lockedAt: new Date(NOW.getTime() - 20 * 60_000) });
    expect(checkEntry(stale, new Set(), camp, NOW, "a1").ok).toBe(true);
  });
});

describe("Anrufzeitfenster (Europe/Berlin)", () => {
  const c = { status: "ACTIVE" as const, callWindowStart: "09:00", callWindowEnd: "20:00", callDays: [1, 2, 3, 4, 5], maxAttempts: 3 };
  it("berlinClock berücksichtigt Sommer-/Winterzeit", () => {
    expect(berlinClock(new Date("2026-11-30T10:00:00Z"))).toEqual({ weekday: 1, minutes: 11 * 60 });
    expect(berlinClock(new Date("2026-07-01T10:00:00Z"))).toEqual({ weekday: 3, minutes: 12 * 60 });
  });
  it("innerhalb / außerhalb", () => {
    expect(inCallWindow(c, NOW)).toBe(true);
    expect(inCallWindow(c, new Date("2026-11-30T07:59:00Z"))).toBe(false); // 08:59
    expect(inCallWindow(c, new Date("2026-11-30T19:00:00Z"))).toBe(false); // 20:00 → Ende exklusiv
    expect(inCallWindow(c, new Date("2026-11-28T10:00:00Z"))).toBe(false); // Samstag
  });
  it("Kampagne pausiert oder außerhalb Laufzeit", () => {
    expect(inCallWindow({ ...c, status: "PAUSED" }, NOW)).toBe(false);
    expect(inCallWindow({ ...c, endsAt: new Date("2026-11-29T00:00:00Z") }, NOW)).toBe(false);
  });
});
