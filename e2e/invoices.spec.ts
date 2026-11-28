import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

const today = () => {
  const p = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("day")}${g("month")}${g("year")}`;
};
function recordLinks(page: Page) {
  return page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    HTMLAnchorElement.prototype.click = function () {
      w.__opened.push(this.href);
    };
  });
}
let invoiceId = "";
let contactId = "";

test("„Rechnung“-Symbol steht vor E-Mail und hat Tooltip", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const acts = page.locator('[data-testid="lead-table"] > tr[data-lead]').first().getByTestId("lead-actions").getByRole("button");
  await expect(acts.nth(0)).toHaveAttribute("aria-label", "Rechnung");
  await expect(acts.nth(0)).toHaveAttribute("title", "Rechnung");
  await expect(acts.nth(1)).toHaveAttribute("aria-label", "E-Mail");
});

test("Rechnung erstellen: Bankdaten, Hinweis auf fehlende Pflichtangaben, Nummer TTMMJJJJ01, nächste …02", async ({ page }) => {
  const c = await db.contact.findFirstOrThrow({ where: { owner: { email: "agent1@demo.local" }, orders: { some: {} }, email: { not: null }, productId: { not: null } } });
  contactId = c.id;
  const before = await db.invoice.count({ where: { number: { startsWith: today() } } });
  await login(page, "agent1@demo.local");
  await page.goto(`/agent/leads?q=${encodeURIComponent(c.email!)}`);
  await page.locator(`tr[data-lead="${c.id}"]`).getByRole("button", { name: "Rechnung", exact: true }).click();
  const dlg = page.getByTestId("invoice-dialog");
  await expect(dlg.getByTestId("invoice-bank")).toContainText("Autobot Unternehemen");
  await expect(dlg.getByTestId("invoice-bank")).toContainText("IBAN 123456789123456");
  await expect(dlg.getByTestId("invoice-bank")).toContainText("SWIFT XXXBSCD233");
  await expect(dlg.getByTestId("invoice-problems")).toContainText("IBAN");
  // Grundlage: erste Bestellung → Betrag übernommen
  await dlg.getByLabel("Grundlage").selectOption({ index: 1 });
  await expect(dlg.getByLabel("Gesamtbetrag (brutto, €)")).not.toHaveValue("");
  await dlg.getByRole("button", { name: "Rechnung erstellen" }).click();
  const expected = `${today()}${String(before + 1).padStart(2, "0")}`;
  await expect(dlg.getByTestId("invoice-number")).toHaveText(expected);
  const inv = await db.invoice.findUniqueOrThrow({ where: { number: expected } });
  invoiceId = inv.id;
  expect(inv.contactId).toBe(c.id);
  expect(Number(inv.netAmount) + Number(inv.vatAmount)).toBeCloseTo(Number(inv.grossAmount), 2);
  await dlg.getByRole("button", { name: "Schließen" }).last().click();

  // zweite Rechnung desselben Tages
  await page.locator(`tr[data-lead="${c.id}"]`).getByRole("button", { name: "Rechnung", exact: true }).click();
  await page.getByTestId("invoice-dialog").getByLabel("Leistung").fill("Beratung vor Ort");
  // Produkt des Leads = Nahrungsergänzungsmittel → 7 % USt.
  await page.getByTestId("invoice-dialog").getByLabel("Gesamtbetrag (brutto, €)").fill("107,00");
  await expect(page.getByTestId("invoice-sums")).toContainText("USt. 7 %");
  await expect(page.getByTestId("invoice-sums")).toContainText("100,00");
  await page.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  await expect(page.getByTestId("invoice-number")).toHaveText(`${today()}${String(before + 2).padStart(2, "0")}`);
});

test("Druckansicht: Nummer, Beträge, Bankverbindung, Verwendungszweck, Warnhinweis", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(`/invoices/${invoiceId}`);
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const doc = page.getByTestId("invoice-page");
  await expect(page.getByTestId("page-number")).toHaveText(inv.number);
  await expect(page.getByTestId("seller-name")).toHaveText("Autobot Unternehemen");
  const bank = page.getByTestId("page-bank");
  for (const s of ["Autobot Unternehemen", "IBAN 123456789123456", "SWIFT XXXBSCD233", `Verwendungszweck: ${inv.number}`]) await expect(bank).toContainText(s);
  await expect(page.getByTestId("page-sums")).toContainText("USt. 7 %");
  await expect(page.getByTestId("page-customer-no")).toHaveText(String((await db.contact.findUniqueOrThrow({ where: { id: contactId } })).customerNo));
  await expect(page.getByTestId("invoice-draft-warning")).toBeVisible();
  await expect(doc).toContainText(inv.description);
});

test("Rechnung per E-Mail: Text mit Bankdaten, Übergabe → bestätigt → Kundenhistorie", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent1@demo.local");
  const c = await db.contact.findUniqueOrThrow({ where: { id: contactId } });
  await page.goto(`/agent/leads?q=${encodeURIComponent(c.email!)}`);
  await page.locator(`tr[data-lead="${c.id}"]`).getByRole("button", { name: "Rechnung", exact: true }).click();
  await page.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  const number = (await page.getByTestId("invoice-number").textContent())!;
  await page.getByTestId("invoice-dialog").getByRole("button", { name: /Per E-Mail senden/ }).click();
  const msg = page.getByTestId("message-dialog");
  await expect(msg.getByLabel("Betreff")).toHaveValue(`Rechnung ${number}`);
  const body = await msg.getByLabel("Nachricht").inputValue();
  for (const s of ["IBAN: 123456789123456", "BIC/SWIFT: XXXBSCD233", "Autobot Unternehemen", `Verwendungszweck: ${number}`]) expect(body).toContain(s);
  await msg.getByRole("button", { name: "Im E-Mail-Programm öffnen" }).click();
  await msg.getByRole("button", { name: "Ja, gesendet" }).click();
  await expect(msg.getByTestId("message-result")).toContainText("manuell versendet");
  await msg.getByRole("button", { name: "Schließen" }).first().click();

  await page.locator(`tr[data-lead="${c.id}"]`).getByTestId("lead-name").click();
  const rows = page.getByTestId("card-history").locator('tr[data-kind="INVOICE"]');
  await expect(rows.filter({ hasText: number })).toHaveCount(2); // erstellt + versendet
  await expect(rows.filter({ hasText: "manuell versendet" }).first()).toContainText(number);
});
