import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setLeadComment } from "@/modules/leads/fields";
import { listLeads } from "@/modules/leads/status";
import { createInvoice, invoiceDraft } from "@/modules/invoices/service";
import { importLeads } from "@/modules/leads/import";
import { guessMapping } from "@/modules/leads/mapping";

describe("Kundennummer, Kommentar-Zeitstempel, USt. je Produkt (DB)", () => {
  beforeEach(async () => {
    await resetDb();
    await prisma.$executeRawUnsafe(`ALTER SEQUENCE "Contact_customerNo_seq" RESTART WITH 10001`);
  });

  it("jeder Kontakt bekommt automatisch eine eindeutige 5-stellige Nummer — auch beim Import", async () => {
    const a = await makeContact("+493514000137");
    const b = await makeContact("+493514000138");
    const sheet = { headers: ["Name", "Telefon"], rows: [["C D", "0151 22223333"], ["E F", "0151 22223334"]] };
    await importLeads(sheet, guessMapping(sheet.headers), { userId: (await makeAgent()).id, source: "EXCEL_IMPORT", sourceRef: "x.csv" });
    const nos = (await prisma.contact.findMany({ orderBy: { customerNo: "asc" } })).map((c) => c.customerNo);
    expect(nos).toEqual([10001, 10002, 10003, 10004]);
    expect([a.customerNo, b.customerNo]).toEqual([10001, 10002]);
    // Suche nach Kundennummer (mit oder ohne #)
    expect((await listLeads({}, { q: "10002" })).rows.map((r) => r.id)).toEqual([b.id]);
    expect((await listLeads({}, { q: "#10001" })).rows.map((r) => r.id)).toEqual([a.id]);
    // eindeutig auf Datenbankebene
    await expect(prisma.contact.update({ where: { id: a.id }, data: { customerNo: 10002 } })).rejects.toThrow();
  });

  it("Kommentar speichert Zeitpunkt und Autor; Leeren entfernt beides", async () => {
    const agent = await makeAgent("Anna Becker", "101");
    const c = await makeContact("+493514000137");
    const at = new Date("2026-11-28T13:05:00Z");
    await setLeadComment(agent.id, c.id, "Möchte 3er-Pack", at);
    expect(await prisma.contact.findUniqueOrThrow({ where: { id: c.id }, include: { leadCommentBy: true } })).toMatchObject({
      leadComment: "Möchte 3er-Pack",
      leadCommentAt: at,
      leadCommentBy: { name: "Anna Becker" },
    });
    await setLeadComment(agent.id, c.id, "");
    expect(await prisma.contact.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ leadComment: null, leadCommentAt: null, leadCommentById: null });
  });

  it("Rechnung nutzt den USt.-Satz des Produkts (7 % Nahrungsergänzung) und enthält die Kundennummer", async () => {
    const agent = await makeAgent();
    const c = await makeContact("+493514000137");
    const p = await prisma.product.create({ data: { name: "Vitamin D3 + K2 Tropfen 50 ml", price: 24.9, vatRate: 7 } });
    await prisma.contact.update({ where: { id: c.id }, data: { productId: p.id } });
    expect(await invoiceDraft(c.id)).toMatchObject({ vatRate: 7, gross: 24.9 });
    const r = await createInvoice(agent.id, { contactId: c.id, description: p.name, gross: 107 });
    if (!r.ok) throw new Error();
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: r.id } });
    expect([Number(inv.vatRate), Number(inv.netAmount), Number(inv.vatAmount)]).toEqual([7, 100, 7]);
    expect(inv.recipient).toMatchObject({ customerNo: c.customerNo });
  });
});
