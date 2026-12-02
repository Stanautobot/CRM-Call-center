import { afterEach, beforeEach, describe, expect, it } from "vitest";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setMessagingForTests } from "@/messaging";
import { smtpProvider } from "@/messaging/smtp";
import { demoProvider, mailDemoEnabled } from "@/messaging/demo";
import { draftMessage, sendMessage } from "@/modules/messages/service";
import { addOfferItem } from "@/modules/leads/offer-items";
import { setLeadStatus } from "@/modules/leads/status";
import { createInvoice } from "./service";
import { confirmPayment } from "./payment";
import { leadDetails } from "@/modules/leads/details";
import { listLeads } from "@/modules/leads/status";

describe("Verkaufszyklus: Angebot gesendet → Rechnung gesendet → Zahlung bestätigt → Bestellung (DB)", () => {
  let agentId: string;
  let adminId: string;
  let contactId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent("Jonas Wagner", "102")).id;
    adminId = (await prisma.user.create({ data: { name: "Admin", email: "admin@test.local", role: "ADMIN", passwordHash: "x" } })).id;
    contactId = (await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller", consent: true })).id;
    await prisma.contact.update({ where: { id: contactId }, data: { email: "anna@example.de" } });
    setMessagingForTests({ EMAIL: smtpProvider({ SMTP_FROM: "crm@firma.de" } as unknown as NodeJS.ProcessEnv, nodemailer.createTransport({ jsonTransport: true })) });
  });
  afterEach(() => setMessagingForTests({}));

  const status = async () => (await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).leadStatus;
  const send = async (kind: "EMAIL" | "RECHNUNG", invoiceId?: string) => {
    const d = await draftMessage(contactId, kind, "Jonas", null, invoiceId ?? null);
    const r = await sendMessage(agentId, { contactId, kind, subject: d!.subject, body: d!.body, invoiceId: invoiceId ?? null });
    expect(r.ok).toBe(true);
  };

  it("kompletter Zyklus mit Statuswechseln, Bestellung und Historie", async () => {
    const p = await prisma.product.create({ data: { name: "Omega-3", price: 29.9, vatRate: 7 } });
    await addOfferItem(agentId, contactId, p.id, { quantity: 2 });

    await send("EMAIL");
    expect(await status()).toBe("OFFER_SENT");

    const inv = await createInvoice(agentId, { contactId, fromOffer: true });
    if (!inv.ok) throw new Error(inv.error);
    expect(await status()).toBe("OFFER_SENT"); // erst der Versand zählt
    await send("RECHNUNG", inv.id);
    expect(await status()).toBe("INVOICE_SENT");
    // Lead-Tabelle und Kundenkarte zeigen die offene Rechnung (dort bestätigt der Administrator)
    expect((await listLeads({}, {})).rows[0].invoices.map((i) => i.number)).toEqual([inv.number]);
    expect((await leadDetails(contactId, adminId))?.openInvoices.map((i) => i.number)).toEqual([inv.number]);

    const now = new Date(Date.now() + 60_000); // nach dem Versand der Rechnung
    expect(await confirmPayment(adminId, inv.id, now)).toMatchObject({ ok: true });
    expect(await status()).toBe("WON");
    const paid = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id }, include: { order: true } });
    expect(paid).toMatchObject({ paidAt: now, paidById: adminId });
    expect(paid.order).toMatchObject({ number: `B-${inv.number}`, status: "PAID", contactId, quantity: 2, productName: "Omega-3" });
    expect(Number(paid.order!.amount)).toBe(59.8);
    const pay = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "PAYMENT" } });
    expect(pay).toMatchObject({ userId: adminId, data: { invoiceNumber: inv.number, gross: 59.8, orderNumber: `B-${inv.number}` } });
    const change = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "STATUS_CHANGE" }, orderBy: { createdAt: "desc" } });
    expect(change.data).toEqual({ from: "INVOICE_SENT", to: "WON", via: "payment" });
    expect((await listLeads({}, {})).rows[0].invoices).toHaveLength(0);
    expect((await leadDetails(contactId, adminId))?.openInvoices).toHaveLength(0);

    // doppelt bestätigen → abgelehnt, keine zweite Bestellung
    expect(await confirmPayment(adminId, inv.id)).toEqual({ ok: false, error: "ALREADY_PAID" });
    expect(await prisma.order.count({ where: { contactId } })).toBe(1);
    // gleichzeitig bestätigen: nur einer gewinnt
    const inv2 = await createInvoice(agentId, { contactId, fromOffer: true });
    if (!inv2.ok) throw new Error();
    const res = await Promise.all([confirmPayment(adminId, inv2.id), confirmPayment(adminId, inv2.id)]);
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.order.count({ where: { contactId } })).toBe(2);
  });

  it("Rechnung zu vorhandener Bestellung: Bestellung wird „bezahlt“, keine neue", async () => {
    const o = await prisma.order.create({ data: { number: "B-77", orderedAt: new Date("2026-10-01"), contactId, productName: "Kollagen", amount: 39.9, status: "OVERDUE" } });
    const inv = await createInvoice(agentId, { contactId, orderId: o.id, description: "Kollagen", gross: 39.9 });
    if (!inv.ok) throw new Error();
    await confirmPayment(adminId, inv.id);
    expect(await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "PAID" });
    expect(await prisma.order.count()).toBe(1);
    expect(await status()).toBe("WON");
  });

  it("E-Mail ohne Angebot → „E-Mail gesendet“; nach „Rechnung gesendet“ stuft eine E-Mail nicht zurück; „Rechnung gesendet“ manuell wählbar", async () => {
    await send("EMAIL");
    expect(await status()).toBe("EMAIL_SENT");
    expect(await setLeadStatus(agentId, contactId, "INVOICE_SENT")).toEqual({ ok: true });
    const p = await prisma.product.create({ data: { name: "Zink", price: 9.9, vatRate: 7 } });
    await addOfferItem(agentId, contactId, p.id);
    await send("EMAIL");
    expect(await status()).toBe("INVOICE_SENT");
  });

  it("Testmodus ohne Postfach: Versand simuliert (SIMULATED), Status wechseln trotzdem; echtes SMTP hat Vorrang", async () => {
    setMessagingForTests({ EMAIL: demoProvider("EMAIL") });
    const p = await prisma.product.create({ data: { name: "Omega-3", price: 29.9, vatRate: 7 } });
    await addOfferItem(agentId, contactId, p.id);
    const d = await draftMessage(contactId, "EMAIL", "Jonas");
    expect(d).toMatchObject({ configured: true, simulated: true });
    await send("EMAIL");
    expect(await status()).toBe("OFFER_SENT");
    const inv = await createInvoice(agentId, { contactId, fromOffer: true });
    if (!inv.ok) throw new Error();
    await send("RECHNUNG", inv.id);
    expect(await status()).toBe("INVOICE_SENT");
    const acts = await prisma.activity.findMany({ where: { contactId, type: { in: ["EMAIL", "INVOICE"] }, delivery: { not: null } } });
    expect(acts.map((a) => a.delivery)).toEqual(["SIMULATED", "SIMULATED"]);

    expect(mailDemoEnabled({ MAIL_DEMO: "1" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(mailDemoEnabled({ DEMO_SEED: "1" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(mailDemoEnabled({ DEMO_SEED: "1", MAIL_DEMO: "0" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(mailDemoEnabled({} as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
});
