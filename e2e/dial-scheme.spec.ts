import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { E2E_DB } from "../playwright.config";

const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("Zoiper-Einstellung: Variante testen → verwenden → „Anrufen“ öffnet genau diesen Link + Nummer in Zwischenablage", async ({ page }) => {
  // geöffnete Links mitschneiden (statt Zoiper/Skype zu starten)
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    HTMLAnchorElement.prototype.click = function () {
      w.__opened.push(this.href);
    };
  });
  await login(page, "agent2@demo.local");
  await page.getByTestId("current-user").click();

  await page.getByLabel("Nummer für den Test").fill("030 1234567");
  const variants = page.getByTestId("dial-variants").getByRole("listitem");
  await expect(variants).toHaveCount(9);
  // „Öffnen“ legt keinen Anruf an, öffnet nur den Link
  await variants.filter({ hasText: "sip:0301234567" }).getByRole("button", { name: "Öffnen" }).click();
  expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual(["sip:0301234567"]);

  await page.getByLabel(/SIP-Server/).fill("sip.beispiel.de");
  await expect(variants).toHaveCount(12);
  await page.getByRole("button", { name: "Verwenden: sip:0301234567@sip.beispiel.de" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/SIP-Server/)).toHaveValue("sip.beispiel.de");

  // „Anrufen“ in der Lead-Zeile (eigener Lead mit Nummer, nicht gesperrt)
  const lead = await db.contact.findFirstOrThrow({
    where: { owner: { email: "agent2@demo.local" }, deletedAt: null, leadStatus: { notIn: ["DO_NOT_CALL", "WON"] }, consents: { some: { status: "GRANTED" } }, phones: { some: { e164: { startsWith: "+49" } } } },
    include: { phones: { orderBy: { isPrimary: "desc" } } },
  });
  const e164 = lead.phones[0].e164;
  const national = "0" + e164.slice(3);
  await page.goto(`/agent/leads?q=${lead.customerNo}`);
  await page.locator(`tr[data-lead="${lead.id}"]`).getByTestId(`dial-${e164}`).click();
  await expect(page.getByTestId("dial-copied")).toContainText(national);
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toEqual([`sip:${national}@sip.beispiel.de`]);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(national);
});

test("ungültiger SIP-Server wird abgelehnt", async ({ page }) => {
  await login(page, "agent5@demo.local");
  await page.getByTestId("current-user").click();
  await page.getByLabel(/SIP-Server/).fill("nicht gültig?x=1");
  await page.getByTestId("dial-form").getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByTestId("dial-form").getByRole("alert")).toBeVisible();
});
