import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setMessagingForTests } from "@/messaging";
import { demoProvider } from "@/messaging/demo";
import { draftMessage, sendMessage } from "@/modules/messages/service";
import { createInvoice } from "@/modules/invoices/service";
import { confirmPayment } from "@/modules/invoices/payment";
import { addOfferItem } from "@/modules/leads/offer-items";
import { recycleRegulars } from "@/modules/leads/regulars";
import { reassignLead } from "@/modules/leads/assign";
import { isLockedFor } from "@/modules/leads/lock";
import { setLeadStatus } from "@/modules/leads/status";
import { applyTracking, listShipments, markDelivered, matchTracking, rowsFromSheet, setTracking } from "./shipping";

describe("Versand, Sendungsnummer, Sperre in „Bestellung“, Stammkunden, Zuweisung", () => {
  let agent: string;
  let adminId: string;
  let contactId: string;
  let orderId: string;
  let invoiceNumber: string;
  beforeEach(async () => {
    await resetDb();
    agent = (await makeAgent("Anna", "101")).id;
    adminId = (await prisma.user.create({ data: { name: "Admin", email: "a@x.de", role: "ADMIN", passwordHash: "x" } })).id;
    contactId = (await makeContact("+493514000137", { lastName: "Müller", consent: true })).id;
    await prisma.contact.update({ where: { id: contactId }, data: { email: "m@example.de", ownerId: agent } });
    const p = await prisma.product.create({ data: { name: "Omega-3", price: 29.9, vatRate: 7 } });
    await addOfferItem(agent, contactId, p.id);
    const inv = await createInvoice(agent, { contactId, fromOffer: true });
    if (!inv.ok) throw new Error();
    invoiceNumber = inv.number;
    const r = await confirmPayment(adminId, inv.id);
    if (!r.ok) throw new Error();
    orderId = r.orderId!;
    setMessagingForTests({ EMAIL: demoProvider("EMAIL") });
  });
  afterEach(() => setMessagingForTests({}));
  const contact = () => prisma.contact.findUniqueOrThrow({ where: { id: contactId } });

  it("bezahlt → Sendungsnummer (versandt) → zugestellt; Stand am Lead; Liste je Stand", async () => {
    expect(await contact()).toMatchObject({ leadStatus: "WON", orderStage: "PAID" });
    expect((await listShipments("PAID")).rows.map((o) => o.id)).toEqual([orderId]);
    expect(await setTracking(adminId, orderId, { trackingNumber: "x" })).toEqual({ ok: false, error: "INVALID" });
    expect(await setTracking(adminId, orderId, { trackingNumber: "00340434 1612", carrier: "dhl" })).toMatchObject({ ok: true });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o).toMatchObject({ status: "SHIPPED", trackingNumber: "003404341612", carrier: "DHL" });
    expect(await contact()).toMatchObject({ orderStage: "SHIPPED" });
    expect((await listShipments("SHIPPED")).rows).toHaveLength(1);
    await markDelivered(adminId, orderId);
    expect(await contact()).toMatchObject({ orderStage: "DELIVERED", leadStatus: "WON" });
    const acts = await prisma.activity.findMany({ where: { contactId, type: "SHIPMENT" }, orderBy: { createdAt: "asc" } });
    expect(acts.map((a) => (a.data as { stage: string }).stage)).toEqual(["SHIPPED", "DELIVERED"]);
  });

  it("Liste des Lieferanten: Zuordnung über Bestell-, Rechnungs- oder Kundennummer; zugestellt; Fehler je Zeile", async () => {
    const c = await contact();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    const rows = rowsFromSheet(["Bestellnr", "Sendungsnummer", "Versanddienst", "Status"], [
      [order.number, "ABC12345", "DPD", ""],
      [invoiceNumber, "ABC12346", "", "zugestellt"],
      [String(c.customerNo), "ABC12347", "", ""],
      ["B-unbekannt", "ABC12348", "", ""],
    ]);
    const m = await matchTracking(rows);
    expect(m.map((x) => x.orderNumber ?? x.error)).toEqual([order.number, order.number, order.number, "NO_MATCH"]);
    const r = await applyTracking(adminId, rows.slice(0, 2));
    expect(r).toMatchObject({ shipped: 2, delivered: 1, skipped: 0 });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ trackingNumber: "ABC12346", status: "DELIVERED" });
    // ohne Kopfzeile: Spalte 1 Referenz, Spalte 2 Sendungsnummer
    expect(rowsFromSheet([order.number, "ZZZ99999"], [])).toEqual([{ ref: order.number, trackingNumber: "ZZZ99999", carrier: undefined, delivered: false }]);
  });

  it("Sendungsnummer per E-Mail/SMS/WhatsApp an den Kunden (Vertragsabwicklung, ohne Werbe-Einwilligung)", async () => {
    expect(await draftMessage(contactId, "TRACKING", "Anna")).toBeNull(); // noch keine Sendungsnummer
    await setTracking(adminId, orderId, { trackingNumber: "003404341612", carrier: "DHL" });
    await prisma.consent.deleteMany({ where: { contactId } });
    const d = await draftMessage(contactId, "TRACKING", "Anna");
    expect(d?.body).toContain("003404341612");
    expect(d?.body).toContain("dhl.de");
    expect(d?.needsConsentConfirm).toBe(false);
    const r = await sendMessage(agent, { contactId, kind: "TRACKING", subject: d!.subject, body: d!.body });
    expect(r.ok).toBe(true);
    const a = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "TRACKING" } });
    expect(a.data).toMatchObject({ trackingNumber: "003404341612", carrier: "DHL", channel: "EMAIL" });
    expect((await contact()).leadStatus).toBe("WON"); // Tracking ändert den Status nicht
    const sms = await draftMessage(contactId, "TRACKING_SMS", "Anna");
    expect(sms?.to).toBe("+493514000137");
  });

  it("Sperre: Operator darf in „Bestellung“ nichts ändern, Administrator schon", async () => {
    expect(await isLockedFor("AGENT", contactId)).toBe(true);
    expect(await isLockedFor("SUPERVISOR", contactId)).toBe(true);
    expect(await isLockedFor("ADMIN", contactId)).toBe(false);
  });

  it("nach 30 Tagen: zurück in „Neue Leads“ beim selben Operator, als Stammkunde", async () => {
    expect(await recycleRegulars(new Date(Date.now() + 29 * 24 * 3600_000))).toBe(0);
    expect(await recycleRegulars(new Date(Date.now() + 31 * 24 * 3600_000))).toBe(1);
    const c = await contact();
    expect(c).toMatchObject({ leadStatus: "NEW", isRegular: true, ownerId: agent, orderStage: null });
    expect(c.regularSince).not.toBeNull();
    expect(await isLockedFor("AGENT", contactId)).toBe(false);
    const a = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "STATUS_CHANGE" }, orderBy: { createdAt: "desc" } });
    expect(a.data).toEqual({ from: "WON", to: "NEW", via: "reorder" });
    // zweite Bestellung → wieder WON, bleibt Stammkunde
    await setLeadStatus(agent, contactId, "WON");
    expect(await contact()).toMatchObject({ isRegular: true });
  });

  it("Administrator weist Lead einem anderen Operator zu (offene Rückrufe gehen mit)", async () => {
    const boris = (await makeAgent("Boris", "102")).id;
    await prisma.task.create({ data: { type: "CALLBACK", title: "Rückruf", dueAt: new Date(), contactId, assigneeId: agent } });
    expect(await reassignLead(adminId, contactId, boris)).toEqual({ ok: true });
    expect((await contact()).ownerId).toBe(boris);
    expect((await prisma.task.findFirstOrThrow({ where: { contactId } })).assigneeId).toBe(boris);
    const a = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "OWNER_CHANGE" } });
    expect(a.data).toEqual({ from: "Anna", to: "Boris" });
  });
});
