import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { completeCall, startCall } from "@/modules/calls/service";
import { contactLead, leadCounts, leadStatusForDisposition, listLeads, setLeadStatus } from "./status";

describe("Lead-Status (DB)", () => {
  let agentId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
  });

  it("Anrufergebnis setzt Status und letzten Kontakt; Support-Ergebnis lässt Status", async () => {
    const c = await makeContact("+493514000137", { consent: true });
    const now = new Date("2026-11-30T10:00:00Z");
    for (const [d, expected] of [["NO_ANSWER", "NO_ANSWER"], ["RESOLVED", "NO_ANSWER"], ["SUCCESS", "WON"]] as const) {
      const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND", now });
      if (!r.ok) throw new Error(r.error);
      await completeCall({ callId: r.data.callId, agentId, disposition: d, now });
      await prisma.user.update({ where: { id: agentId }, data: { status: "AVAILABLE" } });
      expect(await prisma.contact.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ leadStatus: expected, lastContactAt: now });
    }
    expect(leadStatusForDisposition("ESCALATED")).toBeNull();
  });

  it("manuell: DO_NOT_CALL → alle Nummern auf Sperrliste; CALLBACK → Aufgabe beim Betreuer", async () => {
    const owner = await makeAgent("Owner", "105");
    const c = await makeContact("+493514000137", { consent: true });
    await prisma.phone.create({ data: { e164: "+491701112223", contactId: c.id } });
    await prisma.contact.update({ where: { id: c.id }, data: { ownerId: owner.id } });

    const at = new Date("2026-12-01T09:00:00Z");
    expect(await setLeadStatus(agentId, c.id, "CALLBACK", { callbackAt: at })).toEqual({ ok: true });
    expect(await prisma.task.findFirst({ where: { contactId: c.id } })).toMatchObject({ assigneeId: owner.id, dueAt: at, type: "CALLBACK" });

    await setLeadStatus(agentId, c.id, "DO_NOT_CALL");
    expect((await prisma.doNotCall.findMany()).map((d) => d.e164).sort()).toEqual(["+491701112223", "+493514000137"]);
    expect(await prisma.auditLog.count({ where: { action: "lead_status", entityId: c.id } })).toBe(2);
    expect(await setLeadStatus(agentId, c.id, "NEW")).toEqual({ ok: false, error: "INVALID" });
  });

  it("E-Mail/SMS/WhatsApp: Sperrliste blockt Nachrichten, Einwilligung nötig oder bestätigt, E-Mail setzt EMAIL_SENT", async () => {
    const ok = await makeContact("+493514000137", { consent: true });
    await prisma.contact.update({ where: { id: ok.id }, data: { email: "a@example.de" } });
    expect(await contactLead(agentId, ok.id, "EMAIL")).toEqual({ ok: true, target: "a@example.de" });
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: ok.id } })).leadStatus).toBe("EMAIL_SENT");
    expect(await contactLead(agentId, ok.id, "WHATSAPP")).toEqual({ ok: true, target: "+493514000137" });

    const noConsent = await makeContact("+493514000138", { consent: false });
    expect(await contactLead(agentId, noConsent.id, "SMS")).toEqual({ ok: false, error: "NO_CONSENT" });
    expect((await contactLead(agentId, noConsent.id, "SMS", { confirmedWithoutConsent: true })).ok).toBe(true);

    await prisma.doNotCall.create({ data: { e164: "+493514000138" } });
    expect(await contactLead(agentId, noConsent.id, "WHATSAPP", { confirmedWithoutConsent: true })).toEqual({ ok: false, error: "DO_NOT_CALL" });
  });

  it("Zähler und Liste nur für eigene Leads; Seiten à 50", async () => {
    const other = await makeAgent("Other", "102");
    for (let i = 0; i < 55; i++) {
      const c = await makeContact(`+4935140${String(10000 + i)}`);
      await prisma.contact.update({ where: { id: c.id }, data: { ownerId: i < 52 ? agentId : other.id, leadStatus: i % 2 ? "NEW" : "NO_ANSWER" } });
    }
    expect(await leadCounts({ ownerId: agentId })).toEqual({ NEW: 26, NO_ANSWER: 26 });
    const page2 = await listLeads({ ownerId: agentId }, { page: 2 });
    expect(page2).toMatchObject({ total: 52, pages: 2, page: 2 });
    expect(page2.rows).toHaveLength(2);
    expect((await listLeads({}, { status: "NEW" })).total).toBe(27);
  });
});
