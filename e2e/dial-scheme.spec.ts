import { test, expect } from "@playwright/test";
import { CONTACT_OK, login } from "./helpers";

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

  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  await expect(page.getByTestId("active-call")).toBeVisible();
  await expect(page.getByTestId("dial-copied")).toContainText("03514001055");
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toEqual(["sip:03514001055@sip.beispiel.de"]);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("03514001055");
  await page.getByTestId("active-call").getByRole("button", { name: "Nicht erreicht" }).click();
  await expect(page.getByTestId("active-call")).toBeHidden();
});

test("ungültiger SIP-Server wird abgelehnt", async ({ page }) => {
  await login(page, "agent5@demo.local");
  await page.getByTestId("current-user").click();
  await page.getByLabel(/SIP-Server/).fill("nicht gültig?x=1");
  await page.getByTestId("dial-form").getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByTestId("dial-form").getByRole("alert")).toBeVisible();
});
