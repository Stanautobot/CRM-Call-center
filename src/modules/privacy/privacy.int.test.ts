import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact, importedCall } from "@/test/db";
import { setAgentStatus } from "@/modules/calls/service";
import { addComment, createTicket } from "@/modules/tickets/service";
import { ANON_NUMBER, applyRetention, eraseContact, exportContact } from "./service";

describe("DSGVO: Auskunft, Löschung, Fristen (DB)", () => {
  let agentId: string;
  let contactId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
    contactId = (await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller", consent: true })).id;
    // Anruf aus dem (künftigen) Fonial-Journal + „Anruf gestartet“ im Verlauf
    await importedCall({ agentId, e164: "+493514000137", direction: "INBOUND", startedAt: new Date(), talkSec: 60, disposition: "RESOLVED", note: "Frau Müller wohnt jetzt in Leipzig" });
    await prisma.activity.create({ data: { contactId, userId: agentId, type: "CALL_STARTED", data: { e164: "+493514000137" }, createdAt: new Date(Date.now() - 60_000) } });
    await setAgentStatus(agentId, "AVAILABLE");
    await setAgentStatus(agentId, "PAUSE"); // abgeschlossener Statusverlauf (für Fristen)
    const t = await createTicket({ userId: agentId, subject: "Rechnung Müller", description: "IBAN DE…", priority: "P2", contactId });
    if (!t.ok) throw new Error();
    await addComment({ ticketId: t.data.id, userId: agentId, text: "Kundin Müller informiert" });
    await prisma.doNotCall.create({ data: { e164: "+493514000137", reason: "Widerspruch" } });
    await prisma.contact.update({ where: { id: contactId }, data: { street: "Hauptstr. 1", city: "Dresden", leadComment: "Frau Müller will Rückruf" } });
    await prisma.order.create({ data: { number: "B-9", orderedAt: new Date("2026-10-01"), contactId, productName: "Gas", amount: 99, status: "OVERDUE" } });
    await prisma.activity.create({ data: { contactId, userId: agentId, type: "MAHNUNG", delivery: "PREPARED", subject: "Zahlungserinnerung Müller", body: "Guten Tag Frau Müller" } });
  });

  it("Auskunft enthält alle Daten und wird protokolliert", async () => {
    const data = await exportContact(contactId, agentId);
    expect(data?.contact).toMatchObject({ firstName: "Anna", lastName: "Müller" });
    expect(data?.phones).toEqual([{ number: "+493514000137", label: null }]);
    expect(data?.consents).toHaveLength(1);
    expect(data?.calls[0]).toMatchObject({ note: "Frau Müller wohnt jetzt in Leipzig", result: "RESOLVED" });
    expect(data?.tickets[0].history.map((h) => h.type)).toEqual(["created", "comment"]);
    expect(data?.doNotCall).toHaveLength(1);
    expect(data?.contact.address).toMatchObject({ street: "Hauptstr. 1", city: "Dresden" });
    expect(data?.orders[0]).toMatchObject({ number: "B-9", status: "OVERDUE" });
    expect(data?.history.map((h) => h.type)).toEqual(["CALL_STARTED", "MAHNUNG"]);
    expect(data?.history[1]).toMatchObject({ type: "MAHNUNG", delivery: "PREPARED" });
    expect(await prisma.auditLog.count({ where: { action: "export", entityId: contactId } })).toBe(1);
  });

  it("Löschung: keine personenbezogenen Daten mehr, Statistik bleibt, Sperrliste bleibt", async () => {
    const r = await eraseContact(contactId, agentId);
    expect(r).toMatchObject({ ok: true, data: { calls: 1, tickets: 1 } });
    expect(await prisma.contact.count()).toBe(0);
    expect(await prisma.phone.count()).toBe(0);
    expect(await prisma.consent.count()).toBe(0);

    const call = await prisma.call.findFirstOrThrow();
    expect(call).toMatchObject({ e164: ANON_NUMBER, note: null, contactId: null, disposition: "RESOLVED" });
    const ticket = await prisma.ticket.findFirstOrThrow({ include: { events: true } });
    expect(ticket.subject).toMatch(/^Anonymisiert/);
    expect(ticket.description).toBeNull();
    expect(JSON.stringify(ticket.events)).not.toContain("Müller");
    // nichts mehr mit „Müller“ in der ganzen DB außer Audit-Log-Metadaten? → prüfen:
    const dump = JSON.stringify([
      await prisma.call.findMany(),
      await prisma.ticket.findMany(),
      await prisma.ticketEvent.findMany(),
      await prisma.auditLog.findMany(),
      await prisma.activity.findMany(),
      await prisma.order.findMany(),
    ]);
    expect(await prisma.activity.count()).toBe(0);
    expect(await prisma.order.findFirstOrThrow()).toMatchObject({ number: "B-9", contactId: null });
    expect(dump).not.toContain("Müller");
    expect(await prisma.doNotCall.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "erase", entityId: contactId } })).toBe(1);
  });

  it("Löschung inkl. Sperrliste auf Wunsch", async () => {
    await eraseContact(contactId, agentId, { keepDoNotCall: false });
    expect(await prisma.doNotCall.count()).toBe(0);
  });

  it("Fristen: alte Anrufe anonymisiert, alte Logs gelöscht, inaktive Kontakte gelöscht", async () => {
    const old = new Date("2023-01-01T00:00:00Z");
    const inactive = await makeContact("+491701234567", { lastName: "Alt" });
    await prisma.contact.update({ where: { id: inactive.id }, data: { updatedAt: old } });
    await prisma.call.updateMany({ data: { startedAt: old } });
    await prisma.auditLog.updateMany({ data: { createdAt: old } });
    await prisma.agentStatusLog.updateMany({ where: { endedAt: { not: null } }, data: { endedAt: old } });

    const r = await applyRetention(new Date("2026-11-30T00:00:00Z"));
    expect(r.anonymizedCalls).toBe(1);
    expect(r.deletedAuditLogs).toBeGreaterThan(0);
    expect(r.deletedStatusLogs).toBeGreaterThan(0);
    expect(r.erasedContacts).toBe(1); // „Alt“; Anna hat ein aktuelles Ticket → bleibt
    expect(await prisma.contact.findFirst({ where: { lastName: "Alt" } })).toBeNull();
    expect(await prisma.contact.findFirst({ where: { lastName: "Müller" } })).not.toBeNull();
    expect((await prisma.call.findFirstOrThrow()).e164).toBe(ANON_NUMBER);
  });
});
