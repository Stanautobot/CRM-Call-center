import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { receivedMails } from "./smtp-sink";
import { E2E_DB } from "../playwright.config";

/**
 * Nach bestätigter Zahlung: „Bestellung“ gesperrt (nur Sendungsnummer), Administrator trägt Sendungsnummern ein
 * (Liste des Lieferanten), Bezahlt → Versandt → Zugestellt beim Operator, Sendungsnummer an Kunden,
 * Zuweisung an anderen Operator, nach 30 Tagen Stammkunde in „Neue Leads“.
 */
test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

let leadId = "";
let customerNo = 0;
let orderNumber = "";

test("Zahlung bestätigt → „Bestellung“ beim Operator gesperrt, nur „Versand folgt“", async ({ browser }) => {
  const lead = await db.contact.findFirstOrThrow({
    where: { owner: { email: "agent1@demo.local" }, offerItems: { some: {} }, email: { not: null }, leadStatus: { notIn: ["WON", "DO_NOT_CALL"] }, deletedAt: null },
  });
  leadId = lead.id;
  customerNo = lead.customerNo;
  const agent = await browser.newPage();
  await login(agent, "agent1@demo.local");
  await agent.goto(`/agent/leads?q=${customerNo}`);
  const row = agent.locator(`tr[data-lead="${leadId}"]`);
  await row.getByRole("button", { name: "Rechnung", exact: true }).click();
  await agent.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  const number = (await agent.getByTestId("message-dialog").getByLabel("Betreff").inputValue()).split(" ").pop()!;
  await agent.getByTestId("message-dialog").getByRole("button", { name: /Schließen|Close|Закрыть/ }).first().click();

  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.goto("/agent/invoices");
  admin.once("dialog", (d) => void d.accept());
  await admin.locator(`tr[data-invoice="${number}"]`).getByRole("button", { name: /Als bezahlt markieren/ }).click();
  await expect(admin.locator(`tr[data-invoice="${number}"]`)).toHaveCount(0);
  orderNumber = `B-${number}`;

  await agent.goto(`/agent/leads?q=${customerNo}`);
  await expect(row.getByTestId("lead-status")).toHaveValue("WON");
  await expect(row.getByTestId("lead-status")).toBeDisabled();
  await expect(row.getByTestId("lead-product")).toBeDisabled();
  await expect(row.getByTestId("lead-discount")).toBeDisabled();
  await expect(row.getByTestId("comment-view")).toBeDisabled();
  await expect(row.getByTestId("lead-actions")).toHaveCount(0);
  await expect(row.getByTestId("tracking-actions")).toContainText("Versand folgt");
  await expect(row.getByTestId("order-stage")).toHaveAttribute("data-stage", "PAID");
  // Karte: Angebot nur ansehen
  await row.getByTestId("lead-name").click();
  await expect(agent.getByTestId("offer-add")).toHaveCount(0);
  await admin.close();
  await agent.close();
});

test("Administrator: Liste des Lieferanten → Vorschau → übernehmen → beim Operator „Versandt“ mit Sendungsnummer; per E-Mail an Kunden", async ({ browser }) => {
  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.getByRole("link", { name: "Versand", exact: true }).click();
  await expect(admin.locator(`tr[data-order="${orderNumber}"]`)).toHaveAttribute("data-stage", "PAID");
  await admin.getByTestId("tracking-import").locator("summary").click();
  await admin.getByTestId("tracking-text").fill(`Bestellnr;Sendungsnummer;Versanddienst\n${orderNumber};00340434161234567890;DHL\nB-gibtsnicht;123456789;DPD`);
  await admin.getByTestId("tracking-preview").click();
  const matches = admin.getByTestId("tracking-matches");
  await expect(matches.locator('tr[data-match="ok"]')).toHaveCount(1);
  await expect(matches.locator('tr[data-match="error"]')).toContainText("keine bezahlte Bestellung");
  await admin.getByTestId("tracking-apply").click();
  await expect(admin.getByTestId("tracking-result")).toContainText("1 versandt");
  await admin.getByTestId("ship-filter-SHIPPED").click();
  await expect(admin.locator(`tr[data-order="${orderNumber}"]`)).toBeVisible();

  const agent = await browser.newPage();
  await login(agent, "agent1@demo.local");
  await agent.goto(`/agent/leads?status=WON&stage=SHIPPED`);
  const row = agent.locator(`tr[data-lead="${leadId}"]`);
  await expect(agent.getByTestId("stage-filter")).toBeVisible();
  await expect(row.getByTestId("order-stage")).toContainText("Versandt");
  await expect(row.getByTestId("tracking-no")).toContainText("DHL 00340434161234567890");
  // Sendungsnummer per E-Mail an den Kunden (einzige erlaubte Aktion)
  await row.getByTestId("tracking-actions").getByRole("button", { name: "Sendungsnummer per E-Mail" }).click();
  const msg = agent.getByTestId("message-dialog");
  await expect(msg.getByLabel("Nachricht")).toHaveValue(/00340434161234567890/);
  await msg.getByTestId("message-send").click();
  await expect(msg.getByTestId("message-result")).toContainText("Versendet");
  expect(receivedMails().some((m) => m.data.includes("00340434161234567890"))).toBe(true);
  await admin.close();
  await agent.close();
});

test("Administrator: „Zugestellt“ → beim Operator „Zugestellt“; Lead anderem Operator zuweisen", async ({ browser }) => {
  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.goto("/agent/shipping?stage=SHIPPED");
  await admin.locator(`tr[data-order="${orderNumber}"]`).getByTestId("mark-delivered").click();
  await expect(admin.locator(`tr[data-order="${orderNumber}"]`)).toHaveCount(0);
  // Zuweisung in Leads (Administrator)
  await admin.goto(`/agent/leads?q=${customerNo}`);
  const aRow = admin.locator(`tr[data-lead="${leadId}"]`);
  const boris = await db.user.findUniqueOrThrow({ where: { email: "agent2@demo.local" } });
  await aRow.getByTestId("lead-owner-select").selectOption(boris.id);
  await expect.poll(async () => (await db.contact.findUniqueOrThrow({ where: { id: leadId } })).ownerId).toBe(boris.id);

  const agent = await browser.newPage();
  await login(agent, "agent2@demo.local");
  await agent.goto(`/agent/leads?q=${customerNo}`);
  const row = agent.locator(`tr[data-lead="${leadId}"]`);
  await expect(row.getByTestId("order-stage")).toHaveAttribute("data-stage", "DELIVERED");
  await expect(row.getByTestId("order-stage")).toContainText("Zugestellt");
  await row.getByTestId("lead-name").click();
  await expect(agent.getByTestId("card-history").locator('tr[data-kind="OWNER_CHANGE"]').first()).toContainText("Anna Becker → Jonas Wagner");
  // Agent ohne Admin-Reiter
  await expect(agent.getByRole("link", { name: "Versand", exact: true })).toHaveCount(0);
  await admin.close();
  await agent.close();
});

test("30 Tage nach „Bestellung“: zurück in „Neue Leads“ beim selben Operator, als Stammkunde, wieder bearbeitbar", async ({ page }) => {
  await db.contact.update({ where: { id: leadId }, data: { leadStatusAt: new Date(Date.now() - 31 * 24 * 3600_000) } });
  await login(page, "agent2@demo.local");
  await page.goto(`/agent/leads?q=${customerNo}`);
  const row = page.locator(`tr[data-lead="${leadId}"]`);
  await expect(row.getByTestId("lead-status")).toHaveValue("NEW");
  await expect(row.getByTestId("lead-status")).toBeEnabled();
  await expect(row.getByTestId("regular-badge")).toContainText("Stammkunde");
  await expect(row.getByTestId("lead-actions")).toBeVisible();
  const c = await db.contact.findUniqueOrThrow({ where: { id: leadId }, include: { owner: true } });
  expect(c).toMatchObject({ isRegular: true, orderStage: null });
  expect(c.owner?.email).toBe("agent2@demo.local");
});
