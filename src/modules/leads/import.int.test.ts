import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { parseSheet } from "./parse";
import { guessMapping } from "./mapping";
import { importLeads } from "./import";

async function xlsx(rows: (string | Date)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Leads");
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("Lead-Import (DB)", () => {
  let userId: string;
  beforeEach(async () => {
    await resetDb();
    userId = (await makeAgent("Sup", "200")).id;
  });

  it("Excel: neue Kontakte + Einwilligung, bestehende Nummer nicht doppelt, Fehlerbericht, Kampagne", async () => {
    const existing = await makeContact("+493514009999", { lastName: "Bestand" });
    const campaign = await prisma.campaign.create({ data: { name: "Winter", status: "ACTIVE" } });
    const buf = await xlsx([
      ["Vorname", "Nachname", "Telefon", "E-Mail", "Einwilligung", "Einwilligungsdatum", "Nachweis"],
      ["Anna", "Müller", "0351 4001234", "anna@example.de", "ja", new Date(Date.UTC(2026, 2, 1)), "DOI-1"],
      ["Boris", "Iwanow", "+49 151 22223333", "", "nein", "", ""],
      ["Kaputt", "Nummer", "123", "", "", "", ""],
      ["Doppelt", "InDatei", "0351/4001234", "", "", "", ""],
      ["Schon", "Da", "0351 4009999", "", "ja", "02.03.2026", ""],
    ]);
    const sheet = await parseSheet(buf, "leads.xlsx");
    expect(sheet.rows).toHaveLength(5);
    const report = await importLeads(sheet, guessMapping(sheet.headers), {
      userId,
      source: "PARTNER",
      sourceRef: "Partner Muster GmbH",
      campaignId: campaign.id,
    });

    expect(report).toMatchObject({ total: 5, created: 2, existing: 1, addedToCampaign: 3, consents: 2 });
    expect(report.errors.map((e) => [e.row, e.reason])).toEqual([
      [4, "NO_VALID_PHONE"],
      [5, "DUPLICATE_IN_FILE"],
    ]);
    expect(await prisma.contact.count()).toBe(3);

    const anna = await prisma.contact.findFirstOrThrow({ where: { lastName: "Müller" }, include: { consents: true, phones: true } });
    expect(anna).toMatchObject({ source: "PARTNER", sourceRef: "Partner Muster GmbH", email: "anna@example.de" });
    expect(anna.consents[0]).toMatchObject({ type: "CALLS", status: "GRANTED", proof: "DOI-1", source: "Partner: Partner Muster GmbH" });
    expect(anna.phones[0]).toMatchObject({ e164: "+493514001234", isPrimary: true });
    expect((await prisma.consent.count({ where: { contactId: existing.id } }))).toBe(1);
  });

  it("CSV mit Semikolon und BOM; zweiter Import derselben Datei erzeugt keine Duplikate", async () => {
    const csv = Buffer.from("﻿Name;Telefon;Einwilligung;Datum Einwilligung\nOlga Petrova;0171 2345678;ja;15.01.2026\n");
    const sheet = await parseSheet(csv, "web.csv");
    expect(sheet.headers).toEqual(["Name", "Telefon", "Einwilligung", "Datum Einwilligung"]);
    const mapping = guessMapping(sheet.headers);
    mapping[3] = "consentDate"; // Spalte manuell zugeordnet
    const r1 = await importLeads(sheet, mapping, { userId, source: "WEBSITE", sourceRef: "web.csv" });
    const r2 = await importLeads(sheet, mapping, { userId, source: "WEBSITE", sourceRef: "web.csv" });
    expect(r1).toMatchObject({ created: 1, consents: 1 });
    expect(r2).toMatchObject({ created: 0, existing: 1 });
    expect(await prisma.contact.count()).toBe(1);
    expect(await prisma.contact.findFirst()).toMatchObject({ firstName: "Olga", lastName: "Petrova" });
  });

  it("unbekanntes Format wird abgelehnt", async () => {
    await expect(parseSheet(Buffer.from("x"), "leads.pdf")).rejects.toThrow("UNSUPPORTED_FORMAT");
  });

  it("alle Spalten werden übernommen: bekannte Felder, Excel-Zahlen als Telefon, nur E-Mail, übrige Spalten als „Weitere Angaben“; Bestandskunde wird ergänzt", async () => {
    const existing = await makeContact("+4917055554444", { lastName: "Bestand" });
    const buf = await xlsx([
      ["Vorname", "Nachname", "Telefon", "E-Mail", "Firma", "Land", "WhatsApp", "Notiz", "Geburtstag", "Produktinteresse", ""],
      ["Anna", "Müller", 491701234567 as unknown as string, "anna@example.de", "Muster GmbH", "Österreich", "0171 9998887", "Bitte vormittags", "01.02.1980", "Omega-3", "Extra ohne Kopf"],
      ["Nur", "Mail", "", "nur@example.de", "", "", "", "", "", "Vitamin D", ""],
      ["Bestand", "Neu", "+49 170 5555 4444", "bestand@example.de", "", "", "", "Ruft zurück", "05.05.1975", "", ""],
    ]);
    const sheet = await parseSheet(buf, "kunden.xlsx");
    const report = await importLeads(sheet, guessMapping(sheet.headers), { userId, source: "EXCEL_IMPORT", sourceRef: "kunden.xlsx" });
    expect(report).toMatchObject({ created: 2, existing: 1, errors: [] });

    const anna = await prisma.contact.findFirstOrThrow({ where: { lastName: "Müller" }, include: { phones: true, company: true } });
    expect(anna.phones[0].e164).toBe("+491701234567");
    expect(anna).toMatchObject({ country: "AT", whatsapp: "+491719998887", notes: "Bitte vormittags", leadComment: "Bitte vormittags", leadCommentById: userId });
    expect(anna.company?.name).toBe("Muster GmbH");
    expect((anna.importData as { label: string; value: string }[]).map((e) => [e.label, e.value])).toEqual([
      ["Geburtstag", "01.02.1980"],
      ["Produktinteresse", "Omega-3"],
      ["Spalte 11", "Extra ohne Kopf"],
    ]);

    const mail = await prisma.contact.findFirstOrThrow({ where: { email: "nur@example.de" }, include: { phones: true } });
    expect(mail.phones).toHaveLength(0);

    const b = await prisma.contact.findUniqueOrThrow({ where: { id: existing.id } });
    expect(b).toMatchObject({ lastName: "Bestand", email: "bestand@example.de", notes: "Ruft zurück" });
    expect((b.importData as { label: string }[]).map((e) => e.label)).toEqual(["Geburtstag"]);
    expect(await prisma.activity.count({ where: { contactId: existing.id, type: "COMMENT", body: "Ruft zurück" } })).toBe(1);
  });

  it("Sammelbestätigung Einwilligung: neue und bestehende Kunden bekommen eine, Widerruf/Nicht anrufen nicht; erneuter Import ohne Duplikate", async () => {
    const old = await makeContact("+493514007777", { lastName: "Altkunde" });
    const revoked = await makeContact("+493514008888", { lastName: "Widerruf" });
    await prisma.consent.create({ data: { contactId: revoked.id, type: "CALLS", status: "REVOKED", source: "Telefon", revokedAt: new Date() } });
    const buf = await xlsx([
      ["Vorname", "Nachname", "Telefon", "Einwilligung", "Einwilligungsdatum", "Notiz", "Extra"],
      ["Neu", "Kunde", "0351 4006666", "", "", "Notiz A", "X"],
      ["Mit", "Datum", "0351 4005555", "ja", "", "", ""],
      ["Alt", "Altkunde", "0351 4007777", "", "", "Notiz B", "Y"],
      ["W", "Widerruf", "0351 4008888", "", "", "", ""],
    ]);
    const sheet = await parseSheet(buf, "zustimmung.xlsx");
    const opt = { userId, source: "EXCEL_IMPORT" as const, sourceRef: "zustimmung.xlsx", consentAll: { confirmedBy: "Admin" } };
    const r1 = await importLeads(sheet, guessMapping(sheet.headers), opt);
    expect(r1).toMatchObject({ created: 2, existing: 2, consents: 3 });
    const neu = await prisma.contact.findFirstOrThrow({ where: { lastName: "Kunde" }, include: { consents: true } });
    expect(neu.consents[0]).toMatchObject({ status: "GRANTED", type: "CALLS", source: "Import: zustimmung.xlsx (Sammelbestätigung)" });
    expect(neu.consents[0].proof).toContain("Bestätigt durch Admin");
    expect(await prisma.consent.count({ where: { contactId: old.id, status: "GRANTED" } })).toBe(1);
    expect(await prisma.consent.count({ where: { contactId: revoked.id, status: "GRANTED" } })).toBe(0);

    // dieselbe Datei noch einmal: keine doppelten Einwilligungen, Notizen, weiteren Angaben
    const r2 = await importLeads(sheet, guessMapping(sheet.headers), opt);
    expect(r2).toMatchObject({ created: 0, existing: 4, consents: 0 });
    const a = await prisma.contact.findUniqueOrThrow({ where: { id: old.id } });
    expect(a.notes).toBe("Notiz B");
    expect((a.importData as unknown[]).length).toBe(1);
    expect(await prisma.activity.count({ where: { contactId: old.id, type: "COMMENT" } })).toBe(1);
  });
});
