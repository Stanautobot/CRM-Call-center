import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CONTACT_DNC, CONTACT_OK, login, opened, recordLinks } from "./helpers";
import { E2E_DB } from "../playwright.config";

/**
 * Telefonie: Das CRM erfasst keine Gespräche. „Anrufen“ übergibt nur die Nummer an Zoiper
 * und vermerkt „Anruf gestartet · Datum · Operator“ im Kundenverlauf.
 */
test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

test("Suche findet Kontakt unabhängig vom Nummernformat", async ({ page }) => {
  await login(page, "agent1@demo.local");
  for (const q of [CONTACT_OK.raw, "+49 351 4001055", "0049 351/4001055", "(0351) 400-1055"]) {
    await page.goto(`/contacts?q=${encodeURIComponent(q)}`);
    await expect(page.getByTestId("contacts-table").getByRole("row")).toHaveCount(1);
  }
});

test("„Anrufen“ öffnet nur Zoiper: kein Anruf im CRM, Status unverändert, „Anruf gestartet“ im Verlauf", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent1@demo.local");
  await page.getByRole("button", { name: "Verfügbar" }).click();
  const callsBefore = await db.call.count();
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId("contacts-table").getByRole("link").first().click();
  await expect(page.getByTestId("contact-name")).toBeVisible();
  const statusBefore = await page.getByTestId("lead-status").inputValue();

  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  await expect.poll(async () => (await opened(page)).join()).toContain("4001055");

  // nichts, was ein Gespräch im CRM darstellt
  await expect(page.getByTestId("active-call")).toHaveCount(0);
  await expect(page.getByTestId("call-timer")).toHaveCount(0);
  await expect(page.getByTestId("lead-status")).toHaveValue(statusBefore);
  expect(await db.call.count()).toBe(callsBefore);

  // eine Zeile im Kundenverlauf
  const first = page.getByTestId("contact-history").getByRole("row").first();
  await expect(first).toHaveAttribute("data-kind", "CALL_STARTED");
  await expect(first).toContainText("Anruf gestartet");
  await expect(first).toContainText("Anna Becker");

  await page.goto("/agent");
  await expect(page.getByRole("button", { name: "Verfügbar" })).toHaveAttribute("aria-pressed", "true");
});

test("Sperrliste: Anrufen-Button deaktiviert", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_DNC.raw)}`);
  await expect(page.getByTestId(`dial-${CONTACT_DNC.e164}`)).toBeDisabled();
  await expect(page.getByTestId("contacts-table")).toContainText("Sperrliste");
});

test("Eingehend: Nummer eintippen → Kontakt gefunden → Kundenkarte öffnen (kein Anruf-Datensatz)", async ({ page }) => {
  const callsBefore = await db.call.count();
  await login(page, "agent3@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill("0351/4001055");
  const hits = page.getByTestId("inbound-hits");
  await expect(hits.getByRole("listitem")).toHaveCount(1);
  await hits.getByRole("link", { name: "Kundenkarte öffnen" }).click();
  await expect(page).toHaveURL(/\/contacts\/[^/]+$/);
  await expect(page.getByTestId("contact-name")).toBeVisible();
  expect(await db.call.count()).toBe(callsBefore);
});

test("Eingehend unbekannt → Kontakt anlegen mit vorausgefüllter Nummer", async ({ page }) => {
  await login(page, "agent4@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill("0171 9876543");
  await expect(page.getByText("Kein Kontakt mit dieser Nummer.")).toBeVisible();
  await page.getByRole("link", { name: "Neuen Kontakt anlegen" }).click();
  await expect(page.getByLabel("Telefon")).toHaveValue("0171 9876543");
  await page.getByLabel("Nachname").fill("Neumann");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByTestId("contact-name")).toHaveText("Neumann");
  // zweites Anlegen mit derselben Nummer → Hinweis auf Duplikat
  await page.goto("/contacts/new?phone=%2B49%20171%209876543");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/gehört bereits/)).toBeVisible();
});

test("Nach dem Gespräch: Status „Rückruf“ mit Termin → Aufgabe beim Kontakt", async ({ page }) => {
  await login(page, "agent5@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId("contacts-table").getByRole("link").first().click();
  await page.getByTestId("lead-status").selectOption("CALLBACK");
  await page.getByLabel("Rückruf am").fill("2030-01-15T10:30");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.getByTestId("lead-status")).toHaveValue("CALLBACK");
  await expect(page.getByText(/^Rückruf /).first()).toBeVisible();
});

test("Kein Anrufjournal im CRM: Menüpunkt fehlt, Seite existiert nicht", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await expect(page.getByRole("link", { name: "Anrufe", exact: true })).toHaveCount(0);
  const r = await page.goto("/calls");
  expect(r?.status()).toBe(404);
  expect(await db.call.count()).toBe(0); // Demo-Anrufe gelöscht; befüllt später das Fonial-Journal
});
