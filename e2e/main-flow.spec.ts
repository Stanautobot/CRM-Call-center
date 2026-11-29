import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

/**
 * Hauptszenario (Abnahme): unbekannter Anrufer → „Neuer Lead“ → Status → erscheint im Dashboard (Live-Status).
 */
test("Hauptszenario: unbekannter Anrufer → Neuer Lead → Status „Interessiert“; Live-Status im Dashboard", async ({ browser }) => {
  const sup = await browser.newPage();
  await login(sup, "supervisor@demo.local");
  await sup.goto("/supervisor?period=today");
  await expect(sup.getByTestId("calls-source-note")).toContainText("Fonial");

  const agent = await browser.newPage();
  await login(agent, "agent4@demo.local");
  await agent.getByRole("button", { name: "Verfügbar" }).click();
  const card = sup.getByTestId("live-agents").getByRole("listitem").filter({ hasText: "Mehmet Yilmaz" });
  await expect(card).toHaveAttribute("data-status", "AVAILABLE", { timeout: 10_000 });

  await agent.getByLabel("Nummer des Anrufers").fill("0160 5554433");
  await expect(agent.getByText("Kein Kontakt mit dieser Nummer.")).toBeVisible();
  await agent.getByTestId("inbound-new-lead").click();
  await agent.getByTestId("new-lead-dialog").getByLabel("Nachname").fill("Hauptszenario");
  await agent.getByTestId("new-lead-save").click();
  await expect(agent.getByTestId("lead-card")).toContainText("Hauptszenario");
  const c = await db.contact.findFirstOrThrow({ where: { lastName: "Hauptszenario" } });
  const row = agent.locator(`tr[data-lead="${c.id}"]`);
  await row.getByTestId("lead-status").selectOption("INTERESTED");
  await expect(row.getByTestId("lead-status")).toHaveValue("INTERESTED");
  expect(await db.call.count({ where: { e164: "+491605554433" } })).toBe(0);
  await agent.close();
  await sup.close();
});

test("DSGVO in der Kundenkarte: Admin exportiert und löscht; Audit-Log zeigt beides", async ({ page }) => {
  const c = await db.contact.create({
    data: { firstName: "Dora", lastName: "Datenschutz", phones: { create: [{ e164: "+491709990001", isPrimary: true }] } },
  });
  await login(page, "admin@demo.local");
  await page.goto(`/agent/leads?q=${c.customerNo}&open=${c.id}`);
  const dl = page.waitForEvent("download");
  await page.getByTestId("privacy-export").click();
  const json = JSON.parse((await (await (await dl).createReadStream()).toArray()).join(""));
  expect(json.contact).toMatchObject({ firstName: "Dora", lastName: "Datenschutz" });
  expect(json.phones[0].number).toBe("+491709990001");

  await page.getByText("Daten löschen (Art. 17)").click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByRole("alert")).toBeVisible(); // ohne Bestätigungswort
  await page.getByLabel("Zur Bestätigung LÖSCHEN eingeben").fill("LÖSCHEN");
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByTestId("erased")).toBeVisible();
  expect(await db.contact.findUnique({ where: { id: c.id } })).toBeNull();

  await page.goto("/admin/audit?entity=Contact");
  const audit = page.getByTestId("audit-table");
  await expect(audit).toContainText("erase");
  await expect(audit).toContainText("export");
});

test("Supervisor sieht Export, aber keine Löschung; Agent sieht keinen Datenschutzbereich", async ({ page }) => {
  const c = await db.contact.findFirstOrThrow({ where: { deletedAt: null, owner: { email: "agent1@demo.local" } } });
  await login(page, "supervisor@demo.local");
  await page.goto(`/agent/leads?q=${c.customerNo}&open=${c.id}`);
  await expect(page.getByTestId("privacy-export")).toBeVisible();
  await expect(page.getByText("Daten löschen (Art. 17)")).toHaveCount(0);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL(/\/login/);
  await login(page, "agent1@demo.local");
  await page.goto(`/agent/leads?q=${c.customerNo}&open=${c.id}`);
  await expect(page.getByTestId("lead-card")).toBeVisible();
  await expect(page.getByTestId("privacy")).toHaveCount(0);
  expect((await page.request.get(`/api/contacts/${c.id}/export`)).status()).toBe(403);
});

test("Benutzerverwaltung: anlegen → erster Login → Passwort ändern → deaktivieren", async ({ browser }) => {
  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.goto("/admin");
  await admin.getByLabel("Name", { exact: true }).fill("Neue Kollegin");
  await admin.getByLabel("E-Mail", { exact: true }).fill("kollegin@demo.local");
  await admin.getByLabel("Durchwahl").fill("120");
  await admin.getByRole("button", { name: "Anlegen" }).click();
  const pw = (await admin.getByTestId("shown-password").textContent())!.trim();
  expect(pw).toHaveLength(14);

  const user = await browser.newPage();
  await login(user, "kollegin@demo.local", pw);
  await user.waitForURL(/\/agent/);
  await user.getByTestId("current-user").click();
  await user.getByLabel("Aktuelles Passwort").fill(pw);
  await user.getByLabel(/Neues Passwort \(mind/).fill("MeinNeuesPasswort1");
  await user.getByLabel("Neues Passwort wiederholen").fill("MeinNeuesPasswort1");
  await user.getByRole("button", { name: "Passwort ändern" }).click();
  await expect(user.getByRole("status")).toContainText("Passwort geändert");

  await admin.reload();
  await admin.getByTestId("users-table").getByRole("row").filter({ hasText: "kollegin@demo.local" }).getByRole("button", { name: "Deaktivieren" }).click();
  await expect(admin.getByTestId("users-table").getByRole("row").filter({ hasText: "kollegin@demo.local" })).toContainText("deaktiviert");
  // Deaktiviert → sofort kein Zugriff mehr, auch mit laufender Sitzung
  await user.goto("/agent");
  await expect(user).toHaveURL(/\/login/);
  await admin.close();
  await user.close();
});

test("Login-Sperre nach 5 Fehlversuchen — auch das richtige Passwort wird dann abgewiesen", async ({ page }) => {
  for (let i = 0; i < 5; i++) await login(page, "agent3@demo.local", `falsch${i}`);
  await page.goto("/login");
  await page.getByLabel(/E-Mail/).fill("agent3@demo.local");
  await page.getByLabel(/Passwort/).fill("demo1234");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByTestId("login-error")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  expect(await db.auditLog.count({ where: { action: "login_blocked" } })).toBeGreaterThan(0);
  // Kollegen sind nicht betroffen
  await login(page, "agent1@demo.local");
  await expect(page).toHaveURL(/\/agent/);
});
