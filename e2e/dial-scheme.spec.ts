import { test, expect } from "@playwright/test";
import { CONTACT_OK, login } from "./helpers";

test("Link-Art sip: in „Mein Konto“ → „Anrufen“ öffnet sip:+49… statt tel:", async ({ page }) => {
  // geöffnete Links mitschneiden (statt Skype/Zoiper zu starten)
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    HTMLAnchorElement.prototype.click = function () {
      w.__opened.push(this.href);
    };
  });
  await login(page, "agent2@demo.local");
  await page.getByTestId("current-user").click();
  await page.getByLabel(/^sip:/).check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("status")).toContainText("Gespeichert");

  await page.goto(`/contacts?q=${encodeURIComponent(CONTACT_OK.raw)}`);
  await page.getByTestId(`dial-${CONTACT_OK.e164}`).click();
  await expect(page.getByTestId("active-call")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([`sip:${CONTACT_OK.e164}`]);
  await page.getByTestId("active-call").getByRole("button", { name: "Nicht erreicht" }).click();
  await expect(page.getByTestId("active-call")).toBeHidden();
});
