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

/** Laufender Anruf (im Zoiper): Ergebnis = Lead-Status im hervorgehobenen Dropdown. */
export function inCallStatus(page: Page) {
  return page.locator('[data-testid="lead-status"][data-in-call="1"]');
}

export async function closeCallWithStatus(page: Page, status: string) {
  const sel = inCallStatus(page);
  await sel.selectOption(status);
  await sel.waitFor({ state: "detached" }).catch(() => undefined);
  await page.waitForLoadState("networkidle");
}
