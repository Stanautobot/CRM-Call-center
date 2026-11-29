import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

test("Agent kann Kampagnen und Import nicht öffnen", async ({ page }) => {
  await login(page, "agent2@demo.local");
  await page.goto("/campaigns");
  await expect(page).toHaveURL(/forbidden=1/);
  await page.goto("/import");
  await expect(page).toHaveURL(/forbidden=1/);
});

test("Supervisor sieht Kampagne mit Fortschritt; Kontakt öffnet die Karte in „Leads“", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.goto("/campaigns");
  await page.getByTestId("campaigns-table").getByRole("link").first().click();
  await expect(page.getByTestId("campaign-stats")).toBeVisible();
  const first = page.getByTestId("entries-table").getByRole("link").first();
  await expect(first).toHaveAttribute("href", /\/agent\/leads\?q=\d{5}&open=/);
  await first.click();
  await expect(page.getByTestId("lead-card")).toBeVisible();
});

test("Lead-Import CSV: Vorschau mit automatischer Zuordnung → Bericht mit Fehlern → Kampagne", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.goto("/import");
  const csv = [
    "Vorname;Nachname;Handy;E-Mail;Opt-In;Einwilligungsdatum",
    "Erika;Mustermann;0170 1112223;erika@example.de;ja;12.11.2026",
    "Max;Fehler;12345;;;",
    "Doppelt;Datei;+49 170 1112223;;;",
    "Ohne;Datum;0170 9998887;;ja;",
    "Bereits;Vorhanden;0351 4001055;;;",
  ].join("\n");
  await page.getByLabel("Quelle", { exact: true }).selectOption("PARTNER");
  await page.getByLabel(/Bezeichnung/).fill("Partner E2E GmbH");
  await page.getByLabel("Direkt zur Kampagne hinzufügen").selectOption({ label: "Winterpaket Vitamine 2026" });
  await page.getByLabel("Datei (.xlsx oder .csv)").setInputFiles({ name: "partner.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });

  const preview = page.getByTestId("import-preview");
  await expect(preview).toContainText("5 Datenzeilen");
  await expect(page.getByLabel("Spalten zuordnen: Handy")).toHaveValue("phone");
  await expect(page.getByLabel("Spalten zuordnen: Opt-In")).toHaveValue("consent");
  await page.getByTestId("run-import").click();

  const report = page.getByTestId("import-report");
  await expect(report).toBeVisible();
  await expect(page.getByTestId("report-created")).toHaveText("2");
  await expect(page.getByTestId("report-existing")).toHaveText("1");
  await expect(page.getByTestId("report-errors")).toHaveText("2");
  await expect(page.getByTestId("report-consents")).toHaveText("1");
  const rows = page.getByTestId("report-rows");
  await expect(rows).toContainText("Keine gültige Telefonnummer");
  await expect(rows).toContainText("Doppelt in der Datei");
  await expect(rows).toContainText("Einwilligung ohne Datum");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Fehlerbericht als CSV/ }).click();
  expect((await download).suggestedFilename()).toBe("import-fehler.csv");

  const erika = await db.contact.findFirstOrThrow({ where: { lastName: "Mustermann" }, include: { consents: true, campaignEntries: true } });
  expect(erika).toMatchObject({ source: "PARTNER", sourceRef: "Partner E2E GmbH" });
  expect(erika.consents).toHaveLength(1);
  expect(erika.campaignEntries).toHaveLength(1);
});
