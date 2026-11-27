import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { startCall } from "@/modules/calls/service";
import { addComment, createKbArticle, createTicket, escalateTicket, searchKb, updateTicket } from "./service";

const H = 3600_000;

describe("Tickets (DB)", () => {
  let agentId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
  });

  it("aus Anruf anlegen: Kontakt + Anruf verknüpft, SLA aus Konfiguration, Verlauf", async () => {
    const contact = await makeContact("+493514000137");
    const call = await startCall({ agentId, number: "0351 4000137", direction: "INBOUND" });
    if (!call.ok) throw new Error();
    const now = new Date("2026-11-27T10:00:00Z");
    const r = await createTicket({ userId: agentId, subject: " Rechnung doppelt ", priority: "P1", callId: call.data.callId, now });
    if (!r.ok) throw new Error();
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: r.data.id }, include: { events: true, calls: true } });
    expect(t).toMatchObject({ subject: "Rechnung doppelt", contactId: contact.id, assigneeId: agentId, status: "OPEN" });
    expect(t.slaDueAt!.getTime() - now.getTime()).toBe(4 * H);
    expect(t.calls.map((c) => c.id)).toEqual([call.data.callId]);
    expect(t.events.map((e) => e.type)).toEqual(["created"]);
  });

  it("leerer Betreff abgelehnt", async () => {
    expect(await createTicket({ userId: agentId, subject: "  ", priority: "P3" })).toMatchObject({ ok: false, error: "INVALID" });
  });

  it("Status, Priorität, Zuständigkeit, Kommentar → Verlauf; Priorität ändert SLA; Lösen setzt resolvedAt", async () => {
    const other = await makeAgent("Second", "102");
    const r = await createTicket({ userId: agentId, subject: "Login", priority: "P4" });
    if (!r.ok) throw new Error();
    const before = await prisma.ticket.findUniqueOrThrow({ where: { id: r.data.id } });
    await updateTicket({ ticketId: r.data.id, userId: agentId, priority: "P1" });
    const after = await prisma.ticket.findUniqueOrThrow({ where: { id: r.data.id } });
    expect(after.slaDueAt!.getTime() - before.createdAt.getTime()).toBe(4 * H);
    await updateTicket({ ticketId: r.data.id, userId: agentId, assigneeId: other.id });
    await addComment({ ticketId: r.data.id, userId: agentId, text: "Passwort zurückgesetzt" });
    await updateTicket({ ticketId: r.data.id, userId: agentId, status: "RESOLVED" });
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: r.data.id }, include: { events: { orderBy: { createdAt: "asc" } } } });
    expect(t.resolvedAt).not.toBeNull();
    expect(t.assigneeId).toBe(other.id);
    expect(t.events.map((e) => e.type)).toEqual(["created", "priority_changed", "assigned", "comment", "status_changed"]);
    await updateTicket({ ticketId: r.data.id, userId: agentId, status: "OPEN" });
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: r.data.id } })).resolvedAt).toBeNull();
  });

  it("Eskalation: alle Felder Pflicht, Status ESCALATED, neuer Zuständiger, Daten im Verlauf", async () => {
    const sup = await prisma.user.create({ data: { name: "Sup", email: "sup@test.local", passwordHash: "x", role: "SUPERVISOR" } });
    const r = await createTicket({ userId: agentId, subject: "App stürzt ab", priority: "P2" });
    if (!r.ok) throw new Error();
    const base = { ticketId: r.data.id, userId: agentId, toUserId: sup.id, what: "Absturz", impact: "Kunde kann nicht bestellen", tried: "Neuinstallation", needed: "Prüfung durch Technik", deadline: "heute 16 Uhr" };
    expect(await escalateTicket({ ...base, tried: " " })).toMatchObject({ ok: false, error: "INVALID" });
    expect((await escalateTicket(base)).ok).toBe(true);
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: r.data.id }, include: { events: true } });
    expect(t).toMatchObject({ status: "ESCALATED", assigneeId: sup.id });
    expect(t.events.find((e) => e.type === "escalated")?.data).toMatchObject({ impact: "Kunde kann nicht bestellen", deadline: "heute 16 Uhr" });
  });

  it("gelöstes Ticket kann nicht eskaliert werden", async () => {
    const r = await createTicket({ userId: agentId, subject: "x", priority: "P3" });
    if (!r.ok) throw new Error();
    await updateTicket({ ticketId: r.data.id, userId: agentId, status: "CLOSED" });
    expect(await escalateTicket({ ticketId: r.data.id, userId: agentId, toUserId: agentId, what: "a", impact: "b", tried: "c", needed: "d", deadline: "e" })).toMatchObject({ error: "CLOSED" });
  });

  it("Wissensartikel aus Ticket: verknüpft, Tags normalisiert, Suche", async () => {
    const r = await createTicket({ userId: agentId, subject: "Login", priority: "P3" });
    if (!r.ok) throw new Error();
    const kb = await createKbArticle({ userId: agentId, ticketId: r.data.id, title: "Passwort zurücksetzen", problem: "Kunde kommt nicht rein", solution: "Reset-Link senden", tags: ["Login", " login", "Konto"] });
    if (!kb.ok) throw new Error();
    const a = await prisma.kbArticle.findUniqueOrThrow({ where: { id: kb.data.id }, include: { tickets: true } });
    expect(a.tags).toEqual(["login", "konto"]);
    expect(a.tickets.map((t) => t.id)).toEqual([r.data.id]);
    expect((await searchKb("passwort reset")).map((x) => x.id)).toEqual([kb.data.id]);
    expect((await searchKb("konto")).length).toBe(1);
    expect(await searchKb("drucker")).toHaveLength(0);
  });
});
