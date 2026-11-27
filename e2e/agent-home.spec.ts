import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

async function agentId(email: string) {
  return (await db.user.findUniqueOrThrow({ where: { email } })).id;
}
async function bucket(page: Page, s: string) {
  return Number(await page.getByTestId(`bucket-${s}`).textContent());
}
function recordLinks(page: Page) {
  return page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    HTMLAnchorElement.prototype.click = function () {
      w.__opened.push(this.href);
    };
  });
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);

test("Startseite: Operator-Name, Reiter, Kacheln = Datenbank, Tabelle „Neue Leads“", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await expect(page.getByTestId("operator-name")).toHaveText("Operator Anna");
  for (const tab of ["Startseite", "Leads", "Statistik"]) await expect(page.getByRole("link", { name: tab, exact: true })).toBeVisible();
  const id = await agentId("agent1@demo.local");
  for (const s of ["NEW", "NO_ANSWER", "CALLBACK", "OFFER_SENT", "EMAIL_SENT"] as const) {
    expect(await bucket(page, s)).toBe(await db.contact.count({ where: { ownerId: id, leadStatus: s, deletedAt: null } }));
  }
  const n = await bucket(page, "NEW");
  await expect(page.getByTestId("lead-table-title")).toHaveText(`Neue Leads (${n})`);
  await expect(page.getByTestId("lead-table").getByRole("row")).toHaveCount(Math.min(n, 50));
  for (const h of ["Name", "Firma", "Telefon", "Letzter Kontakt", "Aktueller Status"]) await expect(page.getByRole("columnheader", { name: h })).toBeVisible();
});

test("Status im Dropdown ändern → Lead wandert in andere Kachel", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const newBefore = await bucket(page, "NEW");
  const row = page.getByTestId("lead-table").getByRole("row").first();
  const leadId = await row.getAttribute("data-lead");
  await row.getByTestId("lead-status").selectOption("INTERESTED");
  await expect(page.getByTestId("bucket-NEW")).toHaveText(String(newBefore - 1));
  expect((await db.contact.findUniqueOrThrow({ where: { id: leadId! } })).leadStatus).toBe("INTERESTED");
  expect(await db.auditLog.count({ where: { action: "lead_status", entityId: leadId! } })).toBe(1);
});

test("Rückruf über Dropdown: Termin wählen → Kachel „Rückruf“ mit Uhrzeit", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const cbBefore = await bucket(page, "CALLBACK");
  const row = page.getByTestId("lead-table").getByRole("row").first();
  const leadId = (await row.getAttribute("data-lead"))!;
  await row.getByTestId("lead-status").selectOption("CALLBACK");
  await row.getByLabel("Rückruf am").fill("2030-01-15T10:30");
  await row.getByRole("button", { name: "OK" }).click();
  await expect(page.getByTestId("bucket-CALLBACK")).toHaveText(String(cbBefore + 1));
  await page.getByTestId("lead-buckets").getByRole("link", { name: /Rückruf/ }).click();
  await expect(page.locator(`[data-lead="${leadId}"]`).getByTestId("callback-due")).toContainText("15.01.30");
});

test("„Nicht anrufen“: Bestätigung → Nummer gesperrt, Anrufen/SMS/WhatsApp deaktiviert", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const row = page.getByTestId("lead-table").getByRole("row").first();
  const leadId = (await row.getAttribute("data-lead"))!;
  page.once("dialog", (d) => d.accept());
  await row.getByTestId("lead-status").selectOption("DO_NOT_CALL");
  await expect(page.locator(`[data-lead="${leadId}"]`)).toHaveCount(0); // gespeichert → aus „Neue Leads“ verschwunden
  await page.goto("/agent/leads?status=DO_NOT_CALL");
  const r = page.locator(`[data-lead="${leadId}"]`);
  await expect(r.getByRole("button", { name: /^Anrufen/ })).toBeDisabled();
  await expect(r.getByRole("button", { name: "SMS" })).toBeDisabled();
  await expect(r.getByRole("button", { name: "WhatsApp" })).toBeDisabled();
  const phones = await db.phone.findMany({ where: { contactId: leadId } });
  expect(await db.doNotCall.count({ where: { e164: { in: phones.map((p) => p.e164) } } })).toBe(phones.length);
});

test("E-Mail → Status „E-Mail gesendet“; WhatsApp öffnet wa.me; ohne Einwilligung erst Rückfrage", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent2@demo.local");
  const emailBefore = await bucket(page, "EMAIL_SENT");
  const id = await agentId("agent2@demo.local");
  const withConsent = await db.contact.findFirstOrThrow({
    where: { ownerId: id, leadStatus: "NEW", email: { not: null }, consents: { some: { type: "CALLS", status: "GRANTED" } } },
    include: { phones: true },
  });
  const row = page.locator(`[data-lead="${withConsent.id}"]`);
  await row.getByRole("button", { name: "WhatsApp" }).click();
  await expect.poll(() => opened(page)).toContain(`https://wa.me/${withConsent.phones[0].e164.slice(1)}`);
  await row.getByRole("button", { name: "E-Mail" }).click();
  await expect(page.getByTestId("bucket-EMAIL_SENT")).toHaveText(String(emailBefore + 1));
  expect((await opened(page)).some((l) => l.startsWith("mailto:"))).toBe(true);

  // Demo-Daten: Leads ohne Einwilligung gehören agent5
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL(/\/login/);
  await login(page, "agent5@demo.local");
  const noConsent = await db.contact.findFirstOrThrow({ where: { ownerId: await agentId("agent5@demo.local"), leadStatus: "NEW", consents: { none: {} } } });
  let asked = false;
  page.once("dialog", (d) => {
    asked = true;
    d.dismiss();
  });
  await page.locator(`[data-lead="${noConsent.id}"]`).getByRole("button", { name: "SMS" }).click();
  await expect.poll(() => asked).toBe(true);
  expect((await opened(page)).some((l) => l.startsWith("sms:"))).toBe(false);
});

test("Anrufen aus der Tabelle → Ergebnis „Nicht erreicht“ → Lead in Kachel „Nicht erreicht“", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent3@demo.local");
  await page.getByRole("button", { name: "Verfügbar" }).click();
  const naBefore = await bucket(page, "NO_ANSWER");
  const id = await agentId("agent3@demo.local");
  const lead = await db.contact.findFirstOrThrow({ where: { ownerId: id, leadStatus: "NEW", consents: { some: {} } } });
  await page.locator(`[data-lead="${lead.id}"]`).getByRole("button", { name: /^Anrufen/ }).click();
  const panel = page.getByTestId("active-call");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Nicht erreicht" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId("bucket-NO_ANSWER")).toHaveText(String(naBefore + 1));
  const c = await db.contact.findUniqueOrThrow({ where: { id: lead.id } });
  expect(c.leadStatus).toBe("NO_ANSWER");
  expect(c.lastContactAt).not.toBeNull();
});

test("Reiter „Leads“ (Suche, Filter) und „Statistik“; Supervisor sieht Spalte Betreuer", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.getByRole("link", { name: "Leads", exact: true }).click();
  await page.waitForURL(/\/agent\/leads/);
  await page.getByRole("search").locator('select[name="status"]').selectOption("NO_ANSWER");
  await page.getByRole("button", { name: "Suchen" }).click();
  await page.waitForURL(/status=NO_ANSWER/);
  const statuses = await page.getByTestId("lead-table").getByRole("row").evaluateAll((rs) => rs.map((r) => r.getAttribute("data-status")));
  expect(statuses.length).toBeGreaterThan(0);
  expect(new Set(statuses)).toEqual(new Set(["NO_ANSWER"]));
  await page.getByRole("link", { name: "Statistik", exact: true }).click();
  await expect(page.getByTestId("my-lead-bars")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Betreuer" })).toHaveCount(0);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await page.waitForURL(/\/login/);
  await login(page, "supervisor@demo.local");
  await page.goto("/agent/leads");
  await expect(page.getByRole("columnheader", { name: "Betreuer" })).toBeVisible();
});
