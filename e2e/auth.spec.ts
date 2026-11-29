import { test, expect } from "@playwright/test";
import { login } from "./helpers";

test("Agent landet am Arbeitsplatz und darf nicht in die Verwaltung", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await expect(page).toHaveURL(/\/agent$/);
  await expect(page.getByTestId("current-user")).toContainText("Anna Becker · Agent");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/agent\?forbidden=1/);
  await expect(page.getByTestId("forbidden")).toBeVisible();
});

test("Supervisor landet auf dem Dashboard mit Live-Agenten", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await expect(page).toHaveURL(/\/supervisor$/);
  await expect(page.getByTestId("live-agents").getByRole("listitem")).toHaveCount(5);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/supervisor\?forbidden=1/);
});

test("Admin sieht Benutzerliste", async ({ page }) => {
  await login(page, "admin@demo.local");
  await expect(page).toHaveURL(/\/agent$/); // Admin startet im Team-Dashboard
  await page.goto("/admin");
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

test("Abmelden beendet die Sitzung", async ({ page }) => {
  await login(page, "agent2@demo.local");
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Anmelden" })).toBeVisible();
  await page.goto("/agent");
  await expect(page).toHaveURL(/\/login/);
});
