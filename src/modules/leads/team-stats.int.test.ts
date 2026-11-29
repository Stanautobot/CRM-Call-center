import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setMessagingForTests } from "@/messaging";
import { demoProvider } from "@/messaging/demo";
import { dial } from "@/modules/calls/service";
import { draftMessage, sendMessage } from "@/modules/messages/service";
import { createInvoice } from "@/modules/invoices/service";
import { confirmPayment, listInvoicesForAdmin } from "@/modules/invoices/payment";
import { addOfferItem } from "./offer-items";
import { teamStats } from "./team-stats";

describe("Administrator: Team-Statistik und Rechnungsliste", () => {
  let anna: string;
  let boris: string;
  let adminId: string;
  const period = () => ({ from: new Date(Date.now() - 3600_000), to: new Date(Date.now() + 3600_000) });
  beforeEach(async () => {
    await resetDb();
    anna = (await makeAgent("Anna", "101")).id;
    boris = (await makeAgent("Boris", "102")).id;
    adminId = (await prisma.user.create({ data: { name: "Admin", email: "a@x.de", role: "ADMIN", passwordHash: "x" } })).id;
    setMessagingForTests({ EMAIL: demoProvider("EMAIL") });
  });
  afterEach(() => setMessagingForTests({}));

  it("Kennzahlen je Operator + Summe; Rechnungen mit Versand- und Zahlungsstand, Filter", async () => {
    const c = await makeContact("+493514000137", { lastName: "Müller", consent: true });
    await prisma.contact.update({ where: { id: c.id }, data: { email: "m@example.de", ownerId: anna } });
    await dial({ agentId: anna, number: "0351 4000137" });
    await dial({ agentId: anna, number: "0351 4000137" });
    await dial({ agentId: boris, number: "0351 4000137" });
    const p = await prisma.product.create({ data: { name: "Omega-3", price: 29.9, vatRate: 7 } });
    await addOfferItem(anna, c.id, p.id);
    const inv = await createInvoice(anna, { contactId: c.id, fromOffer: true });
    if (!inv.ok) throw new Error();
    const d = await draftMessage(c.id, "RECHNUNG", "Anna", null, inv.id);
    await sendMessage(anna, { contactId: c.id, kind: "RECHNUNG", subject: d!.subject, body: d!.body, invoiceId: inv.id });
    const inv2 = await createInvoice(boris, { contactId: c.id, description: "Beratung", gross: 50 });
    if (!inv2.ok) throw new Error();

    let list = await listInvoicesForAdmin({ status: "open" });
    expect(list.rows.map((r) => r.number).sort()).toEqual([inv.number, inv2.number].sort());
    expect(list.rows.find((r) => r.id === inv.id)?.sent?.delivery).toBe("SIMULATED");
    expect(list.rows.find((r) => r.id === inv2.id)?.sent).toBeNull();
    expect(list.sums).toEqual({ open: { count: 2, amount: 79.9 }, paid: { count: 0, amount: 0 } });
    expect((await listInvoicesForAdmin({ status: "all", userId: boris })).rows.map((r) => r.id)).toEqual([inv2.id]);
    expect((await listInvoicesForAdmin({ status: "all", q: "Beratung" })).rows.map((r) => r.id)).toEqual([inv2.id]);

    await confirmPayment(adminId, inv.id);
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: c.id } })).leadStatus).toBe("WON");
    list = await listInvoicesForAdmin({ status: "paid" });
    expect(list.rows.map((r) => r.id)).toEqual([inv.id]);
    expect(list.rows[0].paidBy?.name).toBe("Admin");

    const s = await teamStats(period());
    const a = s.rows.find((r) => r.name === "Anna")!;
    const b = s.rows.find((r) => r.name === "Boris")!;
    expect(a).toMatchObject({ calls: 2, invoicesCreated: 1, invoicesSent: 1, orders: 1, revenue: 29.9, openInvoices: 0 });
    expect(b).toMatchObject({ calls: 1, invoicesCreated: 1, invoicesSent: 0, orders: 0, openInvoices: 1, openAmount: 50 });
    expect(s.total).toMatchObject({ calls: 3, invoicesCreated: 2, orders: 1, revenue: 29.9, openAmount: 50 });
    expect(s.rows[0].name).toBe("Anna"); // sortiert nach Anrufen
    // anderer Zeitraum: Zählwerte 0, offene Rechnungen bleiben
    const old = await teamStats({ from: new Date("2020-01-01"), to: new Date("2020-01-02") });
    expect(old.total).toMatchObject({ calls: 0, orders: 0, openAmount: 50 });
  });
});
