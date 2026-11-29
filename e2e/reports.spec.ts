import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

/** Berliner Mitternacht vor n Tagen (wie im Dashboard: 7 Tage inkl. heute) */
function berlinDayStart(daysAgo: number) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  const offsetH = Number(new Intl.DateTimeFormat("en", { timeZone: "Europe/Berlin", timeZoneName: "shortOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")!.value.replace("GMT", "") || 0);
  return new Date(d.getTime() - offsetH * 3600_000);
}

test("Kennzahlen auf dem Dashboard stimmen mit der Datenbank überein", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.getByRole("link", { name: "7 Tage" }).click();
  const from = berlinDayStart(6);
  const where = { state: "COMPLETED" as const, startedAt: { gte: from }, disposition: { not: null } };
  const [inbound, outbound, openTickets, overdue] = await Promise.all([
    db.call.count({ where: { ...where, direction: "INBOUND" } }),
    db.call.count({ where: { ...where, direction: "OUTBOUND" } }),
    db.ticket.count({ where: { status: { notIn: ["RESOLVED", "CLOSED"] } } }),
    db.ticket.count({ where: { status: { notIn: ["RESOLVED", "CLOSED"] }, slaDueAt: { lt: new Date() } } }),
  ]);
  await expect(page.getByTestId("in-total")).toHaveText(String(inbound));
  await expect(page.getByTestId("out-attempts")).toHaveText(String(outbound));
  await expect(page.getByTestId("tk-open")).toHaveText(String(openTickets));
  await expect(page.getByTestId("kpi-overdue-tickets")).toContainText(String(overdue));
  // Anrufkennzahlen: Quelle ist das Fonial-Journal (noch nicht angebunden) → leer, mit Hinweis
  await expect(page.getByTestId("calls-source-note")).toBeVisible();
  for (const id of ["in-aht", "in-fcr", "out-contact", "out-conversion"]) await expect(page.getByTestId(id)).toHaveText("—");
  // Summe der Agententabelle = Wählversuche gesamt
  const perAgent = await page.getByTestId("agents-report").locator("td:nth-child(3)").allTextContents();
  expect(perAgent.reduce((s, x) => s + Number(x), 0)).toBe(outbound);
});

test("Zeitraum wechseln: heute / eigener Zeitraum", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.getByRole("link", { name: "Heute" }).click();
  await expect(page.getByRole("link", { name: "Heute" })).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Von").fill("2026-01-01");
  await page.getByLabel("Bis").fill("2026-01-02");
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(page.getByTestId("period-label")).toContainText("2026-01-01 – 2026-01-02");
  await expect(page.getByTestId("in-total")).toHaveText("0");
  await expect(page.getByTestId("in-aht")).toHaveText("—");
});

test("Live: Statuswechsel eines Agenten erscheint ohne Neuladen (SSE)", async ({ browser }) => {
  const sup = await browser.newPage();
  await login(sup, "supervisor@demo.local");
  await expect(sup.getByTestId("live-indicator")).toHaveText(/live/);
  const card = sup.getByTestId("live-agents").getByRole("listitem").filter({ hasText: "Laura Schmidt" });

  const agent = await browser.newPage();
  await login(agent, "agent5@demo.local");
  await agent.getByRole("button", { name: "Pause" }).click();
  await expect(card).toHaveAttribute("data-status", "PAUSE", { timeout: 10_000 });
  await agent.getByRole("button", { name: "Verfügbar" }).click();
  await expect(card).toHaveAttribute("data-status", "AVAILABLE", { timeout: 10_000 });
  await agent.close();
  await sup.close();
});

test("CSV-Export: Agenten und Kennzahlen (Semikolon, BOM)", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.getByText("⬇ CSV-Export").click();
  const dl = page.waitForEvent("download");
  await page.getByTestId("export-agents").click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^bericht-agents-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  const text = (await (await file.createReadStream()).toArray()).join("");
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.trim().split(/\r\n/);
  expect(lines[0]).toContain("Agent;");
  expect(lines).toHaveLength(6); // Kopf + 5 Agenten
  expect(await db.auditLog.count({ where: { action: "export", entityType: "Report" } })).toBeGreaterThan(0);
});

test("Agent darf Berichte nicht exportieren und keinen Live-Stream öffnen", async ({ page }) => {
  await login(page, "agent1@demo.local");
  expect((await page.request.get("/api/reports/export?section=calls")).status()).toBe(403);
  expect((await page.request.get("/api/live/agents")).status()).toBe(403);
});
