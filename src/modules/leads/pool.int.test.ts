import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { parseSheet } from "./parse";
import { guessMapping } from "./mapping";
import { importLeads } from "./import";
import { assignLeads, createInboundLead, listPool } from "./pool";
import { POST as websiteHook } from "@/app/api/leads/website/route";

async function xlsx(rows: string[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Leads");
  rows.forEach((r) => ws.addRow(r));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
const HEAD = ["Vorname", "Nachname", "Telefon", "Telefon 2", "E-Mail", "Straße", "PLZ", "Ort", "Sprache", "Einwilligung", "Einwilligungsdatum", "Einwilligungsquelle", "Nachweis", "Notiz"];

describe("Administrator: neue Leads importieren, je Herkunft verteilen, Webformular", () => {
  let adminId: string;
  let anna: string;
  let boris: string;
  beforeEach(async () => {
    await resetDb();
    adminId = (await prisma.user.create({ data: { name: "Admin", email: "a@x.de", role: "ADMIN", passwordHash: "x" } })).id;
    anna = (await makeAgent("Anna", "101")).id;
    boris = (await makeAgent("Boris", "102")).id;
  });

  it("Import in Teilen (from/to, turnStart): alle Zeilen genau einmal, Reihum-Verteilung läuft über die Teile weiter", async () => {
    const rows = Array.from({ length: 7 }, (_, i) => ["V" + i, "Teil" + i, `0351 55500${10 + i}`, "", "", "", "", "", "", "", "", "", "", ""]);
    const sheet = await parseSheet(await xlsx([HEAD, ...rows]), "teile.xlsx");
    const m = guessMapping(sheet.headers);
    let created = 0;
    for (let from = 0; from < 7; from += 3) {
      const r = await importLeads(sheet, m, { userId: adminId, source: "EXCEL_IMPORT", sourceRef: "teile.xlsx", owners: [anna, boris], from, to: from + 3, turnStart: created });
      created += r.created;
    }
    expect(created).toBe(7);
    expect(await prisma.contact.count({ where: { sourceRef: "teile.xlsx", ownerId: anna } })).toBe(4);
    expect(await prisma.contact.count({ where: { sourceRef: "teile.xlsx", ownerId: boris } })).toBe(3);
  });

  it("Excel im Einheitsformat: Adresse übernommen, reihum auf Operatoren verteilt, Fehlerzeilen ausgelassen", async () => {
    const sheet = await parseSheet(
      await xlsx([
        HEAD,
        ["Anna", "Alt", "0351 1111111", "", "a@a.de", "Hauptstr. 1", "01067", "Dresden", "de", "ja", "01.11.2026", "Web", "DOI-1", "Omega-3"],
        ["Bert", "Bauer", "0351 2222222", "", "", "", "", "", "ru", "", "", "", "", ""],
        ["Carl", "Christ", "0351 3333333", "", "", "", "", "", "", "", "", "", "", ""],
        ["Ohne", "Nummer", "", "", "", "", "", "", "", "", "", "", "", ""],
      ]),
      "leads.xlsx",
    );
    const r = await importLeads(sheet, guessMapping(sheet.headers), { userId: adminId, source: "EXCEL_IMPORT", sourceRef: "leads.xlsx", owners: [anna, boris] });
    expect(r).toMatchObject({ created: 3, errors: [{ row: 5, reason: "NO_CONTACT" }] });
    expect(r.assigned).toEqual({ [anna]: 2, [boris]: 1 });
    const a = await prisma.contact.findFirstOrThrow({ where: { lastName: "Alt" }, include: { consents: true } });
    expect(a).toMatchObject({ street: "Hauptstr. 1", zip: "01067", city: "Dresden", ownerId: anna, source: "EXCEL_IMPORT", notes: "Omega-3" });
    expect(a.consents).toHaveLength(1);
    expect((await prisma.contact.findFirstOrThrow({ where: { lastName: "Bauer" } })).locale).toBe("ru");
  });

  it("ohne Operator: nicht zugewiesen im Pool „operator“, dann reihum zuweisen; Operator sieht sie erst danach", async () => {
    const sheet = { headers: ["Vorname", "Nachname", "Telefon"], rows: [["A", "Eins", "0351 4444441"], ["B", "Zwei", "0351 4444442"], ["C", "Drei", "0351 4444443"]] };
    await importLeads(sheet, guessMapping(sheet.headers), { userId: adminId, source: "EXCEL_IMPORT", sourceRef: "x.xlsx" });
    let pool = await listPool("operator", { unassigned: true });
    expect(pool.counts).toEqual({ unassigned: 3, all: 3 });
    expect(await prisma.contact.count({ where: { ownerId: anna } })).toBe(0);
    const r = await assignLeads(adminId, pool.rows.map((c) => c.id), [anna, boris]);
    expect(r).toMatchObject({ ok: true, perOwner: { [anna]: 2, [boris]: 1 } });
    pool = await listPool("operator", { unassigned: true });
    expect(pool.total).toBe(0);
    expect(await prisma.activity.count({ where: { type: "OWNER_CHANGE" } })).toBe(3);
    expect(await assignLeads(adminId, ["x"], ["unknown"])).toEqual({ ok: false, error: "INVALID" });
  });

  it("E-Mail- und Webformular-Leads in eigenen Pools; bekannter Kontakt → kein Duplikat, Nachricht als Kommentar", async () => {
    await createInboundLead("EMAIL", { name: "Erika Mustermann", email: "erika@example.de", message: "Bitte Angebot Magnesium" });
    await createInboundLead("WEBSITE", { firstName: "Willi", lastName: "Web", phone: "0171 5550000", consent: "ja" });
    expect((await listPool("email")).rows.map((c) => c.lastName)).toEqual(["Mustermann"]);
    expect((await listPool("website")).rows.map((c) => c.lastName)).toEqual(["Web"]);
    expect((await listPool("operator")).total).toBe(0);
    const w = await prisma.contact.findFirstOrThrow({ where: { lastName: "Web" }, include: { consents: true } });
    expect(w.consents).toHaveLength(1);
    const existing = await makeContact("+493514000137", { lastName: "Bekannt" });
    const r = await createInboundLead("WEBSITE", { phone: "0351 4000137", message: "Noch eine Frage" });
    expect(r).toMatchObject({ ok: true, existing: true, id: existing.id });
    expect(await prisma.activity.findFirstOrThrow({ where: { contactId: existing.id, type: "COMMENT" } })).toMatchObject({ body: "Noch eine Frage" });
    expect(await createInboundLead("WEBSITE", { name: "Nur Name" })).toEqual({ ok: false, error: "NO_CONTACT" });
  });

  it("Webhook der Webseite: ohne/falsches Secret 401, mit Secret 201 (neu) bzw. 200 (bekannt)", async () => {
    const call = (auth: string | null, body: unknown) =>
      websiteHook(new Request("http://x/api/leads/website", { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) }));
    process.env.LEAD_WEBHOOK_SECRET = "";
    expect((await call("x", { phone: "0171 1" })).status).toBe(401);
    process.env.LEAD_WEBHOOK_SECRET = "geheim-geheim-geheim-1";
    expect((await call("falsch-falsch-falsch-1", { phone: "0171 1234567" })).status).toBe(401);
    const ok = await call("geheim-geheim-geheim-1", { name: "Frida Form", phone: "0171 1234567", email: "frida@example.de", message: "Rückruf bitte", product: "Omega-3" });
    expect(ok.status).toBe(201);
    const c = await prisma.contact.findFirstOrThrow({ where: { lastName: "Form" } });
    expect(c).toMatchObject({ source: "WEBSITE", ownerId: null, notes: "Produkt: Omega-3\nRückruf bitte" });
    expect((await call("geheim-geheim-geheim-1", { email: "frida@example.de" })).status).toBe(200);
    expect((await call("geheim-geheim-geheim-1", { name: "x" })).status).toBe(422);
    process.env.LEAD_WEBHOOK_SECRET = "";
  });
});
