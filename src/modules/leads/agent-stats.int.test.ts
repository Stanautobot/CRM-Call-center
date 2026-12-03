import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setMessagingForTests } from "@/messaging";
import { demoProvider } from "@/messaging/demo";
import { dial } from "@/modules/calls/service";
import { draftMessage, sendMessage } from "@/modules/messages/service";
import { createInvoice } from "@/modules/invoices/service";
import { confirmPayment } from "@/modules/invoices/payment";
import { addOfferItem } from "./offer-items";
import { setLeadComment } from "./fields";
import { setLeadStatus } from "./status";
import { createLead } from "./create";
import { agentStats } from "./agent-stats";

describe("Dashboard des Operators (Startseite)", () => {
  let agentId: string;
  let otherId: string;
  let contactId: string;
  const period = () => ({ from: new Date(Date.now() - 3600_000), to: new Date(Date.now() + 3600_000) });
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent("Anna", "101")).id;
    otherId = (await makeAgent("Boris", "102")).id;
    contactId = (await makeContact("+493514000137", { lastName: "Müller", consent: true })).id;
    await prisma.contact.update({ where: { id: contactId }, data: { email: "m@example.de", ownerId: agentId } });
    setMessagingForTests({ EMAIL: demoProvider("EMAIL") });
  });
  afterEach(() => setMessagingForTests({}));

  it("zählt Anrufe, E-Mails, Angebote, Rechnungen, Bestellungen, Umsatz, neue Leads — nur eigene, nur im Zeitraum", async () => {
    await dial({ agentId, number: "0351 4000137" });
    await dial({ agentId, number: "0351 4000137" });
    await dial({ agentId: otherId, number: "0351 4000137" }); // anderer Operator
    const p = await prisma.product.create({ data: { name: "Omega-3", price: 29.9, vatRate: 7 } });
    await addOfferItem(agentId, contactId, p.id, { quantity: 2 });
    const send = async (kind: "EMAIL" | "RECHNUNG", invoiceId?: string) => {
      const d = await draftMessage(contactId, kind, "Anna", null, invoiceId ?? null);
      await sendMessage(agentId, { contactId, kind, subject: d!.subject, body: d!.body, invoiceId: invoiceId ?? null });
    };
    await send("EMAIL");
    const inv = await createInvoice(agentId, { contactId, fromOffer: true });
    if (!inv.ok) throw new Error();
    await send("RECHNUNG", inv.id);
    await setLeadComment(agentId, contactId, "Zahlt per Überweisung");
    await createLead(agentId, { lastName: "Neu", phone: "0171 2223334" });
    await setLeadStatus(agentId, contactId, "INVOICE_SENT"); // gleicher Status: zählt als Statusänderung? nein (kein Wechsel)

    let s = await agentStats(agentId, period());
    expect(s).toMatchObject({ calls: 2, emails: 1, offersSent: 1, invoicesCreated: 1, invoicesSent: 1, comments: 1, newLeads: 1, orders: 0, revenue: 0 });
    expect(s.openInvoices).toEqual({ count: 1, amount: 59.8 });
    expect(s.recent[0].type).toBeDefined();

    const admin = await prisma.user.create({ data: { name: "Admin", email: "a@x.de", role: "ADMIN", passwordHash: "x" } });
    await confirmPayment(admin.id, inv.id);
    s = await agentStats(agentId, period());
    expect(s).toMatchObject({ orders: 1, revenue: 59.8, openInvoices: { count: 0, amount: 0 } });

    // anderer Zeitraum → nichts
    const past = await agentStats(agentId, { from: new Date("2020-01-01"), to: new Date("2020-01-02") });
    expect(past).toMatchObject({ calls: 0, emails: 0, offersSent: 0, orders: 0, revenue: 0 });
    expect((await agentStats(otherId, period())).calls).toBe(1);
  });

  it("fällige Rückrufe (bis morgen) des Operators", async () => {
    await setLeadStatus(agentId, contactId, "MEETING_SCHEDULED", { callbackAt: new Date(Date.now() + 2 * 3600_000) });
    const s = await agentStats(agentId, period());
    expect(s.callbacksDue.map((c) => c.contact?.id)).toEqual([contactId]);
  });
});
