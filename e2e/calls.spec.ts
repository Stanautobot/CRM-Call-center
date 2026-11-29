import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CONTACT_DNC, CONTACT_OK, inCallStatus, login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });

test("Suche findet Kontakt unabhängig vom Nummernformat", async ({ page }) => {
  await login(page, "agent1@demo.local");
  for (const q of [CONTACT_OK.raw, "+49 351 4001055", "0049 351/4001055", "(0351) 400-1055"]) {
    await page.goto(`/contacts?q=${encodeURIComponent(q)}`);
    await expect(page.getByTestId("contacts-table").getByRole("row")).toHaveCount(1);
  }
});

test("Ausgehend: Anruf → Ergebnis über den Lead-Status (2 Klicks) → Verlauf → verfügbar", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId("contacts-table").getByRole("link").first().click();
  await expect(page.getByTestId("contact-name")).toBeVisible();

  // Klick 1: Anrufen (Zoiper wählt) — keine eigene Anrufleiste, das Status-Dropdown wird zum Ergebnis
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  await expect(page.getByTestId("active-call")).toHaveCount(0);
  await expect(inCallStatus(page)).toBeVisible();
  await expect(page.getByTestId("call-timer")).toBeVisible();

  // Klick 2: Ergebnis
  await inCallStatus(page).selectOption("WON");
  await expect(inCallStatus(page)).toHaveCount(0);
  await expect(page.getByTestId("call-history").getByRole("row").first()).toContainText("Erfolg / Abschluss");
  await expect(page.getByTestId("lead-status")).toHaveValue("WON");

  await page.goto("/agent");
  await expect(page.getByRole("button", { name: "Verfügbar" })).toHaveAttribute("aria-pressed", "true");
});

test("Sperrliste: Anrufen-Button deaktiviert", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_DNC.raw)}`);
  await expect(page.getByTestId(`dial-${CONTACT_DNC.e164}`)).toBeDisabled();
  await expect(page.getByTestId("contacts-table")).toContainText("Sperrliste");
});

test("Eingehend: Nummer eintippen → Kontakt gefunden → annehmen → Kontaktseite → Status = gelöst", async ({ page }) => {
  await login(page, "agent3@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill("0351/4001055");
  const hits = page.getByTestId("inbound-hits");
  await expect(hits.getByRole("listitem")).toHaveCount(1);
  await hits.getByRole("button", { name: "Anruf annehmen" }).click();
  await expect(page).toHaveURL(/\/contacts\/[^/]+$/);
  await inCallStatus(page).selectOption("IN_PROGRESS");
  await expect(inCallStatus(page)).toHaveCount(0);
  await expect(page.getByTestId("call-history").getByRole("row").first()).toContainText("Gelöst");
});

test("Eingehend unbekannt annehmen → Kontakt anlegen → Anruf gehört zum neuen Kontakt", async ({ page }) => {
  await login(page, "agent4@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill("0171 5550123");
  await page.getByRole("button", { name: "Anruf annehmen (unbekannt)" }).click();
  await expect(page).toHaveURL(/\/contacts\/new/);
  await expect(page.getByLabel("Telefon")).toHaveValue("0171 5550123");
  await page.getByLabel("Nachname").fill("Unbekannt-Neu");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByTestId("contact-name")).toHaveText("Unbekannt-Neu");
  await expect(inCallStatus(page)).toBeVisible();
  await inCallStatus(page).selectOption("IN_PROGRESS");
  await expect(page.getByTestId("call-history").getByRole("row").first()).toContainText("Gelöst");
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

test("Rückruf vereinbart → Termin → Aufgabe beim Kontakt", async ({ page }) => {
  await login(page, "agent5@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId("contacts-table").getByRole("link").first().click();
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  await inCallStatus(page).selectOption("CALLBACK");
  await page.getByLabel("Rückruf am").fill("2030-01-15T10:30");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(inCallStatus(page)).toHaveCount(0);
  await expect(page.getByTestId("lead-status")).toHaveValue("CALLBACK");
  await expect(page.getByText(/^Rückruf /).first()).toBeVisible();
  await expect(page.getByTestId("call-history").getByRole("row").first()).toContainText("Rückruf");
});

test("Journal: Agent sieht nur eigene Anrufe (ohne Agent-Spalte)", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto("/calls");
  await expect(page.getByTestId("calls-table").getByRole("row").first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Agent" })).toHaveCount(0);
});

test("Journal: Supervisor filtert nach Agent", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.goto("/calls");
  await page.getByLabel("Agent").selectOption({ label: "Anna Becker" });
  await page.getByRole("button", { name: "Filtern" }).click();
  await expect(page).toHaveURL(/agent=/);
  const agents = await page.getByTestId("calls-table").locator("td:nth-child(5)").allTextContents();
  expect(agents.length).toBeGreaterThan(0);
  expect(new Set(agents)).toEqual(new Set(["Anna Becker"]));
});

test("Hängender Status „Im Gespräch“ ohne Anruf lässt sich zurücksetzen", async ({ page }) => {
  // z. B. Browser während des Gesprächs geschlossen: Status ON_CALL, aber kein laufender Anruf
  const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
  await db.call.updateMany({ where: { agent: { email: "agent2@demo.local" }, state: "IN_PROGRESS" }, data: { state: "COMPLETED" } });
  await db.user.update({ where: { email: "agent2@demo.local" }, data: { status: "ON_CALL" } });
  await db.$disconnect();
  await login(page, "agent2@demo.local");
  await page.getByRole("button", { name: "Bereit für nächsten Anruf" }).click();
  await expect(page.getByRole("button", { name: "Verfügbar" })).toHaveAttribute("aria-pressed", "true");
});

test("Vergessener offener Anruf blockiert nichts: Pause schließt ihn ohne Ergebnis", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  await page.waitForLoadState("networkidle");
  await page.goto("/agent");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toHaveAttribute("aria-pressed", "true");
  const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
  const last = await db.call.findFirstOrThrow({ where: { agent: { email: "agent1@demo.local" } }, orderBy: { startedAt: "desc" } });
  expect(last).toMatchObject({ state: "COMPLETED", disposition: null });
  await db.$disconnect();
  await page.getByRole("button", { name: "Verfügbar" }).click();
});
