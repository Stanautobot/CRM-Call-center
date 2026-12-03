import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { dial } from "@/modules/calls/service";
import { leadCounts, listLeads, setLeadStatus } from "./status";

describe("Lead-Status (DB)", () => {
  let agentId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
  });

  it("„Anrufen“ legt keinen Anruf an, ändert weder Lead- noch Agentenstatus, vermerkt „Anruf gestartet“", async () => {
    const c = await makeContact("+493514000137", { consent: true });
    const now = new Date("2026-11-30T10:00:00Z");
    const r = await dial({ agentId, number: "0351 4000137", now });
    expect(r).toMatchObject({ ok: true, data: { e164: "+493514000137", contactId: c.id, dialLink: "tel:+493514000137" } });
    expect(await prisma.call.count()).toBe(0);
    expect(await prisma.contact.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ leadStatus: "NEW", lastActionAt: null });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).status).not.toBe("ON_CALL");
    const a = await prisma.activity.findFirstOrThrow({ where: { contactId: c.id } });
    expect(a).toMatchObject({ type: "CALL_STARTED", userId: agentId, createdAt: now, data: { e164: "+493514000137" } });
  });

  it("„Anrufen“: Sperrliste und ungültige Nummer serverseitig abgelehnt, nichts vermerkt", async () => {
    const c = await makeContact("+493514000137");
    await prisma.doNotCall.create({ data: { e164: "+493514000137" } });
    expect(await dial({ agentId, number: "0351 4000137" })).toMatchObject({ ok: false, error: "DO_NOT_CALL" });
    expect(await dial({ agentId, number: "123" })).toMatchObject({ ok: false, error: "INVALID_NUMBER" });
    expect(await prisma.activity.count({ where: { contactId: c.id } })).toBe(0);
  });

  it("unbekannte Nummer: Link für Zoiper, aber kein Verlaufseintrag", async () => {
    const r = await dial({ agentId, number: "0171 2345678" });
    expect(r).toMatchObject({ ok: true, data: { contactId: null } });
    expect(await prisma.activity.count()).toBe(0);
  });

  it("manuell: DO_NOT_CALL → alle Nummern auf Sperrliste; „Termin“ → Rückruf-Aufgabe zum gewählten Zeitpunkt beim Betreuer", async () => {
    const owner = await makeAgent("Owner", "105");
    const c = await makeContact("+493514000137", { consent: true });
    await prisma.phone.create({ data: { e164: "+491701112223", contactId: c.id } });
    await prisma.contact.update({ where: { id: c.id }, data: { ownerId: owner.id } });

    const at = new Date("2026-12-01T09:00:00Z");
    expect(await setLeadStatus(agentId, c.id, "MEETING_SCHEDULED", { callbackAt: at })).toEqual({ ok: true });
    expect(await setLeadStatus(agentId, c.id, "CALLBACK", { callbackAt: at })).toEqual({ ok: false, error: "INVALID" }); // „Rückruf“ gibt es nicht mehr
    expect(await prisma.task.findFirst({ where: { contactId: c.id } })).toMatchObject({ assigneeId: owner.id, dueAt: at, type: "CALLBACK" });

    await setLeadStatus(agentId, c.id, "DO_NOT_CALL");
    expect((await prisma.doNotCall.findMany()).map((d) => d.e164).sort()).toEqual(["+491701112223", "+493514000137"]);
    expect(await prisma.auditLog.count({ where: { action: "lead_status", entityId: c.id } })).toBe(2);
    const hist = await prisma.activity.findMany({ where: { contactId: c.id, type: "STATUS_CHANGE" }, orderBy: { createdAt: "asc" } });
    expect(hist.map((h) => (h.data as { to: string }).to)).toEqual(["MEETING_SCHEDULED", "DO_NOT_CALL"]);
    expect(await setLeadStatus(agentId, c.id, "NEW")).toEqual({ ok: false, error: "INVALID" });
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
