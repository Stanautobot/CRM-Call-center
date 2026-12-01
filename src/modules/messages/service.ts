import type { Locale, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { senderFor } from "./sender";
import { audit } from "@/lib/audit";
import { CARRIER_TRACKING_URL, MESSAGE_TEMPLATES, TRACKING_KINDS, type MessageKind } from "@/config/messages";
import { getMessaging } from "@/messaging";
import type { MessageChannel } from "@/messaging/provider";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { contactName } from "@/modules/contacts/search";
import { changeLeadStatusTx } from "@/modules/leads/status";
import { computeOffer, offerText, offerTextMulti } from "@/modules/leads/offer";
import { listOfferItems, toOfferInputs } from "@/modules/leads/offer-items";
import { invoiceLines } from "@/modules/invoices/lines";

export type MessageError = "NOT_FOUND" | "NO_TARGET" | "DO_NOT_CALL" | "NO_CONSENT" | "NOT_CONFIGURED" | "SEND_FAILED" | "INVALID";

export const channelOf = (k: MessageKind): MessageChannel =>
  k === "MAHNUNG" || k === "RECHNUNG" || k === "TRACKING" ? "EMAIL" : k === "TRACKING_SMS" ? "SMS" : k === "TRACKING_WHATSAPP" ? "WHATSAPP" : k;
const isTracking = (k: MessageKind) => (TRACKING_KINDS as readonly string[]).includes(k);
const activityType = (k: MessageKind) => (k === "RECHNUNG" ? ("INVOICE" as const) : isTracking(k) ? ("TRACKING" as const) : (k as "EMAIL" | "MAHNUNG" | "SMS" | "WHATSAPP"));
/** Vertragsabwicklung (Rechnung, Mahnung) braucht keine Werbe-Einwilligung. */
const transactional = (k: MessageKind) => k === "MAHNUNG" || k === "RECHNUNG" || isTracking(k); // Vertragsabwicklung, keine Werbung
const EARLY = ["NEW", "NO_ANSWER", "CALLBACK"] as const;
/** Status, aus denen eine E-Mail/Rechnung den Lead nicht zurückstuft. */
const KEEP_ON_EMAIL = ["INVOICE_SENT", "WON", "DO_NOT_CALL", "NOT_INTERESTED", "WRONG_NUMBER"] as const;

async function loadContact(contactId: string) {
  return prisma.contact.findFirst({
    where: { id: contactId, deletedAt: null },
    include: { phones: { orderBy: { isPrimary: "desc" } }, consents: true, product: true, orders: { orderBy: { orderedAt: "desc" } } },
  });
}
type C = NonNullable<Awaited<ReturnType<typeof loadContact>>>;

function targetFor(c: C, kind: MessageKind) {
  if (channelOf(kind) === "EMAIL") return c.email ?? null;
  if (channelOf(kind) === "WHATSAPP") return c.whatsapp ?? c.phones[0]?.e164 ?? null;
  return c.phones[0]?.e164 ?? null;
}

/** Prüfungen vor jedem Versand/jeder Übergabe. Mahnung = Vertragsabwicklung, braucht keine Werbe-Einwilligung. */
async function check(c: C, kind: MessageKind, confirmedWithoutConsent?: boolean): Promise<MessageError | null> {
  if (!targetFor(c, kind)) return "NO_TARGET";
  if (channelOf(kind) !== "EMAIL") {
    const nums = [...c.phones.map((p) => p.e164), ...(c.whatsapp ? [c.whatsapp] : [])];
    if (await prisma.doNotCall.count({ where: { e164: { in: nums } } })) return "DO_NOT_CALL";
  }
  if (!transactional(kind) && !marketingCallAllowed(c) && !confirmedWithoutConsent) return "NO_CONSENT";
  return null;
}

/** Entwurf für den Dialog: Empfänger, Vorlage in der Sprache des Kunden, ob der Dienst angebunden ist. */
export async function draftMessage(contactId: string, kind: MessageKind, agentName: string, orderId?: string | null, invoiceId?: string | null) {
  const c = await loadContact(contactId);
  if (!c) return null;
  const order =
    kind === "MAHNUNG"
      ? (c.orders.find((o) => o.id === orderId) ?? c.orders.find((o) => o.status === "OVERDUE") ?? c.orders[0])
      : isTracking(kind)
        ? (c.orders.find((o) => o.id === orderId) ?? c.orders.find((o) => o.trackingNumber)) // neueste Bestellung mit Sendungsnummer
        : null;
  if (isTracking(kind) && !order?.trackingNumber) return null;
  const locale: Locale = c.locale;
  const tpl = MESSAGE_TEMPLATES[locale][kind];
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Berlin" });
  const vars: Record<string, string> = {
    name: contactName(c),
    agent: agentName,
    product: c.product?.name ?? "",
    orderNumber: order?.number ?? "",
    orderDate: order ? date.format(order.orderedAt) : "",
    amount: order ? money.format(Number(order.amount)) : "",
    orderLine: order
      ? order.unitPrice
        ? `${order.quantity} × ${order.productName} ${locale === "de" ? "à" : locale === "ru" ? "по" : "at"} ${money.format(Number(order.unitPrice))}`
        : `${order.quantity > 1 ? `${order.quantity} × ` : ""}${order.productName}`
      : "",
    offer: "",
    offerShort: "",
    trackingNumber: order?.trackingNumber ?? "",
    carrier: order?.carrier ?? "",
    trackingUrl: order?.trackingNumber && order.carrier && CARRIER_TRACKING_URL[order.carrier] ? CARRIER_TRACKING_URL[order.carrier].replace("{n}", encodeURIComponent(order.trackingNumber)) : "",
  };
  // Angebot des Leads (alle Positionen mit Menge, Preis, Rabatt und Gesamtsumme — gleiche Berechnung wie Rechnung)
  const items = await listOfferItems(c.id);
  if (items.length) {
    const o = offerTextMulti(toOfferInputs(items), locale);
    vars.offer = o.block;
    vars.offerShort = o.short;
    vars.product = items.map((i) => i.productName).join(", ");
  }
  if (kind === "RECHNUNG") {
    const inv = invoiceId ? await prisma.invoice.findFirst({ where: { id: invoiceId, contactId: c.id } }) : null;
    if (!inv) return null;
    const seller = inv.seller as { name: string; iban: string; bic: string; bank: string };
    Object.assign(vars, {
      customerNo: String(c.customerNo),
      invoiceLine:
        invoiceLines(inv).length > 1
          ? offerTextMulti(
              invoiceLines(inv).map((l) => ({ productName: l.description, unitPrice: l.unitPrice, quantity: l.quantity, discountPct: l.discountPct })),
              locale,
            ).positions
          : offerText(
              computeOffer({
                productName: inv.description,
                unitPrice: inv.unitPrice ? Number(inv.unitPrice) : Number(inv.grossAmount),
                quantity: inv.quantity,
                discountPct: inv.unitPrice ? inv.discountPct : null,
              }),
              locale,
            ).positions,
      invoiceNumber: inv.number,
      invoiceDate: date.format(inv.issuedAt),
      description: inv.description,
      net: money.format(Number(inv.netAmount)),
      vatRate: String(Number(inv.vatRate)),
      vat: money.format(Number(inv.vatAmount)),
      gross: money.format(Number(inv.grossAmount)),
      company: seller.name,
      iban: seller.iban,
      bic: seller.bic,
      bank: seller.bank ?? "",
    });
  }
  // Platzhalter füllen; leere Bausteine (z. B. kein Produkt) hinterlassen keine Lücken
  const fill = (s?: string) =>
    s
      ?.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/ {2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/:\n\n(?=\n|Bei|Если|Feel|$)/, ".\n\n")
      .trim();
  const provider = getMessaging(channelOf(kind));
  return {
    to: targetFor(c, kind),
    subject: fill(tpl.subject) ?? null,
    body: fill(tpl.body)!,
    configured: provider.isConfigured(),
    simulated: !!provider.simulated,
    orders: c.orders.map((o) => ({ id: o.id, number: o.number, status: o.status })),
    orderId: order?.id ?? null,
    needsConsentConfirm: !transactional(kind) && !marketingCallAllowed(c),
    invoiceId: kind === "RECHNUNG" ? (invoiceId ?? null) : null,
  };
}

type SendInput = {
  contactId: string;
  kind: MessageKind;
  subject?: string | null;
  body: string;
  orderId?: string | null;
  invoiceId?: string | null;
  confirmedWithoutConsent?: boolean;
  now?: Date;
};

async function record(
  tx: Prisma.TransactionClient,
  userId: string,
  c: C,
  input: SendInput,
  delivery: "PREPARED" | "SENT" | "SIMULATED" | "FAILED",
  provider: string,
  extra: Prisma.InputJsonValue = {},
) {
  const now = input.now ?? new Date();
  const order = input.orderId
    ? c.orders.find((o) => o.id === input.orderId)
    : isTracking(input.kind)
      ? c.orders.find((o) => o.trackingNumber) // neueste Bestellung mit Sendungsnummer
      : null;
  const inv = input.invoiceId ? await tx.invoice.findFirst({ where: { id: input.invoiceId, contactId: c.id }, select: { number: true, id: true } }) : null;
  const a = await tx.activity.create({
    data: {
      contactId: c.id,
      userId,
      type: activityType(input.kind),
      delivery,
      provider,
      subject: input.subject ?? null,
      body: input.body,
      data: {
        to: targetFor(c, input.kind),
        ...(order ? { orderNumber: order.number, ...(isTracking(input.kind) ? { trackingNumber: order.trackingNumber, carrier: order.carrier, channel: channelOf(input.kind) } : {}) } : {}),
        ...(inv ? { invoiceNumber: inv.number, invoiceId: inv.id, action: "sent" } : {}),
        // Nachweis: Werbe-Nachricht ohne gespeicherte Einwilligung (vom Operator auf Kundenwunsch gesendet)
        ...(!transactional(input.kind) && !marketingCallAllowed(c) ? { withoutConsent: true } : {}),
        ...(extra as object),
      },
      createdAt: now,
    },
  });
  await tx.contact.update({ where: { id: c.id }, data: { lastActionAt: now, ...(delivery === "SENT" || delivery === "SIMULATED" ? { lastContactAt: now } : {}) } });
  return a;
}

/**
 * Nach tatsächlichem Versand (Dienst oder vom Agenten bestätigt) — Verkaufszyklus:
 * E-Mail mit Angebot → „Angebot gesendet“; E-Mail ohne Angebot an frühen Lead → „E-Mail gesendet“;
 * Rechnung → „Rechnung gesendet“ (bis die Zahlung bestätigt ist → „Bestellung“).
 */
async function afterDelivered(tx: Prisma.TransactionClient, userId: string, c: C, kind: MessageKind, now: Date, invoiceId?: string | null) {
  await tx.contact.update({ where: { id: c.id }, data: { lastContactAt: now, lastActionAt: now } });
  const keep = (KEEP_ON_EMAIL as readonly string[]).includes(c.leadStatus);
  if (kind === "EMAIL" && !keep) {
    const hasOffer = (await tx.offerItem.count({ where: { contactId: c.id } })) > 0;
    if (hasOffer) await changeLeadStatusTx(tx, userId, c, "OFFER_SENT", now, "email");
    else if ((EARLY as readonly string[]).includes(c.leadStatus)) await changeLeadStatusTx(tx, userId, c, "EMAIL_SENT", now, "email");
  }
  if (kind === "RECHNUNG" && c.leadStatus !== "WON" && c.leadStatus !== "DO_NOT_CALL") {
    const inv = invoiceId ? await tx.invoice.findUnique({ where: { id: invoiceId }, select: { paidAt: true } }) : null;
    if (!inv?.paidAt) await changeLeadStatusTx(tx, userId, c, "INVOICE_SENT", now, "email");
  }
}

/** Versand über angebundenen Dienst. Ist keiner angebunden: Fehler NOT_CONFIGURED — es wird nichts vorgetäuscht. */
export async function sendMessage(userId: string, input: SendInput): Promise<{ ok: true; activityId: string } | { ok: false; error: MessageError; detail?: string }> {
  if (!input.body.trim()) return { ok: false, error: "INVALID" };
  const c = await loadContact(input.contactId);
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const err = await check(c, input.kind, input.confirmedWithoutConsent);
  if (err) return { ok: false, error: err };
  const provider = getMessaging(channelOf(input.kind));
  if (!provider.isConfigured()) return { ok: false, error: "NOT_CONFIGURED" };
  // E-Mail aus dem Postfach des Operators (Absender, Antwortadresse, Kopie an ihn); ohne eigenes Postfach: Firmenabsender
  const sender = channelOf(input.kind) === "EMAIL" ? await senderFor(userId) : null;
  const res = await provider.send({ to: targetFor(c, input.kind)!, subject: input.subject ?? undefined, body: input.body, from: sender?.from, replyTo: sender?.replyTo, bcc: sender?.bcc });
  const now = input.now ?? new Date();
  const a = await prisma.$transaction(async (tx) => {
    const delivered = provider.simulated ? "SIMULATED" : "SENT";
    const fromInfo = sender ? { from: sender.address } : {};
    const act = await record(tx, userId, c, { ...input, now }, res.ok ? delivered : "FAILED", provider.id, res.ok ? { externalId: res.externalId ?? null, ...fromInfo } : { error: res.error, ...fromInfo });
    if (res.ok) await afterDelivered(tx, userId, c, input.kind, now, input.invoiceId);
    return act;
  });
  await audit({ userId, action: `message_${input.kind.toLowerCase()}`, entityType: "Contact", entityId: c.id, meta: { delivery: res.ok ? (provider.simulated ? "SIMULATED" : "SENT") : "FAILED" } });
  return res.ok ? { ok: true, activityId: a.id } : { ok: false, error: "SEND_FAILED", detail: res.error };
}

/** Übergabe an das Programm des Agenten (mailto:/sms:/wa.me). Wird als „vorbereitet“ protokolliert, bis der Agent bestätigt. */
export async function prepareHandoff(userId: string, input: SendInput): Promise<{ ok: true; activityId: string; link: string } | { ok: false; error: MessageError }> {
  if (!input.body.trim()) return { ok: false, error: "INVALID" };
  const c = await loadContact(input.contactId);
  if (!c) return { ok: false, error: "NOT_FOUND" };
  const err = await check(c, input.kind, input.confirmedWithoutConsent);
  if (err) return { ok: false, error: err };
  const to = targetFor(c, input.kind)!;
  const enc = encodeURIComponent;
  const link =
    channelOf(input.kind) === "SMS"
      ? `sms:${to}?body=${enc(input.body)}`
      : channelOf(input.kind) === "WHATSAPP"
        ? `https://wa.me/${to.replace(/\D/g, "")}?text=${enc(input.body)}`
        : `mailto:${enc(to)}?subject=${enc(input.subject ?? "")}&body=${enc(input.body)}`;
  const provider = channelOf(input.kind) === "SMS" ? "manual-sms" : channelOf(input.kind) === "WHATSAPP" ? "manual-whatsapp" : "manual-mailto";
  const a = await prisma.$transaction((tx) => record(tx, userId, c, input, "PREPARED", provider));
  await audit({ userId, action: `message_${input.kind.toLowerCase()}`, entityType: "Contact", entityId: c.id, meta: { delivery: "PREPARED" } });
  return { ok: true, activityId: a.id, link };
}

/** Agent bestätigt: im eigenen Programm tatsächlich versendet. */
export async function confirmHandoff(userId: string, activityId: string, now: Date = new Date()) {
  const a = await prisma.activity.findUnique({ where: { id: activityId } });
  if (!a || a.delivery !== "PREPARED" || a.userId !== userId) return { ok: false as const, error: "NOT_FOUND" as const };
  const c = await loadContact(a.contactId);
  if (!c) return { ok: false as const, error: "NOT_FOUND" as const };
  await prisma.$transaction(async (tx) => {
    await tx.activity.update({ where: { id: a.id }, data: { delivery: "CONFIRMED_BY_AGENT" } });
    await afterDelivered(tx, userId, c, (a.type === "INVOICE" ? "RECHNUNG" : a.type === "TRACKING" ? "TRACKING" : a.type) as MessageKind, now, (a.data as { invoiceId?: string } | null)?.invoiceId);
  });
  return { ok: true as const };
}
