import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { completeCall, setAgentStatus, startCall } from "./service";

describe("Anrufablauf (DB)", () => {
  let agentId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
  });

  it("Click-to-Call: Anruf + Status ON_CALL, Kontakt per Nummer zugeordnet, tel:-Link", async () => {
    const contact = await makeContact("+493514000137");
    const r = await startCall({ agentId, number: "0351 400 0137", direction: "OUTBOUND" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.dialLink).toBe("tel:+493514000137");
    const call = await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } });
    expect(call).toMatchObject({ state: "IN_PROGRESS", contactId: contact.id, e164: "+493514000137" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).status).toBe("ON_CALL");
  });

  it("Wählparameter des Agenten: Link-Art, Nummernformat, SIP-Server, Zwischenablage", async () => {
    await prisma.user.update({ where: { id: agentId }, data: { dialScheme: "SIP", dialFormat: "NATIONAL", sipDomain: "sip.example.de" } });
    const r = await startCall({ agentId, number: "+49 351 4000137", direction: "OUTBOUND" });
    expect(r).toMatchObject({ ok: true, data: { dialLink: "sip:03514000137@sip.example.de", copyText: "03514000137" } });
  });

  it("Sperrliste blockiert ausgehenden Anruf serverseitig, eingehend erlaubt", async () => {
    await prisma.doNotCall.create({ data: { e164: "+493514000137" } });
    const out = await startCall({ agentId, number: "+49 351 4000137", direction: "OUTBOUND" });
    expect(out).toMatchObject({ ok: false, error: "DO_NOT_CALL" });
    expect(await prisma.call.count()).toBe(0);
    const inb = await startCall({ agentId, number: "+49 351 4000137", direction: "INBOUND" });
    expect(inb.ok).toBe(true);
  });

  it("ungültige Nummer abgelehnt; vergessener offener Anruf wird beim nächsten ohne Ergebnis geschlossen", async () => {
    expect(await startCall({ agentId, number: "123", direction: "OUTBOUND" })).toMatchObject({ error: "INVALID_NUMBER" });
    const first = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    const second = await startCall({ agentId, number: "0351 4000138", direction: "OUTBOUND" });
    if (!first.ok || !second.ok) throw new Error();
    const old = await prisma.call.findUniqueOrThrow({ where: { id: first.data.callId } });
    expect(old).toMatchObject({ state: "COMPLETED", disposition: null, durationSec: null });
    expect(await prisma.call.count({ where: { agentId, state: "IN_PROGRESS" } })).toBe(1);
  });

  it("Pause während offenem Anruf: Anruf wird ohne Ergebnis geschlossen", async () => {
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    expect((await setAgentStatus(agentId, "PAUSE")).ok).toBe(true);
    expect(await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } })).toMatchObject({ state: "COMPLETED", disposition: null });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).status).toBe("PAUSE");
  });

  it("Abschluss: Ergebnis, Dauer, WRAP_UP, danach verfügbar", async () => {
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    const done = await completeCall({ callId: r.data.callId, agentId, disposition: "SUCCESS", note: " Tarif gewechselt " });
    expect(done.ok).toBe(true);
    const call = await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } });
    expect(call).toMatchObject({ state: "COMPLETED", disposition: "SUCCESS", note: "Tarif gewechselt" });
    expect(call.endedAt).not.toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).status).toBe("WRAP_UP");
    expect(await completeCall({ callId: r.data.callId, agentId, disposition: "SUCCESS" })).toMatchObject({ error: "NOT_ACTIVE" });
    expect((await setAgentStatus(agentId, "AVAILABLE")).ok).toBe(true);
  });

  it("Ergebnis DO_NOT_CALL setzt Nummer auf Sperrliste", async () => {
    const r = await startCall({ agentId, number: "0151 2345678", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    await completeCall({ callId: r.data.callId, agentId, disposition: "DO_NOT_CALL" });
    expect(await prisma.doNotCall.findUnique({ where: { e164: "+491512345678" } })).not.toBeNull();
    await setAgentStatus(agentId, "AVAILABLE");
    expect(await startCall({ agentId, number: "0151 2345678", direction: "OUTBOUND" })).toMatchObject({ error: "DO_NOT_CALL" });
  });

  it("Ergebnis CALLBACK erzeugt Rückruf-Aufgabe", async () => {
    const contact = await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller" });
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    const at = new Date("2026-12-01T10:00:00Z");
    const done = await completeCall({ callId: r.data.callId, agentId, disposition: "CALLBACK", callbackAt: at });
    if (!done.ok) throw new Error();
    const task = await prisma.task.findUniqueOrThrow({ where: { id: done.data.taskId } });
    expect(task).toMatchObject({ type: "CALLBACK", contactId: contact.id, assigneeId: agentId, title: "Rückruf Anna Müller", dueAt: at });
  });

  it("fremder Agent kann Anruf nicht abschließen; nicht erreicht = Dauer 0", async () => {
    const other = await makeAgent("Other", "102");
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND" });
    if (!r.ok) throw new Error();
    expect(await completeCall({ callId: r.data.callId, agentId: other.id, disposition: "SUCCESS" })).toMatchObject({ error: "NOT_FOUND" });
    await completeCall({ callId: r.data.callId, agentId, disposition: "NO_ANSWER" });
    expect((await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } })).durationSec).toBe(0);
  });
});

describe("Statusverlauf und Nachbearbeitungszeit (DB)", () => {
  it("jeder Statuswechsel wird protokolliert; Nachbearbeitung landet am Anruf", async () => {
    await resetDb();
    const agentId = (await makeAgent()).id;
    const t0 = new Date("2026-11-30T09:00:00Z");
    const at = (s: number) => new Date(t0.getTime() + s * 1000);
    await setAgentStatus(agentId, "AVAILABLE", at(0));
    const r = await startCall({ agentId, number: "0351 4000137", direction: "OUTBOUND", now: at(60) });
    if (!r.ok) throw new Error();
    await completeCall({ callId: r.data.callId, agentId, disposition: "SUCCESS", now: at(60 + 180) });
    await setAgentStatus(agentId, "AVAILABLE", at(60 + 180 + 45));

    const call = await prisma.call.findUniqueOrThrow({ where: { id: r.data.callId } });
    expect(call).toMatchObject({ durationSec: 180, wrapUpSec: 45 });
    const logs = await prisma.agentStatusLog.findMany({ where: { userId: agentId }, orderBy: { startedAt: "asc" } });
    expect(logs.map((l) => l.status)).toEqual(["AVAILABLE", "ON_CALL", "WRAP_UP", "AVAILABLE"]);
    expect(logs.filter((l) => l.endedAt === null)).toHaveLength(1);
    expect(logs[1].endedAt).toEqual(at(240));
  });
});
