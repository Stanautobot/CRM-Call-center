import type { Page } from "@playwright/test";

export const PASSWORD = "demo1234";

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel(/E-Mail/).fill(email);
  await page.getByLabel(/Passwort/).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  if (password === PASSWORD) {
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    await page.waitForLoadState("networkidle");
  }
}

// Aus prisma/seed.ts: Kontakt #5 (mit Einwilligung), Kontakt #1 (Sperrliste)
export const CONTACT_OK = { raw: "0351 4001055", e164: "+493514001055" };
export const CONTACT_DNC = { raw: "0351 4000211", e164: "+493514000211" };

/** tel:/sip:-Links nicht wirklich öffnen, sondern mitschreiben (Zoiper gibt es im Test nicht). */
export function recordLinks(page: Page) {
  return page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    HTMLAnchorElement.prototype.click = function () {
      w.__opened.push(this.href);
    };
  });
}
export const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
