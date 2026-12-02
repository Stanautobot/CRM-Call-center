import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

async function xlsx(rows: string[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("x");
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("Admin-Reiter: New Leads for Operator, New Leads Email, Leads from WS, Produkte — nur für Administrator", async ({ page }) => {
  await login(page, "admin@demo.local");
  for (const name of ["New Leads for Operator", "New Leads Email", "Leads from WS", "Produkte"]) await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL(/\/login/);
  await login(page, "agent2@demo.local");
  await expect(page.getByRole("link", { name: "New Leads for Operator", exact: true })).toHaveCount(0);
  expect((await page.goto("/agent/pool/operator"))?.url()).toMatch(/forbidden=1/);
  expect((await page.goto("/agent/products"))?.url()).toMatch(/forbidden=1/);
  expect((await page.request.post("/api/leads/import", { multipart: { mode: "preview" } })).status()).toBe(403);
});

test("Postfächer: Administrator trägt Absenderadresse je Operator ein (nur eigene Domain)", async ({ page }) => {
  await login(page, "admin@demo.local");
  const box = page.getByTestId("mailboxes");
  await expect(box).toContainText("e2e.local");
  const rowL = box.locator('[data-mailbox="Laura Schmidt"]');
  await rowL.getByRole("textbox").fill("laura@gmail.com");
  await rowL.getByRole("button", { name: "Speichern" }).click();
  await expect(rowL.getByRole("status")).toContainText("eigenen Domain");
  await rowL.getByRole("textbox").fill("laura@e2e.local");
  await rowL.getByRole("button", { name: "Speichern" }).click();
  await expect(rowL.getByRole("status")).toContainText("Gespeichert");
  expect((await db.user.findUniqueOrThrow({ where: { email: "agent5@demo.local" } })).mailFrom).toBe("laura@e2e.local");
  await db.user.update({ where: { email: "agent5@demo.local" }, data: { mailFrom: null } });
});

test("Excel-Import im Einheitsformat → Vorschau → auf zwei Operatoren verteilen → beim Operator sichtbar", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.getByRole("link", { name: "New Leads for Operator", exact: true }).click();
  await expect(page.getByTestId("template-download")).toHaveAttribute("href", "/api/leads/template");
  const tpl = await page.request.get("/api/leads/template");
  expect(tpl.headers()["content-type"]).toContain("spreadsheetml");
  const file = await xlsx([
    ["Vorname", "Nachname", "Telefon", "Telefon 2", "E-Mail", "Straße", "PLZ", "Ort", "Sprache", "Einwilligung", "Einwilligungsdatum", "Einwilligungsquelle", "Nachweis", "Notiz", "Firma", "Geburtstag", "Lieblingsprodukt"],
    ["Ida", "ImportEins", "0351 7770001", "", "ida@example.de", "Weg 1", "01067", "Dresden", "de", "ja", "01.11.2026", "Web", "DOI", "Excel", "Ida GmbH", "02.03.1970", "Magnesium"],
    ["Ina", "ImportZwei", 4935177700020 as unknown as string, "", "", "", "", "", "de", "", "", "", "", "", "", "", ""],
    ["Kein", "Telefon", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ]);
  // Altes Excel-Format: verständlicher Hinweis statt stiller Fehler
  await page.getByTestId("import-file").setInputFiles({ name: "alt.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("x") });
  await expect(page.getByTestId("lead-import").getByRole("alert")).toContainText(".xlsx");
  await page.getByTestId("import-file").setInputFiles({ name: "neue-leads.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: file });
  // Prüfung startet sofort nach der Auswahl; Suche heißt „Suchen“ (nicht „Anwenden“), damit sie nicht mit dem Import verwechselt wird
  await expect(page.getByTestId("import-file-name")).toHaveText("neue-leads.xlsx");
  await expect(page.getByTestId("pool-search")).toHaveText(/Suchen/);
  await expect(page.getByTestId("import-summary")).toContainText("2 von 3 Zeilen gültig");
  await expect(page.getByTestId("import-summary")).toContainText("Geburtstag → Weitere Angaben");
  await expect(page.getByTestId("import-errors")).toContainText("Zeile 4");
  // Fehlerzeilen als Excel: Originalspalten + „Fehler“
  const dl = page.waitForEvent("download");
  await page.getByTestId("download-errors").click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe("neue-leads-fehler.xlsx");
  const ewb = new ExcelJS.Workbook();
  await ewb.xlsx.load((await readFile((await d.path())!)) as unknown as ArrayBuffer);
  const ews = ewb.worksheets[0];
  expect(ews.getRow(1).getCell(1).value).toBe("Vorname");
  expect(String(ews.getRow(1).getCell(18).value)).toBe("Fehler");
  expect(ews.getRow(2).getCell(2).value).toBe("Telefon");
  expect(String(ews.getRow(2).getCell(18).value)).toContain("Zeile 4");
  expect(ews.rowCount).toBe(2);
  // Alle Kunden der Datei haben eingewilligt → Einwilligung wird gespeichert
  await page.getByTestId("consent-all").locator("input").check();
  const picker = page.getByTestId("lead-import").getByTestId("owner-picker");
  await picker.getByLabel("Anna Becker").check();
  await picker.getByLabel("Jonas Wagner").check();
  await page.getByTestId("import-run").click();
  await expect(page.getByTestId("import-result")).toContainText("2 neu");
  await expect(page.getByTestId("import-result")).toContainText("Einwilligungen gespeichert: 2");
  const [a, b] = await Promise.all([db.contact.findFirstOrThrow({ where: { lastName: "ImportEins" }, include: { owner: true } }), db.contact.findFirstOrThrow({ where: { lastName: "ImportZwei" }, include: { owner: true } })]);
  expect(new Set([a.owner?.email, b.owner?.email])).toEqual(new Set(["agent1@demo.local", "agent2@demo.local"]));
  expect(a).toMatchObject({ city: "Dresden", source: "EXCEL_IMPORT" });
  expect(await db.phone.findFirst({ where: { contactId: b.id } })).toMatchObject({ e164: "+4935177700020" });
  expect(await db.consent.findFirst({ where: { contactId: b.id, status: "GRANTED" } })).toMatchObject({ source: "Import: neue-leads.xlsx (Sammelbestätigung)" });

  // Operator sieht alle Angaben aus der Datei in der Kundenkarte
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL(/\/login/);
  await login(page, a.owner!.email);
  await page.goto(`/agent/leads?q=${a.customerNo}&open=${a.id}`);
  const card = page.getByTestId("lead-card");
  await expect(card).toContainText("Ida GmbH");
  const extra = card.getByTestId("card-file-data");
  for (const t of ["Geburtstag", "02.03.1970", "Lieblingsprodukt", "Magnesium", "Excel", "neue-leads.xlsx"]) await expect(extra).toContainText(t);
  await expect(page.locator(`tr[data-lead="${a.id}"]`)).toContainText("Excel"); // Notiz = Kommentar in der Tabelle
});

test("New Leads Email: Lead erfassen → nicht zugewiesen → einem Operator zuweisen", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.getByRole("link", { name: "New Leads Email", exact: true }).click();
  const f = page.getByTestId("inbound-form");
  await f.locator("summary").click();
  await f.getByLabel("Vorname").fill("Emil");
  await f.getByLabel("Nachname").fill("Mailanfrage");
  await f.getByLabel("E-Mail").fill("emil.mail@example.de");
  await f.getByLabel("Nachricht / Notiz").fill("Bitte Infos zu Omega-3");
  await page.getByTestId("inbound-save").click();
  await expect(page.getByTestId("inbound-result")).toContainText("angelegt");
  const row = page.getByTestId("pool-table").locator("tr", { hasText: "Mailanfrage" });
  await expect(row).toContainText("nicht zugewiesen");
  await row.getByTestId("select-lead").check();
  await page.getByTestId("assign-bar").getByLabel("Laura Schmidt").check();
  await page.getByTestId("assign").click();
  await expect(page.getByTestId("assign-result")).toContainText("1 Leads zugewiesen");
  await expect(page.getByTestId("pool-table").locator("tr", { hasText: "Mailanfrage" })).toHaveCount(0); // Filter „nicht zugewiesen“
  const c = await db.contact.findFirstOrThrow({ where: { lastName: "Mailanfrage" }, include: { owner: true } });
  expect(c).toMatchObject({ source: "EMAIL" });
  expect(c.owner?.email).toBe("agent5@demo.local");
});

test("Leads from WS: Hinweis zur Schnittstelle der Webseite, Lead von Hand", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.getByRole("link", { name: "Leads from WS", exact: true }).click();
  await expect(page.getByTestId("webhook-info")).toContainText("/api/leads/website");
  await expect(page.getByTestId("webhook-info")).toContainText("LEAD_WEBHOOK_SECRET");
  const f = page.getByTestId("inbound-form");
  await f.locator("summary").click();
  await f.getByLabel("Nachname").fill("Webformular");
  await f.getByLabel("Telefon").fill("0171 8889990");
  await page.getByTestId("inbound-save").click();
  await expect(page.getByTestId("pool-table")).toContainText("Webformular");
  expect((await page.request.post("/api/leads/website", { data: { phone: "0171 1" } })).status()).toBe(401);
});

test("Produkte: Lieferant anlegen, Produkt von Hand, Excel-Import, Produkt beim Operator wählbar", async ({ page }) => {
  await login(page, "admin@demo.local");
  await page.getByRole("link", { name: "Produkte", exact: true }).click();
  await expect(page.getByTestId("suppliers")).toContainText("VitalPlus Großhandel GmbH");
  const newSup = page.getByTestId("suppliers").locator("details").last();
  await newSup.locator("summary").click();
  await newSup.getByLabel("Name", { exact: true }).fill("NaturWerk AG");
  await newSup.getByLabel("API-Adresse (https)").fill("https://api.naturwerk.example/products");
  await newSup.getByLabel("API-Schlüssel: Name der Umgebungsvariable").fill("SUPPLIER_NATURWERK_KEY");
  await newSup.getByTestId("supplier-save").click();
  await expect(page.getByTestId("suppliers").locator('[data-supplier="NaturWerk AG"]')).toContainText("API ✓");

  const form = page.getByTestId("product-form");
  await form.getByLabel("Produkt").fill("Ashwagandha 90 Kapseln");
  await form.getByLabel("Artikelnummer").fill("NW-001");
  await form.getByLabel("Preis (brutto)").fill("22,90");
  await form.getByLabel("Lieferant").selectOption({ label: "NaturWerk AG" });
  await page.getByTestId("product-save").click();
  await expect(page.getByTestId("catalog-table").locator('[data-product="Ashwagandha 90 Kapseln"]')).toContainText("NaturWerk AG");

  const file = await xlsx([
    ["Artikelnummer", "Name", "Preis", "USt", "Lieferant", "Aktiv"],
    ["NW-002", "Kurkuma 60 Kapseln", "18,90", "7", "NaturWerk AG", "ja"],
    ["NW-001", "Ashwagandha 90 Kapseln (neu)", "21,90", "7", "NaturWerk AG", "ja"],
    ["NW-003", "Ohne Steuer", "5", "16", "", ""],
  ]);
  await page.getByTestId("product-file").setInputFiles({ name: "produkte.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: file });
  await page.getByTestId("product-preview").click();
  await expect(page.getByTestId("product-preview-summary")).toContainText("2 von 3 Zeilen gültig");
  await page.getByTestId("product-import-run").click();
  await expect(page.getByTestId("product-import-result")).toContainText("1 neu, 1 aktualisiert");
  const p = await db.product.findUniqueOrThrow({ where: { sku: "NW-001" } });
  expect([p.name, Number(p.price), p.origin]).toEqual(["Ashwagandha 90 Kapseln (neu)", 21.9, "EXCEL"]);

  // Export von Supliful (CSV, Preise in USD, mehrzeilige Beschreibung): erkannt, Kurs angeben, alles übernommen
  const H = ["Title", "Custom SKU", "Supliful SKU", "Retail Price (USD)", "Cost Price (USD)", "Status", "Description (text)", "Description (HTML)", "Main image", "Image 2", "Supplement Facts image", "Supliful product page"];
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const csv =
    "\ufeff" +
    [H, ["Cognitive Support E2E", "STANI-CS-E2E", "JTP32E2E", "29.9", "8.45", "Not published", "Unterstützt die normale\nGehirnfunktion.\n\nIngredients: ...", "<p>x</p>", "https://storage.example.com/cs.jpeg", "", "", "https://app.supliful.com/myproducts/e2e"]]
      .map((r) => r.map(q).join(","))
      .join("\n");
  await page.getByTestId("product-file").setInputFiles({ name: "supliful_all_products_export.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByTestId("product-supliful")).toBeVisible();
  await page.getByTestId("product-rate").locator("input").fill("0,9");
  await page.getByTestId("product-import-run").click();
  await expect(page.getByTestId("product-import-result")).toContainText("1 neu");
  const sp = await db.product.findUniqueOrThrow({ where: { sku: "STANI-CS-E2E" }, include: { supplier: true } });
  expect([Number(sp.price), Number(sp.costPrice), Number(sp.vatRate), sp.externalId, sp.supplier?.name, sp.imageUrl, sp.productUrl]).toEqual([26.91, 7.61, 7, "JTP32E2E", "Supliful", "https://storage.example.com/cs.jpeg", "https://app.supliful.com/myproducts/e2e"]);
  expect(sp.description).toContain("Gehirnfunktion");
  await page.reload();
  await expect(page.getByTestId("catalog-table").locator('[data-product="Cognitive Support E2E"]')).toContainText("26,91");

  // Löschen: alle Produkte des Lieferanten „Supliful“ auswählen → löschen
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("catalog-select-by").selectOption({ label: "Lieferant: Supliful" });
  await expect(page.getByTestId("catalog-bulk")).toContainText("1 ausgewählt");
  await page.getByTestId("catalog-delete").click();
  await expect(page.getByTestId("catalog-delete-result")).toContainText("Gelöscht: 1");
  await expect(page.getByTestId("catalog-table").locator('[data-product="Cognitive Support E2E"]')).toHaveCount(0);
  expect(await db.product.count({ where: { sku: "STANI-CS-E2E" } })).toBe(0);

  // beim Operator im Angebot wählbar
  await page.goto("/agent/leads");
  await expect(page.locator('[data-testid="lead-table"] > tr[data-lead]').first().getByTestId("lead-product").locator("option", { hasText: "Kurkuma 60 Kapseln" })).toHaveCount(1);
});
