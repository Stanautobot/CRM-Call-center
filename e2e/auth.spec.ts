import { test, expect, type Page } from "@playwright/test";

const PASSWORD = "demo1234";

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel(/E-Mail/).fill(email);
  await page.getByLabel(/Passwort/).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
}

test("Agent landet am Arbeitsplatz und darf nicht in die Verwaltung", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await expect(page).toHaveURL(/\/agent$/);
  await expect(page.getByTestId("current-user")).toContainText("Anna Becker · Agent");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/agent\?forbidden=1/);
  await expect(page.getByTestId("forbidden")).toBeVisible();
});

test("Supervisor sieht Übersicht mit Seed-Zahlen", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await expect(page).toHaveURL(/\/supervisor$/);
  await expect(page.getByTestId("kpi-contacts")).toHaveText("50");
  await expect(page.getByTestId("kpi-active-campaigns")).toHaveText("1");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/supervisor\?forbidden=1/);
});

test("Admin sieht Benutzerliste", async ({ page }) => {
  await login(page, "admin@demo.local");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("cell", { name: "agent5@demo.local" })).toBeVisible();
});

test("Falsches Passwort wird abgelehnt", async ({ page }) => {
  await login(page, "agent1@demo.local", "falsch");
  await expect(page.getByTestId("login-error")).toContainText("falsch");
  await expect(page).toHaveURL(/\/login/);
});

test("Ohne Login → Weiterleitung zur Anmeldung", async ({ page }) => {
  await page.goto("/supervisor");
  await expect(page).toHaveURL(/\/login/);
});

test("Sprache umschalten auf Russisch", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "ru" }).click();
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
  await page.getByRole("button", { name: "de" }).click();
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
});
