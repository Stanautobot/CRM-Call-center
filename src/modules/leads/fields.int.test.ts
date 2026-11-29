import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { dial } from "@/modules/calls/service";
import { setLeadStatus } from "./status";
import { setLeadComment, setLeadDiscount, setLeadProduct, setLeadQuantity } from "./fields";
import { leadDetails } from "./details";
import { listLeads } from "./status";

describe("Lead-Felder, Historie, Sortierung (DB)", () => {
  let agentId: string;
  let contactId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
    contactId = (await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller", consent: true })).id;
  });

  it("Produkt, Rabatt, Kommentar: gespeichert, „letzte Aktion“ aktualisiert, Historie mit Bearbeiter", async () => {
    const p1 = await prisma.product.create({ data: { name: "Ökostrom Basis", price: 30 } });
    const p2 = await prisma.product.create({ data: { name: "Gas Komfort", price: 40 } });
    const t = (m: number) => new Date(Date.UTC(2026, 10, 30, 9, m));
    expect(await setLeadProduct(agentId, contactId, p1.id, t(0))).toEqual({ ok: true });
    expect(await setLeadProduct(agentId, contactId, p2.id, t(1))).toEqual({ ok: true }); // ändern
    expect(await setLeadDiscount(agentId, contactId, 3, t(2))).toEqual({ ok: true });
    expect(await setLeadDiscount(agentId, contactId, 7, t(3))).toEqual({ ok: false, error: "INVALID" });
    expect(await setLeadComment(agentId, contactId, "  Will Angebot per Post  ", t(4))).toEqual({ ok: true });
    expect(await setLeadComment(agentId, contactId, "x".repeat(501))).toEqual({ ok: false, error: "INVALID" });

    const c = await prisma.contact.findUniqueOrThrow({ where: { id: contactId } });
    expect(c).toMatchObject({ productId: p2.id, discountPct: 3, leadComment: "Will Angebot per Post", lastActionAt: t(4) });
    const acts = await prisma.activity.findMany({ where: { contactId }, orderBy: { createdAt: "asc" } });
    expect(acts.map((a) => a.type)).toEqual(["PRODUCT_CHANGE", "PRODUCT_CHANGE", "DISCOUNT_CHANGE", "COMMENT"]);
    expect(acts[1].data).toEqual({ from: "Ökostrom Basis", to: "Gas Komfort" });
    expect(acts.every((a) => a.userId === agentId)).toBe(true);

    // inaktives Produkt nicht wählbar; unverändert = kein neuer Eintrag
    const old = await prisma.product.create({ data: { name: "Alt", active: false, price: 5 } });
    expect(await setLeadProduct(agentId, contactId, old.id)).toEqual({ ok: false, error: "INVALID" });
    await setLeadDiscount(agentId, contactId, 3);
    expect(await prisma.activity.count({ where: { contactId } })).toBe(4);
  });

  it("Kundenkarte: „Anruf gestartet“ + Aktivitäten chronologisch, Bestellungen, Adresse", async () => {
    await prisma.contact.update({ where: { id: contactId }, data: { street: "Hauptstr. 1", zip: "01067", city: "Dresden", whatsapp: "+491701112223" } });
    await prisma.order.create({ data: { number: "B-1", orderedAt: new Date("2026-10-01"), contactId, productName: "Gas", amount: 99.5, discountPct: 2, status: "OVERDUE", paymentMethod: "INVOICE" } });
    const r = await dial({ agentId, number: "0351 4000137", now: new Date("2026-11-30T09:00:00Z") });
    if (!r.ok) throw new Error();
    await setLeadStatus(agentId, contactId, "NO_ANSWER", { now: new Date("2026-11-30T09:01:00Z") });
    await setLeadComment(agentId, contactId, "Später nochmal", new Date("2026-11-30T09:05:00Z"));

    const d = await leadDetails(contactId, agentId);
    expect(d?.personal).toMatchObject({ street: "Hauptstr. 1", zip: "01067", city: "Dresden", country: "DE" });
    expect(d?.contact).toMatchObject({ phone: "+493514000137", whatsapp: "+491701112223" });
    expect(d?.orders[0]).toMatchObject({ number: "B-1", amount: 99.5, discountPct: 2, status: "OVERDUE", paymentMethod: "INVOICE" });
    expect(d?.history.map((h) => h.kind)).toEqual(["COMMENT", "STATUS_CHANGE", "CALL_STARTED"]);
    expect(d?.history[1].data).toMatchObject({ from: "NEW", to: "NO_ANSWER", via: "manual" });
    expect(d?.history[2].data).toMatchObject({ e164: "+493514000137" });
    expect(d?.history.every((h) => h.user === "Test Agent")).toBe(true);
  });

  it("Suche nach E-Mail/Telefon, Filter Produkt/Rabatt, Sortierung", async () => {
    const p = await prisma.product.create({ data: { name: "Basis" } });
    await prisma.contact.update({ where: { id: contactId }, data: { email: "anna@example.de", productId: p.id, discountPct: 2 } });
    const b = await makeContact("+493514000138", { firstName: "Bernd", lastName: "Zander" });
    await prisma.contact.update({ where: { id: b.id }, data: { discountPct: 5 } });
    expect((await listLeads({}, { q: "anna@exa" })).rows.map((r) => r.lastName)).toEqual(["Müller"]);
    expect((await listLeads({}, { q: "0351 4000138" })).rows.map((r) => r.lastName)).toEqual(["Zander"]);
    expect((await listLeads({}, { productId: p.id })).total).toBe(1);
    expect((await listLeads({}, { productId: "none" })).total).toBe(1);
    expect((await listLeads({}, { discount: 5 })).rows.map((r) => r.lastName)).toEqual(["Zander"]);
    expect((await listLeads({}, { sort: "name", dir: "desc" })).rows.map((r) => r.lastName)).toEqual(["Zander", "Müller"]);
    expect((await listLeads({}, { sort: "discount", dir: "asc" })).rows.map((r) => r.discountPct)).toEqual([2, 5]);
  });

  it("Menge 1–10: gespeichert, Historie „1 × X → 3 × X“, ungültig abgelehnt", async () => {
    const p = await prisma.product.create({ data: { name: "Magnesium 400 mg", price: 12.9 } });
    await setLeadProduct(agentId, contactId, p.id);
    expect(await setLeadQuantity(agentId, contactId, 3)).toEqual({ ok: true });
    expect(await setLeadQuantity(agentId, contactId, 11)).toEqual({ ok: false, error: "INVALID" });
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).productQty).toBe(3);
    const last = await prisma.activity.findFirstOrThrow({ where: { contactId }, orderBy: { createdAt: "desc" } });
    expect(last.data).toEqual({ from: "1 × Magnesium 400 mg", to: "3 × Magnesium 400 mg" });
  });
});
