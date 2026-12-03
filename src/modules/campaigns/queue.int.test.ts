import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { dial } from "@/modules/calls/service";
import { setLeadStatus } from "@/modules/leads/status";
import { nextEntry, skipEntry } from "./queue";

const MON_11 = new Date("2026-11-30T10:00:00Z"); // Mo 11:00 Berlin
const SAT_11 = new Date("2026-11-28T10:00:00Z");

async function campaignWith(contacts: { id: string }[], over: Record<string, unknown> = {}) {
  return prisma.campaign.create({
    data: {
      name: "Test",
      status: "ACTIVE",
      maxAttempts: 2,
      retryIntervalMin: 60,
      ...over,
      entries: { create: contacts.map((c) => ({ contactId: c.id })) },
    },
  });
}

describe("Kampagnen-Warteschlange (DB)", () => {
  let agentId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
  });

  it("gibt NIE Sperrlisten- oder B2C-Kontakte ohne Einwilligung aus — und markiert sie mit Grund", async () => {
    const dnc = await makeContact("+493510000001", { consent: true, lastName: "Gesperrt" });
    const noConsent = await makeContact("+493510000002", { consent: false, lastName: "OhneEinwilligung" });
    const ok = await makeContact("+493510000003", { consent: true, lastName: "Erlaubt" });
    await prisma.doNotCall.create({ data: { e164: "+493510000001" } });
    const c = await campaignWith([dnc, noConsent, ok]);

    const r = await nextEntry(c.id, agentId, MON_11);
    expect(r).toMatchObject({ ok: true, data: { contactId: ok.id } });

    const entries = await prisma.campaignEntry.findMany({ where: { campaignId: c.id } });
    const by = Object.fromEntries(entries.map((e) => [e.contactId, e]));
    expect(by[dnc.id]).toMatchObject({ status: "EXCLUDED", excludedReason: "DO_NOT_CALL" });
    expect(by[noConsent.id]).toMatchObject({ status: "EXCLUDED", excludedReason: "NO_CONSENT" });

    // Auch bei vielen Durchläufen kommt nichts anderes mehr
    await skipEntry(r.ok ? r.data.entryId : "", agentId, MON_11);
    expect(await nextEntry(c.id, agentId, MON_11)).toMatchObject({ ok: false, error: "EMPTY" });
  });

  it("Sperrliste nachträglich (nach dem Import) wird bei der Ausgabe berücksichtigt", async () => {
    const a = await makeContact("+493510000004", { consent: true });
    const c = await campaignWith([a]);
    await prisma.doNotCall.create({ data: { e164: "+493510000004" } });
    expect(await nextEntry(c.id, agentId, MON_11)).toMatchObject({ ok: false, error: "EMPTY" });
  });

  it("serverseitig: Kampagnenanruf ohne Einwilligung wird beim Wählen abgelehnt", async () => {
    const a = await makeContact("+493510000005", { consent: false });
    const c = await campaignWith([a]);
    expect(await dial({ agentId, number: "+493510000005", campaignId: c.id })).toMatchObject({ error: "NO_CONSENT" });
  });

  it("außerhalb des Anrufzeitfensters keine Ausgabe", async () => {
    const a = await makeContact("+493510000006", { consent: true });
    const c = await campaignWith([a]);
    expect(await nextEntry(c.id, agentId, SAT_11)).toMatchObject({ error: "OUTSIDE_WINDOW" });
  });

  it("zwei Agenten bekommen nie denselben Kontakt; Wiederaufnahme nach Neuladen", async () => {
    const a = await makeContact("+493510000007", { consent: true });
    const b = await makeContact("+493510000008", { consent: true });
    const other = await makeAgent("Zweite", "102");
    const c = await campaignWith([a, b]);
    const [r1, r2] = await Promise.all([nextEntry(c.id, agentId, MON_11), nextEntry(c.id, other.id, MON_11)]);
    if (!r1.ok || !r2.ok) throw new Error("beide sollten einen Kontakt bekommen");
    expect(r1.data.contactId).not.toBe(r2.data.contactId);
    const again = await nextEntry(c.id, agentId, MON_11);
    expect(again).toMatchObject({ ok: true, data: { contactId: r1.data.contactId, resumed: true } });
  });

  it("nicht erreicht → Wiedervorlage nach Intervall → nach Max. Versuchen FAILED", async () => {
    const a = await makeContact("+493510000009", { consent: true });
    const c = await campaignWith([a]);

    for (let attempt = 1; attempt <= 2; attempt++) {
      const now = new Date(MON_11.getTime() + (attempt - 1) * 61 * 60_000);
      const r = await nextEntry(c.id, agentId, now);
      expect(r.ok).toBe(true);
      const call = await dial({ agentId, number: "+493510000009", campaignId: c.id, contactId: a.id, now });
      if (!call.ok) throw new Error(call.error);
      // Gespräch im Zoiper, danach Status = Ergebnis (auch zweimal derselbe Status)
      await setLeadStatus(agentId, a.id, "NO_ANSWER", { now });
      if (attempt === 1) {
        // direkt danach: noch nicht wieder dran
        expect(await nextEntry(c.id, agentId, new Date(now.getTime() + 30 * 60_000))).toMatchObject({ error: "EMPTY" });
      }
    }
    const e = await prisma.campaignEntry.findFirstOrThrow({ where: { campaignId: c.id } });
    expect(e).toMatchObject({ status: "FAILED", attempts: 2, lastDisposition: "NO_ANSWER", lockedById: null });
  });

  it("Rückruf: kommt erst zum vereinbarten Termin, und vor neuen Kontakten", async () => {
    const a = await makeContact("+493510000010", { consent: true, lastName: "Rueckruf" });
    const b = await makeContact("+493510000011", { consent: true, lastName: "Neu" });
    const c = await campaignWith([a, b]);
    const r = await nextEntry(c.id, agentId, MON_11);
    if (!r.ok) throw new Error();
    expect(r.data.contactId).toBe(a.id);
    const at = new Date(MON_11.getTime() + 2 * 3600_000);
    await setLeadStatus(agentId, a.id, "MEETING_SCHEDULED", { callbackAt: at, now: MON_11 });

    const before = await nextEntry(c.id, agentId, new Date(at.getTime() - 60_000));
    expect(before).toMatchObject({ ok: true, data: { contactId: b.id } });
    await skipEntry(before.ok ? before.data.entryId : "", agentId, new Date(at.getTime() - 60_000));
    const after = await nextEntry(c.id, agentId, new Date(at.getTime() + 60_000));
    expect(after).toMatchObject({ ok: true, data: { contactId: a.id } });
  });

  it("Status außerhalb des Kampagnen-Modus (kein reservierter Eintrag) ändert die Kampagne nicht", async () => {
    const a = await makeContact("+493510000013", { consent: true });
    const c = await campaignWith([a]);
    await setLeadStatus(agentId, a.id, "NO_ANSWER", { now: MON_11 });
    expect(await prisma.campaignEntry.findFirstOrThrow({ where: { campaignId: c.id } })).toMatchObject({ status: "PENDING", attempts: 0 });
  });

  it("Erfolg (Status „Bestellung“) → Eintrag DONE + Deal gewonnen", async () => {
    const a = await makeContact("+493510000012", { consent: true });
    const c = await campaignWith([a]);
    await nextEntry(c.id, agentId, MON_11);
    await setLeadStatus(agentId, a.id, "WON", { now: new Date(MON_11.getTime() + 60_000) });
    expect((await prisma.campaignEntry.findFirstOrThrow({ where: { campaignId: c.id } })).status).toBe("DONE");
    expect(await prisma.deal.findFirst({ where: { contactId: a.id } })).toMatchObject({ stage: "WON", campaignId: c.id });
  });
});
