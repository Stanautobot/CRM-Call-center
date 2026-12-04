import { afterEach, beforeEach, describe, expect, it } from "vitest";
import nodemailer, { type Transporter } from "nodemailer";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { setMessagingForTests } from "@/messaging";
import { smtpProvider } from "@/messaging/smtp";
import { confirmHandoff, draftMessage, prepareHandoff, sendMessage } from "./service";
import { addOfferItem } from "@/modules/leads/offer-items";
import { setMailFrom } from "./sender";

describe("Nachrichten: echter Versand, Übergabe, kein vorgetäuschter Erfolg (DB)", () => {
  let agentId: string;
  let contactId: string;
  beforeEach(async () => {
    await resetDb();
    agentId = (await makeAgent()).id;
    contactId = (await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller", consent: true })).id;
    await prisma.contact.update({ where: { id: contactId }, data: { email: "anna@example.de", locale: "de" } });
  });
  afterEach(() => setMessagingForTests({}));

  it("ohne angebundenen Dienst: Senden schlägt ehrlich fehl, nichts wird protokolliert", async () => {
    for (const kind of ["SMS", "WHATSAPP"] as const) {
      expect(await sendMessage(agentId, { contactId, kind, body: "Hallo" })).toEqual({ ok: false, error: "NOT_CONFIGURED" });
    }
    expect(await prisma.activity.count()).toBe(0);
    expect((await draftMessage(contactId, "SMS", "Agent"))?.configured).toBe(false);
  });

  it("E-Mail über SMTP: wirklich versendet → SENT, Lead „E-Mail gesendet“, Statuswechsel in Historie", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    setMessagingForTests({ EMAIL: smtpProvider({ SMTP_FROM: "crm@firma.de" } as unknown as NodeJS.ProcessEnv, transport) });
    const d = await draftMessage(contactId, "EMAIL", "Jonas");
    expect(d).toMatchObject({ to: "anna@example.de", configured: true });
    expect(d?.body).toContain("Guten Tag Anna Müller");
    const r = await sendMessage(agentId, { contactId, kind: "EMAIL", subject: d!.subject, body: d!.body });
    expect(r.ok).toBe(true);
    const acts = await prisma.activity.findMany({ where: { contactId }, orderBy: { createdAt: "asc" } });
    expect(acts.map((a) => [a.type, a.delivery])).toEqual([["EMAIL", "SENT"], ["STATUS_CHANGE", null]]);
    expect(await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).toMatchObject({ leadStatus: "EMAIL_SENT" });
  });

  it("Eigenes Postfach des Operators: Absender, Antwortadresse und Kopie an ihn; fremde Domain wird nicht verwendet", async () => {
    const sent: Record<string, unknown>[] = [];
    const transport = { sendMail: async (m: Record<string, unknown>) => (sent.push(m), { messageId: "x" }) } as unknown as Transporter;
    setMessagingForTests({ EMAIL: smtpProvider({ SMTP_FROM: "Firma <crm@firma.de>" } as unknown as NodeJS.ProcessEnv, transport) });
    await prisma.user.update({ where: { id: agentId }, data: { mailFrom: "jonas@firma.de" } });
    expect((await sendMessage(agentId, { contactId, kind: "EMAIL", subject: "s", body: "b" })).ok).toBe(true);
    expect(sent[0]).toMatchObject({ from: expect.stringContaining("<jonas@firma.de>"), replyTo: "jonas@firma.de", to: "anna@example.de" });
    expect(sent[0].bcc).toBeUndefined(); // Standard: keine Kopie (Text steht in der Kundenhistorie)
    process.env.MAIL_COPY_TO_SENDER = "1";
    try {
      await sendMessage(agentId, { contactId, kind: "EMAIL", subject: "s", body: "b" });
      expect(sent[1].bcc).toBe("jonas@firma.de");
    } finally {
      delete process.env.MAIL_COPY_TO_SENDER;
    }
    sent.length = 1;
    expect((await prisma.activity.findFirstOrThrow({ where: { type: "EMAIL" } })).data).toMatchObject({ from: "jonas@firma.de" });

    await prisma.user.update({ where: { id: agentId }, data: { mailFrom: "jonas@gmail.com" } }); // fremde Domain (z. B. von Hand in der DB)
    await sendMessage(agentId, { contactId, kind: "EMAIL", subject: "s", body: "b" });
    expect(sent[1].from).toBe("Firma <crm@firma.de>");
  });

  it("Administrator setzt Postfach nur mit eigener Domain", async () => {
    process.env.MAIL_FROM_DOMAINS = "firma.de";
    try {
      expect(await setMailFrom(agentId, agentId, "jonas@gmail.com")).toEqual({ ok: false, error: "DOMAIN" });
      expect(await setMailFrom(agentId, agentId, "kein-mail")).toEqual({ ok: false, error: "INVALID" });
      expect(await setMailFrom(agentId, agentId, " Jonas@Firma.de ")).toEqual({ ok: true });
      expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).mailFrom).toBe("jonas@firma.de");
      expect(await setMailFrom(agentId, agentId, "")).toEqual({ ok: true });
      expect((await prisma.user.findUniqueOrThrow({ where: { id: agentId } })).mailFrom).toBeNull();
    } finally {
      delete process.env.MAIL_FROM_DOMAINS;
    }
  });

  it("SMTP-Fehler → FAILED in der Historie, Status bleibt", async () => {
    const broken = { sendMail: async () => { throw new Error("535 auth failed"); } } as unknown as Transporter;
    setMessagingForTests({ EMAIL: smtpProvider({ SMTP_FROM: "x@y.de" } as unknown as NodeJS.ProcessEnv, broken) });
    expect(await sendMessage(agentId, { contactId, kind: "EMAIL", subject: "s", body: "b" })).toMatchObject({ ok: false, error: "SEND_FAILED", detail: "535 auth failed" });
    expect((await prisma.activity.findFirstOrThrow()).delivery).toBe("FAILED");
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).leadStatus).toBe("NEW");
  });

  it("Übergabe an eigenes Programm: erst „vorbereitet“, erst nach Bestätigung „versendet“", async () => {
    const r = await prepareHandoff(agentId, { contactId, kind: "WHATSAPP", body: "Hallo Anna" });
    if (!r.ok) throw new Error(r.error);
    expect(r.link).toBe("https://wa.me/493514000137?text=Hallo%20Anna");
    expect((await prisma.activity.findUniqueOrThrow({ where: { id: r.activityId } })).delivery).toBe("PREPARED");
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).lastContactAt).toBeNull();
    expect(await confirmHandoff("anderer-agent", r.activityId)).toMatchObject({ ok: false });
    expect(await confirmHandoff(agentId, r.activityId)).toEqual({ ok: true });
    expect((await prisma.activity.findUniqueOrThrow({ where: { id: r.activityId } })).delivery).toBe("CONFIRMED_BY_AGENT");
    expect((await prisma.contact.findUniqueOrThrow({ where: { id: contactId } })).lastContactAt).not.toBeNull();
  });

  it("Sperrliste blockt SMS/WhatsApp; ohne Einwilligung Rückfrage; Mahnung braucht keine Werbe-Einwilligung", async () => {
    const noConsent = await makeContact("+493514000138", { firstName: "Bo", lastName: "Ohne" });
    await prisma.contact.update({ where: { id: noConsent.id }, data: { email: "bo@example.de" } });
    await prisma.order.create({ data: { number: "B-7", orderedAt: new Date("2026-10-01"), contactId: noConsent.id, productName: "Gas", amount: 120, status: "OVERDUE" } });
    expect(await prepareHandoff(agentId, { contactId: noConsent.id, kind: "EMAIL", subject: "x", body: "y" })).toEqual({ ok: false, error: "NO_CONSENT" });
    const m = await draftMessage(noConsent.id, "MAHNUNG", "Jonas");
    expect(m?.subject).toBe("Zahlungserinnerung zu Bestellung B-7");
    expect(m?.body).toContain("120,00");
    const r = await prepareHandoff(agentId, { contactId: noConsent.id, kind: "MAHNUNG", subject: m!.subject, body: m!.body, orderId: m!.orderId });
    expect(r.ok).toBe(true);
    expect((await prisma.activity.findFirstOrThrow({ where: { type: "MAHNUNG" } })).data).toMatchObject({ orderNumber: "B-7" });
    expect((await prisma.activity.findFirstOrThrow({ where: { type: "MAHNUNG" } })).data).not.toHaveProperty("withoutConsent");
    // Operator sendet E-Mail auf Kundenwunsch (Dialog ohne Häkchen): erlaubt, in der Historie vermerkt
    const e = await prepareHandoff(agentId, { contactId: noConsent.id, kind: "EMAIL", subject: "Angebot", body: "y", confirmedWithoutConsent: true });
    expect(e.ok).toBe(true);
    expect((await prisma.activity.findFirstOrThrow({ where: { type: "EMAIL", contactId: noConsent.id } })).data).toMatchObject({ withoutConsent: true });

    await prisma.doNotCall.create({ data: { e164: "+493514000138" } });
    expect(await prepareHandoff(agentId, { contactId: noConsent.id, kind: "SMS", body: "x", confirmedWithoutConsent: true })).toEqual({ ok: false, error: "DO_NOT_CALL" });
  });

  it("Gewähltes Produkt mit Menge und Preis steht in E-Mail, WhatsApp und SMS; ohne Produkt keine Lücke", async () => {
    const empty = await draftMessage(contactId, "EMAIL", "Jonas");
    expect(empty?.body).not.toMatch(/\n{3,}|\{|×/);
    const p = await prisma.product.create({ data: { name: "Omega-3 Fischöl 120 Kapseln", price: 29.9, vatRate: 7 } });
    await addOfferItem(agentId, contactId, p.id, { quantity: 2, discountPct: 3 });
    const nb = (s?: string) => (s ?? "").replace(/\u00a0/g, " ");
    const email = nb((await draftMessage(contactId, "EMAIL", "Jonas"))?.body);
    expect(email).toContain("2 × Omega-3 Fischöl 120 Kapseln à 29,90 €\nabzgl. 3 % Rabatt: −1,79 €\nGesamtpreis: 58,01 € (inkl. 7 % USt.)");
    expect(nb((await draftMessage(contactId, "WHATSAPP", "Jonas"))?.body)).toContain("2 × Omega-3 Fischöl 120 Kapseln à 29,90 €");
    expect(nb((await draftMessage(contactId, "SMS", "Jonas"))?.body)).toContain("Ihr Angebot: 2 × Omega-3 Fischöl 120 Kapseln für 58,01 €.");

    // zweite Position (19 %) → alle Positionen und Gesamtsumme mit USt. je Satz
    const q = await prisma.product.create({ data: { name: "Shaker 500 ml", price: 9.9, vatRate: 19 } });
    await addOfferItem(agentId, contactId, q.id);
    const multi = nb((await draftMessage(contactId, "EMAIL", "Jonas"))?.body);
    expect(multi).toContain("2 × Omega-3 Fischöl 120 Kapseln à 29,90 € (abzgl. 3 % Rabatt) = 58,01 €\n1 × Shaker 500 ml à 9,90 € = 9,90 €\nGesamtpreis: 67,91 € (inkl. 7 % USt., inkl. 19 % USt.)");
    expect(nb((await draftMessage(contactId, "SMS", "Jonas"))?.body)).toContain("Ihr Angebot: 2 × Omega-3 Fischöl 120 Kapseln, 1 × Shaker 500 ml – gesamt 67,91 €.");
  });

  it("Mahnung nennt die Bestellposition mit Menge und Einzelpreis", async () => {
    await prisma.order.create({ data: { number: "B-5", orderedAt: new Date("2026-10-01"), contactId, productName: "Kollagen-Pulver 300 g", quantity: 3, unitPrice: 39.9, amount: 119.7, status: "OVERDUE" } });
    const m = await draftMessage(contactId, "MAHNUNG", "Jonas");
    expect(m?.body.replace(/\u00a0/g, " ")).toContain("(3 × Kollagen-Pulver 300 g à 39,90 €) über 119,70 €");
  });
});
