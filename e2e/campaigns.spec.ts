import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login, recordLinks } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

async function isCallable(contactId: string) {
  const c = await db.contact.findUniqueOrThrow({ where: { id: contactId }, include: { consents: true, phones: true } });
  const dnc = await db.doNotCall.count({ where: { e164: { in: c.phones.map((p) => p.e164) } } });
  const latest = c.consents.filter((x) => x.type === "CALLS").sort((a, b) => +b.grantedAt - +a.grantedAt)[0];
  return dnc === 0 && (!c.isB2C || latest?.status === "GRANTED");
}

test("Agent kann Kampagnen und Import nicht öffnen", async ({ page }) => {
  await login(page, "agent2@demo.local");
  await page.goto("/campaigns");
  await expect(page).toHaveURL(/forbidden=1/);
  await page.goto("/import");
  await expect(page).toHaveURL(/forbidden=1/);
});

test("Kampagnen-Modus: nur erlaubte Kontakte, Skript mit Namen, Ergebnis → nächster Kontakt", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent2@demo.local");
  await page.goto("/dialer");
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    await page.getByTestId("next-contact").click();
    const card = page.getByTestId("dialer-contact");
    await expect(card).toBeVisible();
    const href = await page.getByTestId("dialer-contact-name").getAttribute("href");
    const contactId = href!.split("/").pop()!;
    expect(seen.has(contactId)).toBe(false);
    seen.add(contactId);
    expect(await isCallable(contactId)).toBe(true); // Sperrliste/Einwilligung serverseitig gefiltert

    const name = (await page.getByTestId("dialer-contact-name").textContent())!.trim();
    await expect(page.getByTestId("script")).toContainText(`Spreche ich mit ${name}?`);
    await expect(page.getByTestId("script")).toContainText("Jonas Wagner");

    await card.getByRole("button", { name: /Anrufen/ }).first().click();
    // Gespräch im Zoiper; danach Ergebnis = Lead-Status in der Kontaktkarte
    const result = page.getByTestId("dialer-result").getByTestId("lead-status");
    await expect(result).toHaveValue("");
    await result.selectOption(i === 0 ? "WON" : "NO_ANSWER");
    await expect(page.getByTestId("next-contact")).toBeVisible();
  }
  // gesperrte / nicht eingewilligte Einträge wurden mit Grund ausgeschlossen
  const excluded = await db.campaignEntry.findMany({ where: { status: "EXCLUDED" } });
  expect(excluded.map((e) => e.excludedReason)).toEqual(expect.arrayContaining(["DO_NOT_CALL", "NO_CONSENT"]));
});

test("Supervisor sieht Fortschritt und Ausschlussgründe; Erfolg erscheint im Trichter", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.goto("/campaigns");
  await page.getByTestId("campaigns-table").getByRole("link").first().click();
  expect(Number(await page.getByTestId("stat-DONE").textContent())).toBeGreaterThanOrEqual(1);
  expect(Number(await page.getByTestId("stat-EXCLUDED").textContent())).toBeGreaterThanOrEqual(2);
  await page.getByTestId("campaign-stats").getByRole("link", { name: /Ausgeschlossen/ }).click();
  await expect(page.getByTestId("entries-table")).toContainText("Sperrliste");
  await expect(page.getByTestId("entries-table")).toContainText("Keine Einwilligung");

  await page.goto("/deals");
  await expect(page.locator('[data-stage="WON"]')).toContainText("Winterpaket Vitamine 2026 –");
});

test("Trichter: Deal verschieben", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto("/deals");
  const card = page.locator('[data-stage="NEW"] [data-testid="deal-card"]').first();
  const title = (await card.locator("p").first().textContent())!;
  await card.getByRole("combobox").selectOption("OFFER");
  await card.getByRole("button").click();
  await expect(page.locator('[data-stage="OFFER"]')).toContainText(title);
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
