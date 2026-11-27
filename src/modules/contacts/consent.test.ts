import { describe, it, expect } from "vitest";
import { hasConsent, marketingCallAllowed } from "./consent";

const d = (s: string) => new Date(s);

describe("Einwilligung", () => {
  it("ohne Einwilligung kein B2C-Werbeanruf", () => {
    expect(marketingCallAllowed({ isB2C: true, consents: [] })).toBe(false);
  });
  it("erteilt → erlaubt", () => {
    expect(marketingCallAllowed({ isB2C: true, consents: [{ type: "CALLS", status: "GRANTED", grantedAt: d("2026-01-01") }] })).toBe(true);
  });
  it("späterer Widerruf zählt", () => {
    const consents = [
      { type: "CALLS" as const, status: "GRANTED" as const, grantedAt: d("2026-01-01") },
      { type: "CALLS" as const, status: "REVOKED" as const, grantedAt: d("2026-02-01") },
    ];
    expect(hasConsent(consents)).toBe(false);
  });
  it("andere Typen zählen nicht", () => {
    expect(hasConsent([{ type: "MARKETING", status: "GRANTED", grantedAt: d("2026-01-01") }], "CALLS")).toBe(false);
  });
  it("B2B erlaubt", () => {
    expect(marketingCallAllowed({ isB2C: false, consents: [] })).toBe(true);
  });
});
