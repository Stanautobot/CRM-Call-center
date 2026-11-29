import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { addOfferItem, offerSummary, removeOfferItem, updateOfferItem } from "./offer-items";
import { setLeadProduct, setLeadQuantity } from "./fields";
import { createInvoice, invoiceDraft } from "@/modules/invoices/service";
import { invoiceLines, vatBreakdown } from "@/modules/invoices/lines";
import { exportContact, eraseContact } from "@/modules/privacy/service";

describe("Angebot in der Kundenkarte (DB)", () => {
  let agentId: string;
  let contactId: string;
  let omega: { id: string };
  let shaker: { id: string };
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
    contactId = (await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller" })).id;
    omega = await prisma.product.create({ data: { name: "Omega-3", price: 29.9, vatRate: 7 } });
    shaker = await prisma.product.create({ data: { name: "Shaker", price: 9.9, vatRate: 19 } });
  });

  it("„+“ fügt Positionen hinzu, gleiches Produkt erhöht die Menge; Summe, Rabatt und USt. je Satz stimmen", async () => {
    expect(await addOfferItem(agentId, contactId, omega.id)).toEqual({ ok: true });
    expect(await addOfferItem(agentId, contactId, omega.id)).toEqual({ ok: true }); // → Menge 2
    expect(await addOfferItem(agentId, contactId, shaker.id)).toEqual({ ok: true });
    let o = await offerSummary(contactId);
    expect(o.items.map((i) => [i.productName, i.quantity])).toEqual([["Omega-3", 2], ["Shaker", 1]]);
    expect(o).toMatchObject({ subtotal: 69.7, discountAmount: 0, total: 69.7, count: 3 });

    await updateOfferItem(agentId, o.items[0].id, { discountPct: 5 });
    o = await offerSummary(contactId);
    expect(o.items[0]).toMatchObject({ subtotal: 59.8, discountAmount: 2.99, total: 56.81 });
    expect(o).toMatchObject({ subtotal: 69.7, discountAmount: 2.99, total: 66.71 });
    expect(o.vat).toEqual([
      { rate: 7, gross: 56.81, net: 53.09, vat: 3.72 },
      { rate: 19, gross: 9.9, net: 8.32, vat: 1.58 },
    ]);
    // ungültig: Menge 11, Rabatt 7 %, Produkt ohne Preis
    expect(await updateOfferItem(agentId, o.items[0].id, { quantity: 11 })).toEqual({ ok: false, error: "INVALID" });
    expect(await updateOfferItem(agentId, o.items[0].id, { discountPct: 7 })).toEqual({ ok: false, error: "INVALID" });
    const free = await prisma.product.create({ data: { name: "Ohne Preis" } });
    expect(await addOfferItem(agentId, contactId, free.id)).toEqual({ ok: false, error: "NO_PRICE" });
  });

  it("Position 1 = Spalten der Lead-Tabelle (gespiegelt, beide Richtungen); Entfernen rückt nach", async () => {
    await addOfferItem(agentId, contactId, omega.id, { quantity: 2, discountPct: 3 });
    await addOfferItem(agentId, contactId, shaker.id);
    expect(await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).toMatchObject({ productId: omega.id, productQty: 2, discountPct: 3 });

    // Tabelle ändert Position 1
    await setLeadQuantity(agentId, contactId, 4);
    expect((await offerSummary(contactId)).items[0].quantity).toBe(4);

    const first = (await offerSummary(contactId)).items[0];
    await removeOfferItem(agentId, first.id);
    expect(await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).toMatchObject({ productId: shaker.id, productQty: 1, discountPct: null });

    // Tabelle: Produkt leeren → Position 1 weg
    await setLeadProduct(agentId, contactId, null);
    expect((await offerSummary(contactId)).items).toHaveLength(0);
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).productId).toBeNull();
    // Historie mit Bearbeiter
    const acts = await prisma.activity.findMany({ where: { contactId }, orderBy: { createdAt: "asc" } });
    expect(acts.every((a) => a.userId === agentId && ["PRODUCT_CHANGE", "DISCOUNT_CHANGE"].includes(a.type))).toBe(true);
    expect(acts[0].data).toEqual({ from: null, to: "2 × Omega-3" });
  });

  it("Rechnung aus dem Angebot: alle Positionen, USt. je Satz, Betrag vom Server", async () => {
    await addOfferItem(agentId, contactId, omega.id, { quantity: 2, discountPct: 5 });
    await addOfferItem(agentId, contactId, shaker.id);
    const d = await invoiceDraft(contactId);
    expect(d?.offer?.total).toBe(66.71);

    const r = await createInvoice(agentId, { contactId, fromOffer: true, now: new Date("2026-11-27T10:00:00Z") });
    if (!r.ok) throw new Error(r.error);
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: r.id } });
    expect(Number(inv.grossAmount)).toBe(66.71);
    expect(Number(inv.netAmount)).toBe(61.41);
    expect(Number(inv.vatAmount)).toBe(5.3);
    const lines = invoiceLines(inv);
    expect(lines.map((l) => [l.description, l.quantity, l.discountPct, l.gross])).toEqual([
      ["Omega-3", 2, 5, 56.81],
      ["Shaker", 1, null, 9.9],
    ]);
    expect(vatBreakdown(lines).map((v) => [v.rate, v.vat])).toEqual([[7, 3.72], [19, 1.58]]);

    // leeres Angebot → keine Rechnung
    const other = await makeContact("+493514000138");
    expect(await createInvoice(agentId, { contactId: other.id, fromOffer: true })).toEqual({ ok: false, error: "INVALID" });
  });

  it("DSGVO: Angebot in der Auskunft enthalten, bei Löschung entfernt", async () => {
    await addOfferItem(agentId, contactId, omega.id);
    expect((await exportContact(contactId, agentId))?.offer).toEqual([expect.objectContaining({ product: "Omega-3", quantity: 1 })]);
    await eraseContact(contactId, agentId);
    expect(await prisma.offerItem.count()).toBe(0);
  });
});
