import { test, expect } from "@playwright/test";
import { CONTACT_OK, inCallStatus, login } from "./helpers";

test.describe.configure({ mode: "serial" });

let ticketUrl = "";

test("Eingehender Anruf → Ticket aus Anruf (P1) → SLA + Verlauf, Anruf verknüpft", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill(CONTACT_OK.raw);
  await page.getByTestId("inbound-hits").getByRole("button", { name: "Anruf annehmen" }).click();
  await expect(page).toHaveURL(/\/contacts\/[^/]+$/);
  const contactUrl = page.url();
  await page.getByTestId("ticket-from-call").click();
  await expect(page.getByTestId("ticket-context")).toContainText("+49 351 4001055");

  await page.getByLabel("Betreff").fill("Rechnung doppelt abgebucht (E2E)");
  await page.getByLabel("Beschreibung").fill("Kunde sieht zwei Abbuchungen à 29,90 €.");
  await page.getByLabel(/^P1/).check();
  await page.getByLabel("Kategorie").selectOption("BILLING");
  await page.getByRole("button", { name: "Ticket anlegen" }).click();

  await expect(page.getByTestId("ticket-title")).toContainText("Rechnung doppelt abgebucht (E2E)");
  ticketUrl = page.url();
  await expect(page.locator("[data-sla]").first()).toHaveAttribute("data-sla", "ok");
  await expect(page.getByTestId("ticket-history")).toContainText("Ticket angelegt");
  await expect(page.getByText(/Verknüpfter Anruf/)).toBeVisible();

  // Anruf läuft noch → auf der Kontaktseite Status wählen → „Eskaliert“ (Ticket vorhanden)
  await page.goto(contactUrl);
  await inCallStatus(page).selectOption("IN_PROGRESS");
  await expect(page.getByTestId("call-history").getByRole("row").first()).toContainText("Eskaliert");
});

test("Status, Priorität und Kommentar landen im Verlauf", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(ticketUrl);
  await page.getByLabel("Kommentar", { exact: true }).fill("Buchhaltung informiert");
  await page.getByRole("button", { name: "Kommentar hinzufügen" }).click();
  await expect(page.getByTestId("ticket-history")).toContainText("Buchhaltung informiert");

  await page.getByLabel("Status").selectOption("PENDING");
  await page.getByLabel("Priorität").selectOption("P2");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByTestId("ticket-history")).toContainText("Status: Offen → Wartet auf Kunde");
  await expect(page.getByTestId("ticket-history")).toContainText("Priorität: P1 → P2");
});

test("Eskalation nach Vorlage", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(ticketUrl);
  await page.getByText("Eskalieren", { exact: true }).click();
  await page.getByLabel("Was ist passiert?").fill("Doppelte Abbuchung");
  await page.getByLabel(/Auswirkung/).fill("Kunde hat 29,90 € zu viel bezahlt");
  await page.getByLabel(/Was wurde bereits versucht/).fill("Zahlungsdaten geprüft");
  await page.getByLabel("Was wird benötigt?").fill("Erstattung durch Buchhaltung");
  await page.getByLabel("Bis wann?").fill("morgen 12:00");
  await page.getByRole("button", { name: "Eskalation senden" }).click();
  await expect(page.getByTestId("ticket-status")).toHaveText("Eskaliert");
  const history = page.getByTestId("ticket-history");
  await expect(history).toContainText("Eskaliert an Stefan Hoffmann");
  await expect(history).toContainText("Kunde hat 29,90 € zu viel bezahlt");
});

test("E-Mail-Vorlage in Sprache des Kontakts, Versand wird im Verlauf vermerkt", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto(ticketUrl);
  await page.getByLabel("Vorlage").selectOption("NEED_INFO");
  await expect(page.getByLabel("Betreff", { exact: true })).not.toHaveValue("");
  const subject = await page.getByLabel("Betreff", { exact: true }).inputValue();
  expect(subject).toMatch(/#\d+/);
  await page.getByRole("button", { name: /Im E-Mail-Programm öffnen/ }).click();
  await expect(page.getByTestId("ticket-history")).toContainText("E-Mail vorbereitet");
});

test("Gelöst → Wissensartikel aus Ticket (vorausgefüllt) → Suche", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  await page.goto(ticketUrl);
  await page.getByLabel("Kommentar", { exact: true }).fill("Erstattung veranlasst, Gutschrift in 3 Tagen.");
  await page.getByRole("button", { name: "Kommentar hinzufügen" }).click();
  await expect(page.getByTestId("ticket-history")).toContainText("Erstattung veranlasst");
  await page.getByLabel("Status").selectOption("RESOLVED");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.locator("[data-sla]").first()).toHaveAttribute("data-sla", "done");

  await page.getByRole("link", { name: /Wissensartikel erstellen/ }).click();
  await expect(page.getByLabel("Titel")).toHaveValue("Rechnung doppelt abgebucht (E2E)");
  await expect(page.getByLabel("Lösung")).toHaveValue("Erstattung veranlasst, Gutschrift in 3 Tagen.");
  await page.getByLabel("Titel").fill("Doppelte Abbuchung erstatten");
  await page.getByLabel(/Tags/).fill("abrechnung, erstattung");
  await page.getByRole("button", { name: "Artikel speichern" }).click();
  await expect(page.getByTestId("kb-title")).toHaveText("Doppelte Abbuchung erstatten");
  await expect(page.getByRole("link", { name: /Rechnung doppelt abgebucht \(E2E\)/ })).toBeVisible();

  await page.goto("/kb?q=erstattung");
  await expect(page.getByTestId("kb-list")).toContainText("Doppelte Abbuchung erstatten");
});

test("Überfällige Tickets: rot markiert, Filter und Supervisor-Kennzahl", async ({ page }) => {
  await login(page, "supervisor@demo.local");
  const kpi = Number((await page.getByTestId("kpi-overdue-tickets").textContent())!.replace(/\D/g, ""));
  expect(kpi).toBeGreaterThan(0);
  await page.goto("/tickets?overdue=1");
  const rows = page.getByTestId("tickets-table").getByRole("row");
  await expect(rows).toHaveCount(kpi);
  for (const s of await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-sla")))) expect(s).toBe("overdue");
});
