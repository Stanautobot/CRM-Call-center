import { describe, it, expect } from "vitest";
import { inboundMetrics, outboundMetrics, productiveSeconds, ticketMetrics, type CallRow } from "./metrics";

const T = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 30, h, m));
const call = (o: Partial<CallRow>): CallRow => ({
  direction: "INBOUND", agentId: "a1", e164: "+491", startedAt: T(9), durationSec: 0, wrapUpSec: 0, disposition: "RESOLVED", ...o,
});

describe("Eingehend: AHT, FCR, verpasst — von Hand nachgerechnet", () => {
  const calls = [
    call({ e164: "+49A", startedAt: T(9), durationSec: 300, wrapUpSec: 60 }),    // 360 s, Nummer ruft um 11 Uhr wieder an → kein FCR
    call({ e164: "+49B", startedAt: T(10), durationSec: 120, wrapUpSec: 30 }),   // 150 s, FCR
    call({ e164: "+49A", startedAt: T(11), durationSec: 200, wrapUpSec: 40 }),   // 240 s, FCR (kein weiterer Anruf)
    call({ e164: "+49C", startedAt: T(12), agentId: null, disposition: "NO_ANSWER", durationSec: 0 }), // verpasst
  ];
  const m = inboundMetrics(calls);
  it("Zählungen", () => expect(m).toMatchObject({ total: 4, handled: 3, missed: 1 }));
  it("verpasst = 1/4", () => expect(m.missedRate).toBe(0.25));
  it("AHT = (360 + 150 + 240) / 3 = 250 s", () => expect(m.ahtSec).toBe(250));
  it("FCR = 2/3", () => expect(m.fcrRate).toBeCloseTo(2 / 3));
  it("Wiederanruf nach Periodenende (innerhalb 7 Tagen) zählt für FCR", () => {
    const later = [call({ e164: "+49B", startedAt: new Date(T(10).getTime() + 3 * 24 * 3600_000) })];
    expect(inboundMetrics(calls, later).fcrRate).toBeCloseTo(1 / 3);
  });
  it("Wiederanruf nach mehr als 7 Tagen zählt nicht", () => {
    const later = [call({ e164: "+49B", startedAt: new Date(T(10).getTime() + 8 * 24 * 3600_000) })];
    expect(inboundMetrics(calls, later).fcrRate).toBeCloseTo(2 / 3);
  });
  it("keine Daten → null statt 0 % (wird als „—“ angezeigt)", () => {
    expect(inboundMetrics([])).toMatchObject({ total: 0, missedRate: null, ahtSec: null, fcrRate: null });
  });
});

describe("Ausgehend: Erreichbarkeit, Konversion, Anrufe/Std.", () => {
  const o = (d: CallRow["disposition"]) => call({ direction: "OUTBOUND", disposition: d, durationSec: 100, wrapUpSec: 20 });
  const calls = [o("SUCCESS"), o("NOT_INTERESTED"), o("NO_ANSWER"), o("BUSY"), o("VOICEMAIL"), o("CALLBACK"), o("WRONG_NUMBER"), o("SUCCESS")];
  const m = outboundMetrics(calls, 2 * 3600);
  it("8 Versuche, 4 erreicht, 2 Erfolge", () => expect(m).toMatchObject({ attempts: 8, reached: 4, success: 2 }));
  it("Erreichbarkeit 50 %, Konversion 50 %, 4 Anrufe/Std. bei 2 Produktivstunden", () => {
    expect(m.contactRate).toBe(0.5);
    expect(m.conversionRate).toBe(0.5);
    expect(m.callsPerHour).toBe(4);
  });
});

describe("Produktivzeit", () => {
  it("nur verfügbar/Gespräch/Nachbearbeitung, auf Zeitraum begrenzt, offener Eintrag bis jetzt", () => {
    const logs = [
      { userId: "a1", status: "AVAILABLE" as const, startedAt: T(7), endedAt: T(9) },   // nur 08–09 im Zeitraum → 1 h
      { userId: "a1", status: "PAUSE" as const, startedAt: T(9), endedAt: T(10) },      // zählt nicht
      { userId: "a1", status: "ON_CALL" as const, startedAt: T(10), endedAt: null },     // 10–10:30 (jetzt) → 0,5 h
      { userId: "a2", status: "OFFLINE" as const, startedAt: T(8), endedAt: null },
    ];
    const p = productiveSeconds(logs, T(8), T(18), T(10, 30));
    expect(p.get("a1")).toBe(1.5 * 3600);
    expect(p.has("a2")).toBe(false);
  });
});

describe("Tickets", () => {
  const from = T(0), to = T(23), now = T(20);
  const t = (o: Partial<Parameters<typeof ticketMetrics>[0][number]>) => ({
    status: "OPEN" as const, priority: "P3" as const, category: "BILLING", createdAt: T(8), resolvedAt: null, slaDueAt: T(22), ...o,
  });
  const m = ticketMetrics(
    [
      t({ priority: "P1", slaDueAt: T(12) }), // offen, überfällig
      t({ priority: "P1" }), // offen
      t({ status: "RESOLVED", resolvedAt: T(10), slaDueAt: T(12), category: "TECHNICAL" }), // SLA ok, 2 h
      t({ status: "CLOSED", resolvedAt: T(14), slaDueAt: T(12), category: "TECHNICAL" }), // SLA verfehlt, 6 h
      t({ status: "RESOLVED", createdAt: new Date(T(8).getTime() - 86400_000), resolvedAt: T(9), slaDueAt: T(10) }), // gestern 08:00 erstellt → 25 h
    ],
    from, to, now,
  );
  it("offen nach Priorität und überfällig", () => {
    expect(m.open).toBe(2);
    expect(m.openByPriority.find((p) => p.priority === "P1")?.count).toBe(2);
    expect(m.overdue).toBe(1);
  });
  it("erstellt 4, gelöst 3, SLA 2/3, Ø Lösungszeit (2 h + 6 h + 25 h) / 3 = 11 h", () => {
    expect(m).toMatchObject({ created: 4, resolved: 3 });
    expect(m.slaMetRate).toBeCloseTo(2 / 3);
    expect(m.avgResolutionSec).toBe(11 * 3600);
  });
  it("Top-Kategorien nach Anzahl", () => {
    expect(m.topCategories).toEqual([{ category: "BILLING", count: 2 }, { category: "TECHNICAL", count: 2 }]);
  });
});
