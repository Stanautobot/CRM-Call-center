import { describe, it, expect } from "vitest";
import { isBlocked, recordFailure, resetFailures } from "./rate-limit";

describe("Login-Begrenzung", () => {
  it("5 Fehlversuche je E-Mail sperren, nach 15 min wieder frei, Erfolg setzt zurück", () => {
    const k = { email: "x@y.de", ip: "10.0.0.1" };
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordFailure(k, t0 + i);
    expect(isBlocked(k, t0 + 10)).toBe(false);
    recordFailure(k, t0 + 5);
    expect(isBlocked(k, t0 + 10)).toBe(true);
    expect(isBlocked({ email: "andere@y.de", ip: "10.0.0.1" }, t0 + 10)).toBe(false); // Kollegen gleiche IP nicht betroffen
    expect(isBlocked(k, t0 + 16 * 60_000)).toBe(false);
    recordFailure(k, t0 + 20 * 60_000);
    resetFailures(k);
    expect(isBlocked(k, t0 + 20 * 60_000)).toBe(false);
  });
  it("IP: erst ab 20 Fehlversuchen; unbekannte IP wird nie gesperrt", () => {
    const t0 = 5_000_000;
    for (let i = 0; i < 20; i++) recordFailure({ email: `u${i}@y.de`, ip: "10.0.0.9" }, t0);
    expect(isBlocked({ email: "neu@y.de", ip: "10.0.0.9" }, t0)).toBe(true);
    for (let i = 0; i < 30; i++) recordFailure({ email: `v${i}@y.de`, ip: "unknown" }, t0);
    expect(isBlocked({ email: "neu2@y.de", ip: "unknown" }, t0)).toBe(false);
  });
});
