import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { inCallStatus, login } from "./helpers";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

const agentId = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email } })).id;
const bucket = async (page: Page, s: string) => Number(await page.getByTestId(`bucket-${s}`).textContent());
const rows = (page: Page) => page.locator('[data-testid="lead-table"] > tr[data-lead]');
const row = (page: Page, id: string) => page.locator(`tr[data-lead="${id}"]`);
function recordLinks(page: Page) {
  return page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    HTMLAnchorElement.prototype.click = function () {
      w.__opened.push(this.href);
    };
  });
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);

test("Status-Menü mit Anzahl aus der DB, Tabelle mit allen Spalten", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await expect(page.getByTestId("operator-name")).toHaveText("Operator Anna");
  const id = await agentId("agent1@demo.local");
  for (const s of ["NEW", "NO_ANSWER", "CALLBACK", "OFFER_SENT", "EMAIL_SENT"] as const) {
    expect(await bucket(page, s)).toBe(await db.contact.count({ where: { ownerId: id, leadStatus: s, deletedAt: null } }));
  }
  await page.getByTestId("lead-buckets").getByRole("link", { name: /Nicht erreicht/ }).click();
  await expect(page.getByTestId("lead-table-title")).toContainText("Nicht erreicht");
  for (const s of await rows(page).evaluateAll((r) => r.map((x) => x.getAttribute("data-status")))) expect(s).toBe("NO_ANSWER");
  for (const h of ["Name", "Produkt", "Rabatt", "Kommentar", "Status", "Letzte Aktion", "Aktionen"]) {
    await expect(page.getByRole("columnheader", { name: new RegExp(`^${h}`) })).toBeVisible();
  }
  // Tooltips der Aktionen
  const acts = rows(page).first().getByTestId("lead-actions");
  for (const name of ["E-Mail", "Mahnung", "WhatsApp", "SMS"]) await expect(acts.getByRole("button", { name, exact: true })).toHaveAttribute("title", name);
  await expect(acts.getByRole("button", { name: /^Anrufen/ })).toHaveAttribute("title", /Anrufen/);
});

test("50 je Seite, Blättern, Gesamtzahl; Suche nach E-Mail und Telefon; Filter; Sortierung", async ({ page }) => {
  await login(page, "supervisor@demo.local"); // sieht alle Leads
  await page.goto("/agent/leads");
  const total = await db.contact.count({ where: { deletedAt: null } });
  await expect(page.getByTestId("lead-total")).toHaveText(`${total} Leads`);
  await expect(rows(page)).toHaveCount(50);
  await expect(page.getByTestId("page-info")).toContainText(`Seite 1 von ${Math.ceil(total / 50)}`);
  await page.getByTestId("next-page").click();
  await expect(page.getByTestId("page-info")).toContainText("Seite 2");
  await expect(rows(page).first().locator("td").first()).toHaveText("51.");
  await page.getByTestId("prev-page").click();
  await expect(page.getByTestId("page-info")).toContainText("Seite 1");

  const c = await db.contact.findFirstOrThrow({ where: { email: { not: null } }, include: { phones: true } });
  await page.getByPlaceholder("Name, Telefon oder E-Mail").fill(c.email!);
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, c.id)).toBeVisible();
  await page.getByPlaceholder("Name, Telefon oder E-Mail").fill(c.phones[0].e164.replace("+49", "0"));
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(row(page, c.id)).toBeVisible();

  await page.goto("/agent/leads");
  const p = await db.product.findFirstOrThrow({ where: { name: "Omega-3 Fischöl 120 Kapseln" } });
  await page.getByRole("search").getByLabel("Produkt").selectOption(p.id);
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(page.getByTestId("lead-total")).toHaveText(`${await db.contact.count({ where: { productId: p.id } })} Leads`);

  await page.goto("/agent/leads");
  await page.getByTestId("sort-name").click();
  await expect(page).toHaveURL(/sort=name&dir=asc/);
  const asc = await rows(page).getByTestId("lead-name").allTextContents();
  await page.getByTestId("sort-name").click();
  await expect(page).toHaveURL(/dir=desc/);
  const desc = await rows(page).getByTestId("lead-name").allTextContents();
  expect(asc[0]).not.toBe(desc[0]);
  await expect(page.getByRole("columnheader", { name: /^Name/ })).toHaveAttribute("aria-sort", "descending");
});

test("Produkt, Rabatt, Kommentar in der Zeile: gespeichert, „letzte Aktion“ aktualisiert, Historie", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const r = rows(page).first();
  const id = (await r.getAttribute("data-lead"))!;
  const product = await db.product.findFirstOrThrow({ where: { name: "Kollagen-Pulver 300 g" } });

  await r.getByTestId("lead-product").selectOption(product.id);
  await expect.poll(async () => (await db.contact.findUniqueOrThrow({ where: { id } })).productId).toBe(product.id);
  await row(page, id).getByTestId("lead-discount").selectOption("4");
  await expect.poll(async () => (await db.contact.findUniqueOrThrow({ where: { id } })).discountPct).toBe(4);

  await row(page, id).getByTestId("comment-view").click();
  await row(page, id).getByTestId("comment-input").fill("Will Angebot bis Freitag");
  await row(page, id).getByTestId("comment-input").press("Enter");
  await expect(row(page, id).getByTestId("comment-view")).toHaveText("Will Angebot bis Freitag");
  // Zeitpunkt und Autor des Kommentars
  const today = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeZone: "Europe/Berlin" }).format(new Date());
  await expect(row(page, id).getByTestId("comment-meta")).toContainText(today);
  await expect(row(page, id).getByTestId("comment-meta")).toContainText("Anna Becker");
  // Escape verwirft
  await row(page, id).getByTestId("comment-view").click();
  await row(page, id).getByTestId("comment-input").fill("verworfen");
  await row(page, id).getByTestId("comment-input").press("Escape");
  await expect(row(page, id).getByTestId("comment-view")).toHaveText("Will Angebot bis Freitag");

  await expect(row(page, id).getByTestId("last-action")).not.toHaveText("—");
  await row(page, id).getByTestId("lead-name").click();
  const hist = page.getByTestId("lead-card").getByTestId("card-history");
  await expect(hist).toContainText("Produkt geändert");
  await expect(hist).toContainText("Kollagen-Pulver 300 g");
  await expect(hist).toContainText("Rabatt geändert");
  await expect(hist).toContainText("Will Angebot bis Freitag");
  await expect(hist).toContainText("Anna Becker");
});

test("Kundenkarte klappt unter der Zeile auf, nur eine offen, zweiter Klick schließt, Seite bleibt", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto("/agent?status=NO_ANSWER");
  const url = page.url();
  const [a, b] = await rows(page).evaluateAll((r) => r.slice(0, 2).map((x) => x.getAttribute("data-lead")!));
  await row(page, a).locator("td").nth(6).click(); // Klick auf die Zeile (Spalte „Letzte Aktion“)
  const card = page.getByTestId("lead-card");
  await expect(card).toHaveCount(1);
  // direkt unter der Zeile
  expect(await row(page, a).evaluate((tr) => tr.nextElementSibling?.querySelector('[data-testid="lead-card"]') != null)).toBe(true);
  for (const s of ["Persönliche Daten", "Kontaktdaten", "Bestellhistorie", "Kundenhistorie"]) await expect(card).toContainText(s);
  for (const s of ["Adresse", "PLZ", "Ort", "Land", "Telefon 2", "WhatsApp"]) await expect(card).toContainText(s);
  await row(page, b).getByTestId("lead-name").click();
  await expect(page.getByTestId("lead-card")).toHaveCount(1);
  expect(await row(page, b).evaluate((tr) => tr.nextElementSibling?.querySelector('[data-testid="lead-card"]') != null)).toBe(true);
  await row(page, b).getByTestId("lead-name").click();
  await expect(page.getByTestId("lead-card")).toHaveCount(0);
  expect(page.url()).toBe(url);
});

test("Bestellhistorie mit Betrag, Rabatt, Status, Zahlungsart", async ({ page }) => {
  const withOrders = await db.contact.findFirstOrThrow({ where: { orders: { some: {} }, owner: { email: "agent1@demo.local" } }, include: { orders: true } });
  await login(page, "agent1@demo.local");
  await page.goto(`/agent/leads?status=${withOrders.leadStatus}`);
  await page.getByPlaceholder("Name, Telefon oder E-Mail").fill(withOrders.lastName!);
  await page.getByRole("button", { name: "Anwenden" }).click();
  await row(page, withOrders.id).getByTestId("lead-name").click();
  const orders = page.getByTestId("card-orders");
  await expect(orders.locator("tbody tr")).toHaveCount(withOrders.orders.length);
  await expect(orders).toContainText(withOrders.orders[0].number);
  await expect(orders).toContainText("€");
});

test("E-Mail ohne angebundenen Dienst: ehrlicher Hinweis → E-Mail-Programm → erst nach Bestätigung „gesendet“", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent2@demo.local");
  const id = await agentId("agent2@demo.local");
  const lead = await db.contact.findFirstOrThrow({ where: { ownerId: id, leadStatus: "NEW", email: { not: null }, consents: { some: { status: "GRANTED" } } } });
  const before = await bucket(page, "EMAIL_SENT");
  await row(page, lead.id).getByRole("button", { name: "E-Mail", exact: true }).click();
  const dlg = page.getByTestId("message-dialog");
  await expect(dlg.getByTestId("not-configured")).toContainText("NICHT automatisch versendet");
  await expect(dlg.getByLabel("Nachricht")).toHaveValue(/Guten Tag/);
  await dlg.getByRole("button", { name: "Im E-Mail-Programm öffnen" }).click();
  await expect(dlg.getByTestId("confirm-sent")).toBeVisible();
  expect((await opened(page)).some((l) => l.startsWith(`mailto:${encodeURIComponent(lead.email!)}`))).toBe(true);
  // noch NICHT als gesendet gezählt
  expect(await bucket(page, "EMAIL_SENT")).toBe(before);
  expect((await db.activity.findFirstOrThrow({ where: { contactId: lead.id, type: "EMAIL" } })).delivery).toBe("PREPARED");
  await dlg.getByRole("button", { name: "Ja, gesendet" }).click();
  await expect(dlg.getByTestId("message-result")).toContainText("manuell versendet");
  await dlg.getByRole("button", { name: "Schließen" }).first().click();
  await expect(page.getByTestId("bucket-EMAIL_SENT")).toHaveText(String(before + 1));
  expect((await db.activity.findFirstOrThrow({ where: { contactId: lead.id, type: "EMAIL" } })).delivery).toBe("CONFIRMED_BY_AGENT");
});

test("Mahnung (rot) mit Bestellung; ohne Bestätigung bleibt sie „vorbereitet“", async ({ page }) => {
  await recordLinks(page);
  const c = await db.contact.findFirstOrThrow({ where: { orders: { some: {} }, email: { not: null }, owner: { email: "agent3@demo.local" } } });
  await login(page, "agent3@demo.local");
  await page.goto(`/agent/leads?q=${encodeURIComponent(c.email!)}`);
  const btn = row(page, c.id).getByRole("button", { name: "Mahnung", exact: true });
  await expect(btn).toHaveClass(/text-red-600/);
  await btn.click();
  const dlg = page.getByTestId("message-dialog");
  await expect(dlg.getByRole("heading")).toHaveText("Mahnung senden");
  await expect(dlg.getByLabel("Betreff")).toHaveValue(/B-\d+/); // Vorlage in der Sprache des Kunden
  await dlg.getByRole("button", { name: "Im E-Mail-Programm öffnen" }).click();
  await dlg.getByRole("button", { name: "Nein" }).click();
  await expect(dlg.getByTestId("message-result")).toContainText("vorbereitet");
  await dlg.getByRole("button", { name: "Schließen" }).first().click();
  await row(page, c.id).getByTestId("lead-name").click();
  const mahnung = page.getByTestId("card-history").locator('tr[data-kind="MAHNUNG"]').first();
  await expect(mahnung).toContainText("vorbereitet (Versand nicht bestätigt)");
});

test("WhatsApp/SMS: Hinweis „nicht angebunden“; gesperrte Nummer → Knöpfe deaktiviert", async ({ page }) => {
  await login(page, "agent4@demo.local");
  const r = rows(page).first();
  await r.getByRole("button", { name: "SMS", exact: true }).click();
  await expect(page.getByTestId("message-dialog").getByTestId("not-configured")).toContainText("SMS");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("message-dialog")).toHaveCount(0);

  const id = (await r.getAttribute("data-lead"))!;
  page.once("dialog", (d) => d.accept());
  await r.getByTestId("lead-status").selectOption("DO_NOT_CALL");
  await expect(row(page, id)).toHaveCount(0);
  await page.goto("/agent/leads?status=DO_NOT_CALL");
  for (const n of ["SMS", "WhatsApp"]) await expect(row(page, id).getByRole("button", { name: n, exact: true })).toBeDisabled();
  await expect(row(page, id).getByRole("button", { name: /^Anrufen/ })).toBeDisabled();
});

test("Statuswechsel → Lead wechselt Kategorie, Historie zeigt alt → neu", async ({ page }) => {
  await login(page, "agent5@demo.local");
  const before = await bucket(page, "NEW");
  const r = rows(page).first();
  const id = (await r.getAttribute("data-lead"))!;
  await r.getByTestId("lead-status").selectOption("INTERESTED");
  await expect(page.getByTestId("bucket-NEW")).toHaveText(String(before - 1));
  await page.goto("/agent/leads?status=INTERESTED");
  await row(page, id).getByTestId("lead-name").click();
  await expect(page.getByTestId("card-history").locator('tr[data-kind="STATUS_CHANGE"]').first()).toContainText("Neue Leads → Interessiert");
});

test("Gleicher Status erneut während Anruf (wieder nicht erreicht) schließt den Anruf", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent4@demo.local");
  const pick = await db.contact.findFirstOrThrow({ where: { ownerId: await agentId("agent4@demo.local"), leadStatus: "NEW", consents: { some: {} } } });
  const lead = await db.contact.update({ where: { id: pick.id }, data: { leadStatus: "NO_ANSWER" } });
  await page.goto(`/agent/leads?q=${lead.customerNo}`);
  await row(page, lead.id).getByRole("button", { name: /^Anrufen/ }).click();
  await inCallStatus(page).selectOption("NO_ANSWER");
  await expect(row(page, lead.id)).not.toHaveAttribute("data-in-call", "1");
  const call = await db.call.findFirstOrThrow({ where: { contactId: lead.id }, orderBy: { startedAt: "desc" } });
  expect(call).toMatchObject({ state: "COMPLETED", disposition: "NO_ANSWER" });
});

test("Anrufen aus der Tabelle → Ergebnis → Kategorie „Nicht erreicht“, letzte Aktion gesetzt", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent3@demo.local");
  await page.getByRole("button", { name: "Verfügbar" }).click();
  const naBefore = await bucket(page, "NO_ANSWER");
  const lead = await db.contact.findFirstOrThrow({ where: { ownerId: await agentId("agent3@demo.local"), leadStatus: "NEW", consents: { some: {} } } });
  await row(page, lead.id).getByRole("button", { name: /^Anrufen/ }).click();
  // keine Anrufleiste: die Zeile ist hervorgehoben, das Status-Dropdown ist das Ergebnis
  await expect(page.getByTestId("active-call")).toHaveCount(0);
  await expect(row(page, lead.id)).toHaveAttribute("data-in-call", "1");
  await expect(row(page, lead.id).getByTestId("call-timer")).toBeVisible();
  await inCallStatus(page).selectOption("NO_ANSWER");
  await expect(row(page, lead.id)).toHaveCount(0); // Lead wechselt aus „Neue Leads“
  await expect(page.getByTestId("bucket-NO_ANSWER")).toHaveText(String(naBefore + 1));
  expect((await db.contact.findUniqueOrThrow({ where: { id: lead.id } })).lastActionAt).not.toBeNull();
});

test("Admin pflegt Produktkatalog → Produkt erscheint in der Lead-Tabelle", async ({ browser }) => {
  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.goto("/admin/products");
  await admin.getByTestId("product-new").getByLabel("Produkt").fill("Smart-Meter Einbau");
  await admin.getByTestId("product-new").getByRole("button", { name: "Hinzufügen" }).click();
  await expect(admin.getByTestId("products-table").locator('input[value="Smart-Meter Einbau"]')).toBeVisible();
  const agent = await browser.newPage();
  await login(agent, "agent1@demo.local");
  await expect(rows(agent).first().getByTestId("lead-product").locator("option", { hasText: "Smart-Meter Einbau" })).toHaveCount(1);
  await admin.close();
  await agent.close();
});

test("Reiter Statistik und Supervisor-Spalte Betreuer", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.getByRole("link", { name: "Statistik", exact: true }).click();
  await expect(page.getByTestId("my-lead-bars")).toBeVisible();
  await page.getByRole("link", { name: "Leads", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Betreuer" })).toHaveCount(0);
});

test("Fünfstellige Kundennummer: in Tabelle, Karte und Suche", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const r = rows(page).first();
  const id = (await r.getAttribute("data-lead"))!;
  const c = await db.contact.findUniqueOrThrow({ where: { id } });
  expect(c.customerNo).toBeGreaterThanOrEqual(10001);
  expect(String(c.customerNo)).toMatch(/^\d{5}$/);
  await expect(r.getByTestId("customer-no")).toHaveText(`#${c.customerNo}`);
  await r.getByTestId("lead-name").click();
  await expect(page.getByTestId("lead-card")).toContainText(`#${c.customerNo}`);
  await page.goto(`/agent/leads?q=${c.customerNo}`);
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, id)).toBeVisible();
  const all = await db.contact.findMany({ select: { customerNo: true } });
  expect(new Set(all.map((x) => x.customerNo)).size).toBe(all.length);
});

test("Anrufen aus der Tabelle → Status „Bestellung“ in derselben Zeile schließt den Anruf, Agent verfügbar", async ({ page }) => {
  await recordLinks(page);
  await login(page, "agent2@demo.local");
  await page.getByRole("button", { name: "Verfügbar" }).click();
  const lead = await db.contact.findFirstOrThrow({ where: { ownerId: await agentId("agent2@demo.local"), leadStatus: "NEW", consents: { some: {} } } });
  await page.goto(`/agent/leads?q=${lead.customerNo}`);
  await row(page, lead.id).getByRole("button", { name: /^Anrufen/ }).click();
  await expect(row(page, lead.id)).toHaveAttribute("data-in-call", "1");
  await row(page, lead.id).getByTestId("lead-status").selectOption("WON");
  await expect(row(page, lead.id)).not.toHaveAttribute("data-in-call", "1");
  await expect(page.getByRole("button", { name: "Verfügbar" })).toHaveAttribute("aria-pressed", "true");
  const call = await db.call.findFirstOrThrow({ where: { contactId: lead.id }, orderBy: { startedAt: "desc" } });
  expect(call).toMatchObject({ state: "COMPLETED", disposition: "SUCCESS" });
});
