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

test("Eingehender Anruf: Nummer in die Suche in „Leads“ → Lead gefunden → Karte öffnen (kein eigener Block auf der Startseite)", async ({ page }) => {
  const lead = await db.contact.findFirstOrThrow({ where: { owner: { email: "agent3@demo.local" }, deletedAt: null, phones: { some: {} } }, include: { phones: true } });
  await login(page, "agent3@demo.local");
  await expect(page.getByText("Eingehender Anruf")).toHaveCount(0);
  await expect(page.getByLabel("Nummer des Anrufers")).toHaveCount(0);
  await page.goto("/agent/leads");
  await page.getByRole("search").getByLabel("Name, Telefon oder E-Mail").fill(lead.phones[0].e164);
  await page.getByRole("search").getByLabel("Name, Telefon oder E-Mail").press("Enter");
  await row(page, lead.id).getByTestId("lead-name").click();
  await expect(page.getByTestId("lead-card")).toBeVisible();
  await expect(page.getByTestId("lead-card")).toContainText(`#${lead.customerNo}`);
});

test("Unbekannter Anrufer → „Neuer Lead“ in „Leads“ → Karte des neuen Leads; Duplikat erkannt", async ({ page }) => {
  await login(page, "agent4@demo.local");
  await page.goto("/agent/leads");
  await page.getByTestId("new-lead").click();
  const dlg = page.getByTestId("new-lead-dialog");
  await dlg.getByLabel("Telefon").fill("0171 9876543");
  await dlg.getByLabel("Nachname").fill("Neumann-E2E");
  await dlg.getByTestId("new-lead-save").click();
  await expect(page).toHaveURL(/\/agent\/leads\?q=\d{5}&open=/);
  await expect(page.getByTestId("lead-card")).toContainText("Neumann-E2E");
  const c = await db.contact.findFirstOrThrow({ where: { lastName: "Neumann-E2E" }, include: { owner: true } });
  expect(c).toMatchObject({ leadStatus: "NEW" });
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
