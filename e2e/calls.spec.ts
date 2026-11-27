import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CONTACT_DNC, CONTACT_OK, login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });

test("Suche findet Kontakt unabhängig vom Nummernformat", async ({ page }) => {
  await login(page, "agent1@demo.local");
  for (const q of [CONTACT_OK.raw, "+49 351 4001055", "0049 351/4001055", "(0351) 400-1055"]) {
    await page.goto(`/contacts?q=${encodeURIComponent(q)}`);
    await expect(page.getByTestId("contacts-table").getByRole("row")).toHaveCount(1);
  }
});

test("Ausgehend: Anruf → Ergebnis in 2 Klicks → Verlauf → Bereit", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId("contacts-table").getByRole("link").first().click();
  await expect(page.getByTestId("contact-name")).toBeVisible();

  // Klick 1: Anrufen
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  const panel = page.getByTestId("active-call");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Ausgehend");

  // Klick 2: Ergebnis
  await panel.getByRole("button", { name: "Erfolg / Abschluss" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId("call-history").getByRole("row").first()).toContainText("Erfolg / Abschluss");

  await page.goto("/agent");
  await expect(page.getByText("Nachbearbeitung")).toBeVisible();
  await page.getByRole("button", { name: "Bereit für nächsten Anruf" }).click();
  await expect(page.getByRole("button", { name: "Verfügbar" })).toHaveAttribute("aria-pressed", "true");
});

test("Sperrliste: Anrufen-Button deaktiviert", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_DNC.raw)}`);
  await expect(page.getByTestId(`dial-${CONTACT_DNC.e164}`)).toBeDisabled();
  await expect(page.getByTestId("contacts-table")).toContainText("Sperrliste");
});

test("Eingehend: Nummer eintippen → Kontakt gefunden → annehmen → gelöst", async ({ page }) => {
  await login(page, "agent3@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill("0351/4001055");
  const hits = page.getByTestId("inbound-hits");
  await expect(hits.getByRole("listitem")).toHaveCount(1);
  await hits.getByRole("button", { name: "Anruf annehmen" }).click();
  const panel = page.getByTestId("active-call");
  await expect(panel).toContainText("Eingehend");
  await panel.getByRole("button", { name: "Gelöst" }).click();
  await expect(panel).toBeHidden();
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

test("Rückruf vereinbart → Aufgabe auf dem Arbeitsplatz", async ({ page }) => {
  await login(page, "agent5@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  const panel = page.getByTestId("active-call");
  await panel.getByRole("button", { name: "Rückruf vereinbart" }).click();
  await expect(panel).toBeHidden();
  // Rückruf-Aufgabe steht beim Kontakt (und der Lead im Status „Rückruf“)
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId("contacts-table").getByRole("link").first().click();
  await expect(page.getByText(/^Rückruf /).first()).toBeVisible();
  await expect(page.getByTestId("lead-status")).toHaveValue("CALLBACK");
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

test("Ergebnis-Buttons haben sichtbare Beschriftung", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  const btn = page.getByTestId("active-call").getByRole("button", { name: "Erfolg / Abschluss" });
  const [color, bg] = await btn.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(color).not.toBe(bg);
  await btn.click();
  await expect(page.getByTestId("active-call")).toBeHidden();
});
