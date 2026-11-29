import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setLeadStatus } from "@/modules/leads/status";
import { closeCallForLead, startCall } from "./service";

/** Ablauf wie in der Server-Action der Lead-Tabelle: erst Anruf schließen, dann Status setzen. */
async function pickStatus(agentId: string, contactId: string, status: Parameters<typeof setLeadStatus>[2], callbackAt?: Date) {
  await closeCallForLead(agentId, contactId, status, callbackAt);
  return setLeadStatus(agentId, contactId, status, { callbackAt });
}

describe("Status in der Lead-Tabelle schließt den laufenden Anruf (DB)", () => {
  let agentId: string;
  let contactId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
    contactId = (await makeContact("+493514000137", { consent: true })).id;
  });

  it("„Bestellung“ → Anruf SUCCESS, Agent sofort verfügbar, ein Statuswechsel in der Historie", async () => {
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    await pickStatus(agentId, contactId, "WON");
    expect(await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } })).toMatchObject({ state: "COMPLETED", disposition: "SUCCESS" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).status).toBe("AVAILABLE");
    const changes = await prisma.activity.findMany({ where: { contactId, type: "STATUS_CHANGE" } });
    expect(changes.map((c) => (c.data as { to: string }).to)).toEqual(["WON"]);
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).lastContactAt).not.toBeNull();
  });

  it("„Interessiert“ → Anruf CONNECTED, Lead bleibt „Interessiert“ (wird nicht überschrieben)", async () => {
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    await pickStatus(agentId, contactId, "INTERESTED");
    expect((await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } })).disposition).toBe("CONNECTED");
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).leadStatus).toBe("INTERESTED");
  });

  it("„Rückruf“ → genau eine Aufgabe; neuer Termin ersetzt alten; Kampagne bekommt Termin", async () => {
    const campaign = await prisma.campaign.create({ data: { name: "K", status: "ACTIVE", entries: { create: [{ contactId }] } } });
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND", campaignId: campaign.id });
    if (!r.ok) throw new Error(r.error);
    const at = new Date("2030-01-15T09:30:00Z");
    await pickStatus(agentId, contactId, "CALLBACK", at);
    const open = await prisma.task.findMany({ where: { contactId, status: "OPEN" } });
    expect(open.map((t) => t.dueAt)).toEqual([at]);
    expect(await prisma.campaignEntry.findFirstOrThrow({ where: { campaignId: campaign.id } })).toMatchObject({ status: "CALLBACK", nextAttemptAt: at });
    // neuer Termin ohne Anruf → alter erledigt
    const at2 = new Date("2030-01-16T09:30:00Z");
    await pickStatus(agentId, contactId, "CALLBACK", at2);
    expect((await prisma.task.findMany({ where: { contactId, status: "OPEN" } })).map((t) => t.dueAt)).toEqual([at2]);
  });

  it("Statuswechsel weg von „Rückruf“ erledigt die Rückruf-Erinnerung", async () => {
    await setLeadStatus(agentId, contactId, "CALLBACK", { callbackAt: new Date("2026-11-27T05:00:00Z") });
    expect(await prisma.task.count({ where: { contactId, status: "OPEN" } })).toBe(1);
    await setLeadStatus(agentId, contactId, "WON");
    expect(await prisma.task.count({ where: { contactId, status: "OPEN" } })).toBe(0);
  });

  it("ohne laufenden Anruf nur Statuswechsel; fremder Anruf eines anderen Agenten bleibt offen", async () => {
    const other = await makeAgent("Other", "102");
    const r = await startCall({ agentId: other.id, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    expect(await closeCallForLead(agentId, contactId, "WON")).toBeNull();
    expect((await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } })).state).toBe("IN_PROGRESS");
  });

  it("„Nicht anrufen“ → Anruf DO_NOT_CALL, Nummer auf Sperrliste", async () => {
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    await pickStatus(agentId, contactId, "DO_NOT_CALL");
    expect((await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } })).disposition).toBe("DO_NOT_CALL");
    expect(await prisma.doNotCall.count({ where: { e164: "+493514000137" } })).toBe(1);
  });
});
