import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login } from "./helpers";
import { receivedMails } from "./smtp-sink";
import { E2E_DB } from "../playwright.config";

test.describe.configure({ mode: "serial" });
const db = new PrismaClient({ datasources: { db: { url: E2E_DB } } });
test.afterAll(() => db.$disconnect());

const today = () => {
  const p = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("day")}${g("month")}${g("year")}`;
};
let invoiceId = "";
let contactId = "";

test("„Rechnung“-Symbol steht vor E-Mail und hat Tooltip", async ({ page }) => {
  await login(page, "agent1@demo.local");
  await page.goto("/agent/leads");
  const acts = page.locator('[data-testid="lead-table"] > tr[data-lead]').first().getByTestId("lead-actions").getByRole("button");
  await expect(acts.nth(0)).toHaveAttribute("aria-label", "Rechnung");
  await expect(acts.nth(0)).toHaveAttribute("title", "Rechnung");
  await expect(acts.nth(1)).toHaveAttribute("aria-label", "E-Mail");
});

test("Rechnung erstellen: Bankdaten, Hinweis auf fehlende Pflichtangaben, Nummer TTMMJJJJ01, nächste …02", async ({ page }) => {
  const c = await db.contact.findFirstOrThrow({ where: { owner: { email: "agent1@demo.local" }, orders: { some: {} }, email: { not: null }, productId: { not: null }, discountPct: null } });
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
  // Grundlage: erste Bestellung → Betrag übernommen (0 = Angebot, 1 = freie Position)
  await dlg.getByLabel("Grundlage").selectOption({ index: 2 });
  await expect(dlg.getByLabel("Einzelpreis (brutto, €)")).not.toHaveValue("");
  await expect(dlg.getByTestId("invoice-line")).toContainText("×");
  await dlg.getByRole("button", { name: "Rechnung erstellen" }).click();
  // ohne Zwischenkarte direkt zur E-Mail mit der Rechnung
  const expected = `${today()}${String(before + 1).padStart(2, "0")}`;
  const msg = page.getByTestId("message-dialog");
  await expect(msg.getByLabel("Betreff")).toHaveValue(`Rechnung ${expected}`);
  await expect(dlg).toHaveCount(0);
  const inv = await db.invoice.findUniqueOrThrow({ where: { number: expected } });
  invoiceId = inv.id;
  expect(inv.contactId).toBe(c.id);
  expect(Number(inv.netAmount) + Number(inv.vatAmount)).toBeCloseTo(Number(inv.grossAmount), 2);
  await msg.getByRole("button", { name: "Schließen" }).last().click();

  // zweite Rechnung desselben Tages
  await page.locator(`tr[data-lead="${c.id}"]`).getByRole("button", { name: "Rechnung", exact: true }).click();
  await page.getByTestId("invoice-dialog").getByLabel("Grundlage").selectOption("Freie Position");
  await page.getByTestId("invoice-dialog").getByLabel("Leistung").fill("Beratung vor Ort");
  // Produkt des Leads = Nahrungsergänzungsmittel → 7 % USt.
  await page.getByTestId("invoice-dialog").getByLabel("Menge").fill("1");
  await page.getByTestId("invoice-dialog").getByLabel("Einzelpreis (brutto, €)").fill("107,00");
  await expect(page.getByTestId("invoice-sums")).toContainText("USt. 7 %");
  await expect(page.getByTestId("invoice-sums")).toContainText("100,00");
  await page.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  await expect(page.getByTestId("message-dialog").getByLabel("Betreff")).toHaveValue(`Rechnung ${today()}${String(before + 2).padStart(2, "0")}`);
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
  await expect(page.getByTestId("page-qty")).toHaveText(String(inv.quantity));
});

test("Rechnung erstellen → sofort E-Mail mit Bankdaten → „Senden“ geht direkt raus → Kundenhistorie", async ({ page }) => {
  await login(page, "agent1@demo.local");
  const c = await db.contact.findUniqueOrThrow({ where: { id: contactId } });
  await page.goto(`/agent/leads?q=${encodeURIComponent(c.email!)}`);
  await page.locator(`tr[data-lead="${c.id}"]`).getByRole("button", { name: "Rechnung", exact: true }).click();
  await page.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  const msg = page.getByTestId("message-dialog");
  await expect(msg.getByLabel("Betreff")).toHaveValue(/^Rechnung \d{10}$/);
  const number = (await msg.getByLabel("Betreff").inputValue()).replace("Rechnung ", "");
  const body = await msg.getByLabel("Nachricht").inputValue();
  for (const s of ["IBAN: 123456789123456", "BIC/SWIFT: XXXBSCD233", "Autobot Unternehemen", `Verwendungszweck: ${number}`]) expect(body).toContain(s);
  await expect(msg.getByTestId("invoice-view")).toHaveCount(0);
  await expect(msg.getByRole("button", { name: /E-Mail-Programm/ })).toHaveCount(0);
  await msg.getByTestId("message-send").click();
  await expect(msg.getByTestId("message-result")).toContainText("Versendet");
  const mail = receivedMails().find((m) => m.data.includes(`Rechnung ${number}`));
  expect(mail?.to.join()).toContain(c.email!);
  await msg.getByRole("button", { name: "Schließen" }).first().click();

  await page.locator(`tr[data-lead="${c.id}"]`).getByTestId("lead-name").click();
  const rows = page.getByTestId("card-history").locator('tr[data-kind="INVOICE"]');
  await expect(rows.filter({ hasText: number })).toHaveCount(2); // erstellt + versendet
  await expect(rows.filter({ hasText: "versendet" }).first()).toContainText(number);
});

test("Menge und Produkt im Lead → E-Mail zeigt „2 × Produkt à Preis“ und Gesamtpreis", async ({ page }) => {
  await login(page, "agent2@demo.local");
  const lead = await db.contact.findFirstOrThrow({
    where: { owner: { email: "agent2@demo.local" }, email: { not: null }, consents: { some: { status: "GRANTED" } }, leadStatus: "NEW" },
  });
  const p = await db.product.findFirstOrThrow({ where: { sku: "NEM-002" } });
  await page.goto(`/agent/leads?q=${encodeURIComponent(lead.email!)}`);
  const row = page.locator(`tr[data-lead="${lead.id}"]`);
  await row.getByTestId("lead-product").selectOption(p.id);
  await expect.poll(async () => (await db.contact.findUniqueOrThrow({ where: { id: lead.id } })).productId).toBe(p.id);
  await row.getByTestId("lead-qty").selectOption("2");
  await expect.poll(async () => (await db.contact.findUniqueOrThrow({ where: { id: lead.id } })).productQty).toBe(2);
  await row.getByRole("button", { name: "E-Mail", exact: true }).click();
  const body = (await page.getByTestId("message-dialog").getByLabel("Nachricht").inputValue()).replace(/\u00a0/g, " ");
  expect(body).toContain("2 × Omega-3 Fischöl 120 Kapseln à 29,90 €");
  expect(body).toMatch(/Gesamtpreis: \d+,\d{2} € \(inkl\. 7 % USt\.\)/);
});

test("Status „Bestellung“ steht zuletzt, ist grün und hat eine eigene Kachel", async ({ page }) => {
  await login(page, "agent1@demo.local");
  // Operator kann „Bestellung“ nicht selbst wählen (entsteht durch die bestätigte Zahlung)
  await page.goto("/agent/leads?status=NEW");
  const opOptions = await page.locator('[data-testid="lead-table"] > tr[data-lead]').first().getByTestId("lead-status").locator("option").allTextContents();
  expect(opOptions).not.toContain("Bestellung");
  // Ablauf endet (ohne „Bestellung“) mit „Rechnung gesendet“, danach abgetrennt die negativen Status
  expect(opOptions.slice(-5)).toEqual(["Rechnung gesendet", "──────────", "Kein Interesse", "Falsche Nummer", "Nicht anrufen"]);
  expect(opOptions).not.toContain("Rückruf");
  expect(opOptions).not.toContain("Gewonnen");
  await page.goto("/agent");
  const tile = page.getByTestId("lead-buckets").getByRole("link", { name: /Bestellung/ });
  await expect(tile).toHaveClass(/green/);
  await page.goto("/agent/leads");
  const chips = page.getByTestId("status-filter").getByRole("link");
  const won = chips.filter({ hasText: "Bestellung" });
  await expect(won).toHaveClass(/green/);
  // Reihenfolge = Ablauf: … → Angebot → Rechnung → Bestellung, dann die negativen; alle Status in einer Zeile (1280 px)
  const order = await page.getByTestId("status-filter").locator("[data-status-filter]").evaluateAll((els) => els.map((e) => e.getAttribute("data-status-filter")));
  expect(order.slice(4, 8)).toEqual(["EMAIL_SENT", "OFFER_SENT", "INVOICE_SENT", "WON"]);
  expect(order.slice(-3)).toEqual(["NOT_INTERESTED", "WRONG_NUMBER", "DO_NOT_CALL"]);
  expect(order).toHaveLength(11);
  await page.setViewportSize({ width: 1280, height: 800 });
  const fit = await page.getByTestId("status-filter").evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, h: el.clientHeight }));
  expect(fit.sw).toBeLessThanOrEqual(fit.cw);
  expect(fit.h).toBeLessThan(40);
});

test("Kundenkarte: links A–C, rechts Angebot — Produkt wählen, „+“, Menge/Rabatt, Gesamtsumme; Tabelle zeigt +1; Rechnung mit allen Positionen", async ({ page }) => {
  const lead = await db.contact.findFirstOrThrow({ where: { owner: { email: "agent3@demo.local" }, offerItems: { none: {} }, email: { not: null } } });
  const [a, b] = await Promise.all([db.product.findFirstOrThrow({ where: { sku: "NEM-001" } }), db.product.findFirstOrThrow({ where: { sku: "NEM-002" } })]);
  await login(page, "agent3@demo.local");
  await page.goto(`/agent/leads?q=${lead.customerNo}`);
  const row = page.locator(`tr[data-lead="${lead.id}"]`);
  await row.getByTestId("lead-name").click();
  const card = page.getByTestId("lead-card");
  // Aufteilung
  const left = card.getByTestId("card-left");
  for (const h of ["A · Persönliche Daten", "B · Kontaktdaten", "C · Bestellhistorie"]) await expect(left).toContainText(h);
  const offer = card.getByTestId("card-right").getByTestId("offer-builder");
  await expect(offer.getByTestId("offer-empty")).toBeVisible();
  const leftBox = (await left.boundingBox())!;
  const rightBox = (await offer.boundingBox())!;
  expect(rightBox.x).toBeGreaterThan(leftBox.x + leftBox.width - 1);

  // Produkt wählen → „+“ (zweimal dasselbe = Menge 2), zweites Produkt, Rabatt
  await offer.getByTestId("offer-product").selectOption(a.id);
  await offer.getByTestId("offer-add").click();
  await expect(offer.getByTestId("offer-items").locator("tr[data-offer-item]")).toHaveCount(1);
  await offer.getByTestId("offer-add").click();
  await expect(offer.getByTestId("offer-qty").first()).toHaveValue("2");
  await offer.getByTestId("offer-product").selectOption(b.id);
  await offer.getByTestId("offer-add").click();
  await expect(offer.getByTestId("offer-items").locator("tr[data-offer-item]")).toHaveCount(2);
  await offer.getByTestId("offer-discount").nth(1).selectOption("5");
  await expect(offer.getByTestId("offer-discount-total")).toBeVisible();

  const r2 = (x: number) => Math.round(x * 100) / 100;
  const pa = Number(a.price), pb = Number(b.price);
  const total = r2(r2(pa * 2) + r2(pb - r2((pb * 5) / 100)));
  const fmt = (x: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(x);
  await expect(offer.getByTestId("offer-total")).toHaveText(fmt(total));

  // Tabelle: Position 1 in den Spalten, „+1“ für weitere
  await expect(row.getByTestId("lead-product")).toHaveValue(a.id);
  await expect(row.getByTestId("lead-qty")).toHaveValue("2");
  await expect(row.getByTestId("offer-more")).toHaveText("+1");

  // Rechnung aus der Karte: alle Positionen, gleiche Summe
  await offer.getByTestId("offer-invoice").click();
  const dlg = page.getByTestId("invoice-dialog");
  await expect(dlg.getByTestId("invoice-lines").locator("tbody tr")).toHaveCount(2);
  await expect(dlg.getByTestId("invoice-total")).toHaveText(fmt(total));
  await dlg.getByRole("button", { name: "Rechnung erstellen" }).click();
  const subj = page.getByTestId("message-dialog").getByLabel("Betreff");
  await expect(subj).toHaveValue(/^(Rechnung|Invoice|Счёт) \d{10}$/); // Vorlage in der Sprache des Kunden
  const number = (await subj.inputValue()).split(" ").pop()!;
  const inv = await db.invoice.findUniqueOrThrow({ where: { number } });
  expect(Number(inv.grossAmount)).toBe(total);
  expect((inv.lines as unknown[]).length).toBe(2);
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.getByTestId("page-line")).toHaveCount(2);

  // Position entfernen → Summe neu
  await page.goto(`/agent/leads?q=${lead.customerNo}`);
  await page.locator(`tr[data-lead="${lead.id}"]`).getByTestId("lead-name").click();
  await page.getByTestId("offer-remove").last().click();
  await expect(page.getByTestId("offer-total")).toHaveText(fmt(r2(pa * 2)));
  await expect(page.locator(`tr[data-lead="${lead.id}"]`).getByTestId("offer-more")).toHaveCount(0);
});

test("Verkaufszyklus in Leads: Angebot per E-Mail → „Angebot gesendet“ → Rechnung gesendet → Admin bestätigt Zahlung in der Lead-Zeile → „Bestellung“", async ({ browser }) => {
  const lead = await db.contact.findFirstOrThrow({
    where: { owner: { email: "agent4@demo.local" }, offerItems: { some: {} }, email: { not: null }, leadStatus: { in: ["NEW", "NO_ANSWER", "INTERESTED", "CALLBACK"] }, consents: { some: { status: "GRANTED" } } },
  });
  const agent = await browser.newPage();
  await login(agent, "agent4@demo.local");
  await agent.goto(`/agent/leads?q=${lead.customerNo}`);
  const row = agent.locator(`tr[data-lead="${lead.id}"]`);

  // Status des Verkaufszyklus stehen immer in der Filterleiste (auch mit 0)
  const chips = agent.getByTestId("status-filter");
  for (const s of ["OFFER_SENT", "INVOICE_SENT", "WON"]) await expect(chips.locator(`[data-status-filter="${s}"]`)).toBeVisible();

  // 1) Angebot per E-Mail aus der Karte → „Angebot gesendet“
  await row.getByTestId("lead-name").click();
  await agent.getByTestId("offer-email").click();
  let msg = agent.getByTestId("message-dialog");
  await msg.getByTestId("message-send").click();
  await expect(msg.getByTestId("message-result")).toContainText(/Versendet|Sent|Отправлено/i);
  await msg.getByRole("button", { name: /Schließen/ }).first().click();
  await expect(row.getByTestId("lead-status")).toHaveValue("OFFER_SENT");

  // 2) Rechnung erstellen → sofort senden → „Rechnung gesendet“ (statt „In Bearbeitung“)
  await row.getByRole("button", { name: "Rechnung", exact: true }).click();
  await agent.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  msg = agent.getByTestId("message-dialog");
  const number = (await msg.getByLabel("Betreff").inputValue()).split(" ").pop()!;
  await msg.getByTestId("message-send").click();
  await expect(msg.getByTestId("message-result")).toBeVisible();
  await msg.getByRole("button", { name: /Schließen/ }).first().click();
  await expect(row.getByTestId("lead-status")).toHaveValue("INVOICE_SENT");
  const options = await row.getByTestId("lead-status").locator("option").allTextContents();
  expect(options).toContain("Rechnung gesendet");
  expect(options).not.toContain("In Bearbeitung");
  await agent.goto("/agent/leads?status=INVOICE_SENT");
  await expect(agent.locator(`tr[data-lead="${lead.id}"]`)).toBeVisible();

  // 3) Operator sieht die offene Rechnung in der Karte, kann aber keine Zahlung bestätigen
  await expect(agent.getByTestId("confirm-payment")).toHaveCount(0);
  await agent.goto(`/agent/leads?q=${lead.customerNo}`);
  await expect(row.getByTestId("confirm-payment")).toHaveCount(0);
  await row.getByTestId("lead-name").click();
  await expect(agent.getByTestId("card-open-invoices")).toContainText(number);
  await expect(agent.getByTestId("card-open-invoices").getByTestId("confirm-payment")).toHaveCount(0);

  // 4) Administrator: Leads → „Rechnung gesendet“ → „Zahlung bestätigen“ in der Zeile
  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.goto("/admin");
  await expect(admin.getByTestId("admin-payments-link")).toHaveCount(0); // keine separate Seite mehr
  await admin.goto("/agent/leads");
  await admin.locator('[data-status-filter="INVOICE_SENT"]').click();
  const adminRow = admin.locator(`tr[data-lead="${lead.id}"]`);
  await expect(adminRow).toBeVisible();
  admin.once("dialog", (d) => {
    expect(d.message()).toContain(number);
    void d.accept();
  });
  await adminRow.getByTestId("confirm-payment").click();
  await expect(adminRow).toHaveCount(0); // verlässt den Filter „Rechnung gesendet“
  await admin.goto(`/agent/leads?q=${lead.customerNo}`);
  await expect(adminRow.getByTestId("lead-status")).toHaveValue("WON");
  await expect(adminRow.getByTestId("confirm-payment")).toHaveCount(0);
  const paid = await db.invoice.findUniqueOrThrow({ where: { number }, include: { paidBy: true } });
  expect(paid.paidBy?.email).toBe("admin@demo.local");

  // 5) Lead ist „Bestellung“, Bestellung in der Historie, „Zahlung eingegangen“
  await agent.goto(`/agent/leads?q=${lead.customerNo}`);
  await expect(row.getByTestId("lead-status")).toHaveValue("WON");
  await row.getByTestId("lead-name").click();
  await expect(agent.getByTestId("card-orders")).toContainText(`B-${number}`);
  await expect(agent.getByTestId("card-history").locator('tr[data-kind="PAYMENT"]').first()).toContainText(number);
  await admin.close();
  await agent.close();
});

test("Administrator: Team-Dashboard je Operator und Reiter „Rechnungen“ → „Als bezahlt markieren“ → Lead „Bestellung“", async ({ browser }) => {
  // Operator erstellt eine Rechnung aus dem Angebot (offen)
  const lead = await db.contact.findFirstOrThrow({
    where: { owner: { email: "agent5@demo.local" }, offerItems: { some: {} }, leadStatus: { notIn: ["WON", "DO_NOT_CALL"] }, deletedAt: null },
  });
  const agent = await browser.newPage();
  await login(agent, "agent5@demo.local");
  await expect(agent.getByRole("link", { name: "Rechnungen", exact: true })).toHaveCount(0); // Operator sieht den Reiter nicht
  expect((await agent.goto("/agent/invoices"))?.url()).toMatch(/forbidden=1/);
  await agent.goto(`/agent/leads?q=${lead.customerNo}`);
  await agent.locator(`tr[data-lead="${lead.id}"]`).getByRole("button", { name: "Rechnung", exact: true }).click();
  await agent.getByTestId("invoice-dialog").getByRole("button", { name: "Rechnung erstellen" }).click();
  const subj = agent.getByTestId("message-dialog").getByLabel("Betreff");
  await expect(subj).toHaveValue(/\d{10}$/);
  const number = (await subj.inputValue()).split(" ").pop()!;
  await agent.getByTestId("message-dialog").getByTestId("message-send").click();
  await expect(agent.getByTestId("message-dialog").getByTestId("message-result")).toBeVisible();

  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await expect(admin).toHaveURL(/\/agent$/);
  // Team-Dashboard: Zeile je Operator, Summe
  const laura = admin.getByTestId("team-table").locator('tr[data-user="Laura Schmidt"]');
  await expect(laura).toBeVisible();
  expect(Number(await laura.locator('[data-col="invoicesCreated"]').textContent())).toBeGreaterThanOrEqual(1);
  await expect(admin.getByTestId("team-total")).toBeVisible();

  // Reiter „Rechnungen“: offene Rechnung → als bezahlt markieren
  await admin.getByRole("link", { name: "Rechnungen", exact: true }).click();
  const inv = admin.locator(`tr[data-invoice="${number}"]`);
  await expect(inv).toHaveAttribute("data-paid", "0");
  await expect(inv.getByTestId("sent-info")).toBeVisible();
  admin.once("dialog", (d) => void d.accept());
  await inv.getByRole("button", { name: /Als bezahlt markieren/ }).click();
  await expect(inv).toHaveCount(0); // verlässt den Filter „Offen“
  await admin.getByTestId("inv-filter-paid").click();
  await expect(admin.locator(`tr[data-invoice="${number}"]`).getByTestId("paid-info")).toContainText("Admin");

  // beim Operator: Lead ist „Bestellung“
  await agent.goto(`/agent/leads?q=${lead.customerNo}`);
  await expect(agent.locator(`tr[data-lead="${lead.id}"]`).getByTestId("lead-status")).toHaveValue("WON");
  await admin.close();
  await agent.close();
});

test("Administrator setzt „Bestellung“ von Hand → beim Operator gesperrt mit 🔒, Stand „Bezahlt“; Versandstand immer sichtbar (Filter + Kacheln)", async ({ browser }) => {
  const lead = await db.contact.findFirstOrThrow({ where: { owner: { email: "agent4@demo.local" }, leadStatus: "NEW", deletedAt: null } });
  const admin = await browser.newPage();
  await login(admin, "admin@demo.local");
  await admin.goto(`/agent/leads?q=${lead.customerNo}`);
  const aRow = admin.locator(`tr[data-lead="${lead.id}"]`);
  const adminOptions = await aRow.getByTestId("lead-status").locator("option").allTextContents();
  // „Bestellung“ schließt den Ablauf ab; danach nur die abgetrennten negativen Status
  expect(adminOptions.slice(-5)).toEqual(["Bestellung", "──────────", "Kein Interesse", "Falsche Nummer", "Nicht anrufen"]);
  await aRow.getByTestId("lead-status").selectOption("WON");
  await expect.poll(async () => (await db.contact.findUniqueOrThrow({ where: { id: lead.id } })).orderStage).toBe("PAID");

  const agent = await browser.newPage();
  await login(agent, "agent4@demo.local");
  // Versandstand auf der Startseite und in der Filterleiste immer sichtbar
  for (const k of ["SHIPPED", "DELIVERED"]) await expect(agent.getByTestId(`bucket-${k}`)).toBeVisible();
  await agent.goto("/agent/leads");
  for (const k of ["PAID", "SHIPPED", "DELIVERED"]) await expect(agent.getByTestId("stage-filter").locator(`[data-stage-filter="${k}"]`)).toBeVisible();
  await agent.goto(`/agent/leads?q=${lead.customerNo}`);
  const row = agent.locator(`tr[data-lead="${lead.id}"]`);
  await expect(row.getByTestId("lead-status")).toBeDisabled();
  await expect(row.getByTestId("locked-hint")).toContainText("Abgeschlossen");
  await expect(row.getByTestId("order-stage")).toHaveAttribute("data-stage", "PAID");
  await expect(row.getByTestId("lead-product")).toBeDisabled();
  await expect(row.getByTestId("lead-actions")).toHaveCount(0);
  await admin.close();
  await agent.close();
});
