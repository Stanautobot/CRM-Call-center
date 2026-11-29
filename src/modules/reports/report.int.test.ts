import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact, importedCall } from "@/test/db";
import { setAgentStatus } from "@/modules/calls/service";
import { buildReport } from "./report";
import { berlinMidnight } from "./period";

/**
 * Durchgespielter Arbeitstag (30.11.2026, Berliner Zeit) — erwartete Werte von Hand berechnet:
 * Anna: 08:00 verfügbar … 12:00 offline (4 h produktiv)
 *   09:00 ausgehend 120 s, Erfolg, 30 s Nachbearbeitung
 *   09:10 ausgehend nicht erreicht (0 s), 10 s Nachbearbeitung
 *   09:20 eingehend Müller 300 s, gelöst, 60 s Nachbearbeitung
 * Boris: 08:00 verfügbar … 10:00 Pause … 10:30 verfügbar … 12:00 offline (3,5 h produktiv)
 *   10:40 eingehend Müller (Wiederanruf!) 200 s, gelöst, 40 s Nachbearbeitung
 */
describe("Bericht gegen durchgespielten Tag (DB)", () => {
  const day = "2026-11-30";
  const at = (hhmm: string, plusSec = 0) => new Date(berlinMidnight(day).getTime() + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) * 60_000 + plusSec * 1000);

  beforeEach(async () => {
    await resetDb();
    const anna = (await makeAgent("Anna", "101")).id;
    const boris = (await makeAgent("Boris", "102")).id;
    await makeContact("+493514000137", { lastName: "Müller" });

    const call = async (agent: string, dir: "INBOUND" | "OUTBOUND", num: string, start: string, talk: number, d: "SUCCESS" | "NO_ANSWER" | "RESOLVED", wrap: number) => {
      // Anrufe kommen aus dem Fonial-Journal (nicht aus der Oberfläche)
      const e164 = num.startsWith("0171") ? `+49${num.replace(/\D/g, "").slice(1)}` : "+493514000137";
      const talked = d !== "NO_ANSWER";
      await importedCall({ agentId: agent, e164, direction: dir, startedAt: at(start), talkSec: talked ? talk : 0, disposition: d, wrapUpSec: wrap });
    };

    await setAgentStatus(anna, "AVAILABLE", at("08:00"));
    await setAgentStatus(boris, "AVAILABLE", at("08:00"));
    await call(anna, "OUTBOUND", "0171 2345678", "09:00", 120, "SUCCESS", 30);
    await call(anna, "OUTBOUND", "0171 2345679", "09:10", 15, "NO_ANSWER", 10);
    await call(anna, "INBOUND", "0351 4000137", "09:20", 300, "RESOLVED", 60);
    await setAgentStatus(boris, "PAUSE", at("10:00"));
    await setAgentStatus(boris, "AVAILABLE", at("10:30"));
    await call(boris, "INBOUND", "0351 4000137", "10:40", 200, "RESOLVED", 40);
    await setAgentStatus(anna, "OFFLINE", at("12:00"));
    await setAgentStatus(boris, "OFFLINE", at("12:00"));
    await prisma.ticket.create({ data: { subject: "x", priority: "P1", status: "OPEN", category: "BILLING", createdAt: at("09:21"), slaDueAt: at("13:21") } });
  });

  it("liefert exakt die von Hand berechneten Werte", async () => {
    const r = await buildReport({ from: berlinMidnight(day), to: berlinMidnight("2026-12-01") }, at("18:00"));

    // Eingehend: 2 bearbeitet, 0 verpasst; AHT (360 + 240) / 2 = 300 s; FCR 1/2 (Müller rief um 10:40 wieder an)
    expect(r.inbound).toMatchObject({ total: 2, handled: 2, missed: 0, missedRate: 0, ahtSec: 300, fcrRate: 0.5 });
    // Ausgehend: 2 Versuche, 1 erreicht, 1 Erfolg; produktiv 4 h + 3,5 h = 7,5 h → 2 / 7,5 Anrufe/Std.
    expect(r.outbound).toMatchObject({ attempts: 2, reached: 1, success: 1, contactRate: 0.5, conversionRate: 1 });
    expect(r.outbound.callsPerHour).toBeCloseTo(2 / 7.5);

    const anna = r.agents.find((a) => a.name === "Anna")!;
    expect(anna).toMatchObject({ inboundHandled: 1, outboundAttempts: 2, reached: 1, success: 1, productiveSec: 4 * 3600 });
    expect(anna.callsPerHour).toBe(0.5);
    expect(anna.ahtSec).toBe((150 + 360) / 2); // erreichte Anrufe: 120+30 und 300+60
    const boris = r.agents.find((a) => a.name === "Boris")!;
    expect(boris).toMatchObject({ inboundHandled: 1, outboundAttempts: 0, productiveSec: 3.5 * 3600, ahtSec: 240 });

    expect(r.tickets).toMatchObject({ open: 1, overdue: 1, created: 1 });
  });

  it("anderer Tag → keine Anrufe", async () => {
    const r = await buildReport({ from: berlinMidnight("2026-12-01"), to: berlinMidnight("2026-12-02") }, at("18:00"));
    expect(r.inbound.total + r.outbound.attempts).toBe(0);
  });
});
