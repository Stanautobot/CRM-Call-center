import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { draftMessage, prepareHandoff } from "@/modules/messages/service";
import { eraseContact, exportContact } from "@/modules/privacy/service";
import { createInvoice, invoiceDraft } from "./service";

describe("Rechnungen (DB)", () => {
  let agentId: string;
  let contactId: string;
  const day1 = new Date("2026-11-27T10:00:00Z");
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent("Jonas Wagner", "102")).id;
    contactId = (await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller" })).id;
    await prisma.contact.update({ where: { id: contactId }, data: { email: "anna@example.de", street: "Hauptstr. 1", zip: "01067", city: "Dresden" } });
  });

  it("Nummer TTMMJJJJ + laufende Nr. je Tag; neuer Tag beginnt bei 01", async () => {
    const a = await createInvoice(agentId, { contactId, description: "Gas Komfort", gross: 119, now: day1 });
    const b = await createInvoice(agentId, { contactId, description: "Gas Komfort", gross: 59.5, now: day1 });
    const c = await createInvoice(agentId, { contactId, description: "Gas Komfort", gross: 10, now: new Date("2026-11-28T08:00:00Z") });
    expect([a, b, c].map((x) => (x.ok ? x.number : x.error))).toEqual(["2711202601", "2711202602", "2811202601"]);
  });

  it("gleichzeitig erstellte Rechnungen bekommen nie dieselbe Nummer", async () => {
    const res = await Promise.all(Array.from({ length: 6 }, () => createInvoice(agentId, { contactId, description: "X", gross: 1, now: day1 })));
    const numbers = res.map((r) => (r.ok ? r.number : "")).sort();
    expect(new Set(numbers).size).toBe(6);
    expect(numbers).toEqual(["2711202601", "2711202602", "2711202603", "2711202604", "2711202605", "2711202606"]);
  });

  it("Beträge, Momentaufnahme von Empfänger und Bankdaten, Eintrag in Kundenhistorie", async () => {
    const r = await createInvoice(agentId, { contactId, description: "Ökostrom Basis", gross: 358.8, discountPct: 2, now: day1 });
    if (!r.ok) throw new Error();
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: r.id } });
    expect(Number(inv.netAmount)).toBe(301.51);
    expect(Number(inv.vatAmount)).toBe(57.29);
    expect(Number(inv.vatRate)).toBe(19);
    expect(inv.recipient).toMatchObject({ name: "Anna Müller", street: "Hauptstr. 1", zip: "01067", city: "Dresden" });
    expect(inv.seller).toMatchObject({ name: "Autobot Unternehemen", iban: "123456789123456", bic: "XXXBSCD233" });
    // spätere Adressänderung ändert die Rechnung nicht
    await prisma.contact.update({ where: { id: contactId }, data: { city: "Leipzig" } });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: r.id } })).recipient).toMatchObject({ city: "Dresden" });
    const act = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "INVOICE" } });
    expect(act).toMatchObject({ userId: agentId, subject: "Rechnung 2711202601" });
    expect(act.data).toMatchObject({ invoiceNumber: "2711202601", action: "created" });
  });

  it("ungültig: leere Leistung, Betrag ≤ 0, fremde Bestellung", async () => {
    expect(await createInvoice(agentId, { contactId, description: " ", gross: 10 })).toEqual({ ok: false, error: "INVALID" });
    expect(await createInvoice(agentId, { contactId, description: "x", gross: 0 })).toEqual({ ok: false, error: "INVALID" });
    const other = await makeContact("+493514000138");
    const o = await prisma.order.create({ data: { number: "B-1", orderedAt: day1, contactId: other.id, productName: "x", amount: 5 } });
    expect(await createInvoice(agentId, { contactId, description: "x", gross: 5, orderId: o.id })).toEqual({ ok: false, error: "INVALID" });
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("Entwurf aus Bestellung bzw. Produkt mit Rabatt; Pflichtangaben-Prüfung", async () => {
    const p = await prisma.product.create({ data: { name: "Gas Komfort", price: 100 } });
    await prisma.contact.update({ where: { id: contactId }, data: { productId: p.id, discountPct: 3 } });
    expect(await invoiceDraft(contactId)).toMatchObject({ description: "Gas Komfort", gross: 97, discountPct: 3, vatRate: 19 });
    const o = await prisma.order.create({ data: { number: "B-2", orderedAt: day1, contactId, productName: "Solar-Check", amount: 149, discountPct: 1 } });
    const d = await invoiceDraft(contactId, o.id);
    expect(d).toMatchObject({ description: "Solar-Check", gross: 149, quantity: 1, unitPrice: 149, orderId: o.id });
    expect(d?.problems).toEqual(["COMPANY_ADDRESS", "TAX_ID", "IBAN", "BIC"]);
  });

  it("E-Mail mit Rechnung: Bankdaten + Verwendungszweck; Versand als Rechnung in der Historie", async () => {
    const r = await createInvoice(agentId, { contactId, description: "Gas Komfort", gross: 119, now: day1 });
    if (!r.ok) throw new Error();
    const m = await draftMessage(contactId, "RECHNUNG", "Jonas Wagner", null, r.id);
    expect(m?.subject).toBe("Rechnung 2711202601");
    for (const s of ["IBAN: 123456789123456", "BIC/SWIFT: XXXBSCD233", "Autobot Unternehemen", "Verwendungszweck: 2711202601", "Gesamtbetrag: 119,00 €", "Netto: 100,00 €", "USt. 19 %: 19,00 €"]) {
      expect(m?.body.replace(/\u00a0/g, " ")).toContain(s); // Intl setzt geschütztes Leerzeichen vor €
    }
    expect(m?.needsConsentConfirm).toBe(false); // Vertragsabwicklung
    const h = await prepareHandoff(agentId, { contactId, kind: "RECHNUNG", subject: m!.subject, body: m!.body, invoiceId: r.id });
    expect(h.ok).toBe(true);
    const sent = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "INVOICE", delivery: "PREPARED" } });
    expect(sent.data).toMatchObject({ invoiceNumber: "2711202601", action: "sent" });
  });

  it("Menge × Einzelpreis − Rabatt wird serverseitig berechnet; Rechnungstext zeigt die Position", async () => {
    const r = await createInvoice(agentId, { contactId, description: "Omega-3 Fischöl 120 Kapseln", quantity: 2, unitPrice: 29.9, discountPct: 3, now: day1 });
    if (!r.ok) throw new Error();
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: r.id } });
    expect([inv.quantity, Number(inv.unitPrice), Number(inv.grossAmount)]).toEqual([2, 29.9, 58.01]);
    const m = await draftMessage(contactId, "RECHNUNG", "Jonas", null, r.id);
    const body = m!.body.replace(/\u00a0/g, " ");
    expect(body).toContain("2 × Omega-3 Fischöl 120 Kapseln à 29,90 €");
    expect(body).toContain("abzgl. 3 % Rabatt: −1,79 €");
    expect(body).toContain("Gesamtbetrag: 58,01 €");
    expect(await createInvoice(agentId, { contactId, description: "x", quantity: 0, unitPrice: 5 })).toEqual({ ok: false, error: "INVALID" });
    expect(await createInvoice(agentId, { contactId, description: "x", quantity: 1, unitPrice: -5 })).toEqual({ ok: false, error: "INVALID" });
  });

  it("DSGVO: Auskunft enthält Rechnungen; Löschung trennt Rechnung vom Kontakt, Rechnung bleibt (Aufbewahrungspflicht)", async () => {
    const r = await createInvoice(agentId, { contactId, description: "Gas", gross: 50, now: day1 });
    if (!r.ok) throw new Error();
    expect((await exportContact(contactId, agentId))?.invoices).toHaveLength(1);
    await eraseContact(contactId, agentId);
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: r.id } });
    expect(inv).toMatchObject({ contactId: null, number: "2711202601" });
    expect(inv.recipient).toMatchObject({ name: "Anna Müller" });
  });
});
