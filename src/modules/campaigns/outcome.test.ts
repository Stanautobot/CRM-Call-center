import { describe, it, expect } from "vitest";
import { entryAfterCall } from "./outcome";

const now = new Date("2026-11-30T10:00:00Z");
const c = { maxAttempts: 3, retryIntervalMin: 240 };

describe("entryAfterCall", () => {
  it("nicht erreicht → neuer Versuch nach Intervall", () => {
    expect(entryAfterCall("NO_ANSWER", { attempts: 0 }, c, now)).toEqual({
      status: "PENDING",
      attempts: 1,
      nextAttemptAt: new Date(now.getTime() + 240 * 60_000),
    });
  });
  it("letzter Versuch nicht erreicht → FAILED", () => {
    expect(entryAfterCall("BUSY", { attempts: 2 }, c, now)).toMatchObject({ status: "FAILED", attempts: 3 });
  });
  it("Rückruf: Termin übernommen, Versuche unverändert", () => {
    const at = new Date("2026-12-01T09:00:00Z");
    expect(entryAfterCall("CALLBACK", { attempts: 2 }, c, now, at)).toEqual({ status: "CALLBACK", attempts: 2, nextAttemptAt: at });
  });
  it("Erfolg / kein Interesse → DONE; falsche Nummer → FAILED; nicht mehr anrufen → EXCLUDED", () => {
    expect(entryAfterCall("SUCCESS", { attempts: 0 }, c, now).status).toBe("DONE");
    expect(entryAfterCall("NOT_INTERESTED", { attempts: 1 }, c, now).status).toBe("DONE");
    expect(entryAfterCall("WRONG_NUMBER", { attempts: 0 }, c, now).status).toBe("FAILED");
    expect(entryAfterCall("DO_NOT_CALL", { attempts: 0 }, c, now)).toMatchObject({ status: "EXCLUDED", excludedReason: "DO_NOT_CALL" });
  });
});
