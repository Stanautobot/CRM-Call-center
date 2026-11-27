import { describe, it, expect } from "vitest";
import { isBlocked, recordFailure, resetFailures } from "./rate-limit";

describe("Login-Begrenzung", () => {
  it("5 Fehlversuche in 15 min sperren, danach wieder frei", () => {
    const k = ["email:x@y.de"];
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordFailure(k, t0 + i);
    expect(isBlocked(k, t0 + 10)).toBe(false);
    recordFailure(k, t0 + 5);
    expect(isBlocked(k, t0 + 10)).toBe(true);
    expect(isBlocked(k, t0 + 16 * 60_000)).toBe(false);
    recordFailure(k, t0 + 20 * 60_000);
    resetFailures(k);
    expect(isBlocked(k, t0 + 20 * 60_000)).toBe(false);
  });
});
