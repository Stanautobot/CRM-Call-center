import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login, opened, recordLinks } from "./helpers";
import { E2E_DB } from "../playwright.config";

/**
 * Telefonie im Bereich „Leads“: „Anrufen“ übergibt nur an Zoiper und vermerkt „Anruf gestartet“;
 * eingehende Anrufe: Nummer eintippen → Karte in „Leads“ oder „Neuer Lead“.
 */
test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

const row = (page: import("@playwright/test").Page, id: string) => page.locator(`tr[data-lead="${id}"]`);

test("„Anrufen“ in der Lead-Zeile öffnet nur Zoiper: kein Anruf im CRM, Status bleibt, „Anruf gestartet“ in der Karte", async ({ page }) => {
  await recordLinks(page);
  const lead = await db.contact.findFirstOrThrow({
    where: { owner: { email: "agent1@demo.local" }, deletedAt: null, leadStatus: { notIn: ["DO_NOT_CALL", "WON"] }, phones: { some: {} } },
    include: { phones: { orderBy: { isPrimary: "desc" } } },
  });
  await login(page, "agent1@demo.local");
  await page.getByRole("button", { name: "Verfügbar" }).click();
  const callsBefore = await db.call.count();
  await page.goto(`/agent/leads?q=${lead.customerNo}`);
  const status = await row(page, lead.id).getByTestId("lead-status").inputValue();
  await row(page, lead.id).getByTestId(`dial-${lead.phones[0].e164}`).click();
  await expect.poll(async () => (await opened(page)).length).toBe(1);
  await expect(page.getByTestId("active-call")).toHaveCount(0);
  await expect(row(page, lead.id).getByTestId("lead-status")).toHaveValue(status);
  expect(await db.call.count()).toBe(callsBefore);
  await row(page, lead.id).getByTestId("lead-name").click();
  await expect(page.getByTestId("card-history").locator('tr[data-kind="CALL_STARTED"]').first()).toContainText("Anna Becker");
  await expect(page.getByRole("button", { name: "Verfügbar" })).toHaveAttribute("aria-pressed", "true");
});

test("Sperrliste: Anrufen-Knopf in der Lead-Zeile deaktiviert", async ({ page }) => {
  const dnc = await db.doNotCall.findFirstOrThrow();
  const phone = await db.phone.findUniqueOrThrow({ where: { e164: dnc.e164 }, include: { contact: true } });
  await login(page, "supervisor@demo.local"); // sieht alle Leads
  await page.goto(`/agent/leads?q=${phone.contact.customerNo}`);
  await expect(row(page, phone.contactId).getByTestId(`dial-${dnc.e164}`)).toBeDisabled();
});

test("Eingehend: Nummer eintippen → Lead gefunden → „Kundenkarte öffnen“ öffnet die Karte in Leads", async ({ page }) => {
  const lead = await db.contact.findFirstOrThrow({ where: { owner: { email: "agent3@demo.local" }, deletedAt: null, phones: { some: {} } }, include: { phones: true } });
  await login(page, "agent3@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill(lead.phones[0].e164);
  const hits = page.getByTestId("inbound-hits");
  await hits.getByRole("link", { name: "Kundenkarte öffnen" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/agent/leads\\?q=${lead.customerNo}&open=${lead.id}`));
  await expect(page.getByTestId("lead-card")).toBeVisible();
  await expect(page.getByTestId("lead-card")).toContainText(`#${lead.customerNo}`);
});

test("Eingehend unbekannt → „Neuen Lead anlegen“ (Nummer vorausgefüllt) → Karte des neuen Leads; Duplikat erkannt", async ({ page }) => {
  await login(page, "agent4@demo.local");
  await page.getByLabel("Nummer des Anrufers").fill("0171 9876543");
  await expect(page.getByText("Kein Kontakt mit dieser Nummer.")).toBeVisible();
  await page.getByTestId("inbound-new-lead").click();
  const dlg = page.getByTestId("new-lead-dialog");
  await expect(dlg.getByLabel("Telefon")).toHaveValue("0171 9876543");
  await dlg.getByLabel("Nachname").fill("Neumann-E2E");
  await dlg.getByTestId("new-lead-save").click();
  await expect(page).toHaveURL(/\/agent\/leads\?q=\d{5}&open=/);
  await expect(page.getByTestId("lead-card")).toContainText("Neumann-E2E");
  const c = await db.contact.findFirstOrThrow({ where: { lastName: "Neumann-E2E" }, include: { owner: true } });
  expect(c).toMatchObject({ source: "INBOUND_CALL", leadStatus: "NEW" });
  expect(c.owner?.email).toBe("agent4@demo.local");

  // gleiche Nummer erneut → Hinweis mit Link zum vorhandenen Lead
  await page.getByTestId("new-lead").click();
  await dlg.getByLabel("Nachname").fill("Doppelt");
  await dlg.getByLabel("Telefon").fill("+49 171 9876543");
  await dlg.getByTestId("new-lead-save").click();
  await expect(dlg.getByRole("alert")).toContainText(`#${c.customerNo}`);
  await dlg.getByRole("button", { name: "Lead öffnen" }).click();
  await expect(page.getByTestId("lead-card")).toContainText("Neumann-E2E");
});

test("Alte Bereiche entfernt: kein Menüpunkt, Seiten nicht erreichbar", async ({ page }) => {
  await login(page, "admin@demo.local");
  for (const name of ["Kampagnen-Modus", "Kontakte", "Tickets", "Wissen", "Trichter", "Anrufe"]) {
    await expect(page.getByRole("navigation").getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  for (const path of ["/dialer", "/contacts", "/tickets", "/kb", "/deals", "/calls"]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
  expect(await db.call.count()).toBe(0);
});
