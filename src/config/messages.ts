import type { Locale } from "@prisma/client";

/**
 * Vorlagen für Nachrichten an Leads/Kunden. Platzhalter: {name} {agent} {product} {orderNumber} {orderDate} {amount}.
 * Angebot: {offer} (Block mit Menge × Preis, Rabatt, Gesamt) {offerShort} (eine Zeile) {orderLine} (Bestellposition).
 * Rechnung zusätzlich: {invoiceLine} (Position mit Menge × Einzelpreis, Rabatt, Gesamt) {customerNo} {invoiceNumber} {invoiceDate} {description} {net} {vatRate} {vat} {gross} {company} {iban} {bic} {bank}.
 * Entwürfe — vor Livegang mit eigenem Wording, Bankverbindung und Impressum ersetzen.
 */
export type MessageKind = "RECHNUNG" | "EMAIL" | "MAHNUNG" | "SMS" | "WHATSAPP" | "TRACKING" | "TRACKING_SMS" | "TRACKING_WHATSAPP";
/** Sendungsnummer an den Kunden: je Kanal eine Vorlage */
export const TRACKING_KINDS = ["TRACKING", "TRACKING_SMS", "TRACKING_WHATSAPP"] as const;

/** Sendungsverfolgung je Versanddienst ({n} = Sendungsnummer). Unbekannter Dienst → kein Link. */
export const CARRIER_TRACKING_URL: Record<string, string> = {
  DHL: "https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode={n}",
  DPD: "https://tracking.dpd.de/status/de_DE/parcel/{n}",
  Hermes: "https://www.myhermes.de/empfangen/sendungsverfolgung/sendungsinformation#{n}",
  GLS: "https://www.gls-pakete.de/sendungsverfolgung?match={n}",
  UPS: "https://www.ups.com/track?tracknum={n}",
};
export const CARRIERS = Object.keys(CARRIER_TRACKING_URL);
type Tpl = { subject?: string; body: string };

export const MESSAGE_TEMPLATES: Record<Locale, Record<MessageKind, Tpl>> = {
  de: {
    RECHNUNG: {
      subject: "Rechnung {invoiceNumber}",
      body: "Guten Tag {name},\n\nanbei erhalten Sie unsere Rechnung.\n\nKundennummer: {customerNo}\nRechnungsnummer: {invoiceNumber}\nRechnungsdatum: {invoiceDate}\n{invoiceLine}\nNetto: {net}\nUSt. {vatRate} %: {vat}\nGesamtbetrag: {gross}\n\nBitte überweisen Sie den Betrag innerhalb von 14 Tagen auf folgendes Konto:\nKontoinhaber: {company}\nIBAN: {iban}\nBIC/SWIFT: {bic}\n{bank}\nVerwendungszweck: {invoiceNumber}\n\nMit freundlichen Grüßen\n{agent}\n{company}",
    },
    EMAIL: { subject: "Ihr Angebot: {product}", body: "Guten Tag {name},\n\nvielen Dank für das nette Gespräch. Wie besprochen sende ich Ihnen unser Angebot:\n\n{offer}\n\nBei Fragen bin ich gern für Sie da.\n\nMit freundlichen Grüßen\n{agent}" },
    MAHNUNG: { subject: "Zahlungserinnerung zu Bestellung {orderNumber}", body: "Guten Tag {name},\n\nfür Ihre Bestellung {orderNumber} vom {orderDate} ({orderLine}) über {amount} konnten wir noch keinen Zahlungseingang feststellen. Bitte überweisen Sie den Betrag innerhalb von 7 Tagen.\n\nSollte sich Ihre Zahlung mit diesem Schreiben überschnitten haben, betrachten Sie es bitte als gegenstandslos.\n\nMit freundlichen Grüßen\n{agent}" },
    SMS: { body: "Guten Tag {name}, hier ist {agent}. {offerShort} Bitte rufen Sie mich kurz zurück. Danke!" },
    WHATSAPP: { body: "Guten Tag {name}, hier ist {agent}. Wie besprochen Ihr Angebot:\n\n{offer}" },
    TRACKING: { subject: "Ihre Bestellung {orderNumber} ist unterwegs", body: "Guten Tag {name},\n\nIhre Bestellung {orderNumber} wurde versendet.\n\nVersanddienst: {carrier}\nSendungsnummer: {trackingNumber}\n{trackingUrl}\n\nMit freundlichen Grüßen\n{agent}" },
    TRACKING_SMS: { body: "Guten Tag {name}, Ihre Bestellung {orderNumber} ist unterwegs. {carrier} Sendungsnr.: {trackingNumber} {trackingUrl}" },
    TRACKING_WHATSAPP: { body: "Guten Tag {name}, Ihre Bestellung {orderNumber} wurde versendet.\n{carrier} Sendungsnummer: {trackingNumber}\n{trackingUrl}" },
  },
  ru: {
    RECHNUNG: {
      subject: "Счёт {invoiceNumber}",
      body: "Здравствуйте, {name}!\n\nНаправляем вам счёт.\n\nНомер клиента: {customerNo}\nНомер счёта: {invoiceNumber}\nДата: {invoiceDate}\n{invoiceLine}\nБез НДС: {net}\nНДС {vatRate} %: {vat}\nИтого: {gross}\n\nПожалуйста, оплатите в течение 14 дней:\nПолучатель: {company}\nIBAN: {iban}\nBIC/SWIFT: {bic}\n{bank}\nНазначение платежа: {invoiceNumber}\n\nС уважением,\n{agent}\n{company}",
    },
    EMAIL: { subject: "Ваше предложение: {product}", body: "Здравствуйте, {name}!\n\nСпасибо за разговор. Как договорились, отправляю наше предложение:\n\n{offer}\n\nЕсли будут вопросы — пишите.\n\nС уважением,\n{agent}" },
    MAHNUNG: { subject: "Напоминание об оплате заказа {orderNumber}", body: "Здравствуйте, {name}!\n\nМы пока не получили оплату по заказу {orderNumber} от {orderDate} ({orderLine}) на сумму {amount}. Пожалуйста, оплатите в течение 7 дней.\n\nЕсли вы уже оплатили, просто не обращайте внимания на это письмо.\n\nС уважением,\n{agent}" },
    SMS: { body: "Здравствуйте, {name}! Это {agent}. {offerShort} Пожалуйста, перезвоните мне. Спасибо!" },
    WHATSAPP: { body: "Здравствуйте, {name}! Это {agent}. Как договорились, ваше предложение:\n\n{offer}" },
    TRACKING: { subject: "Ваш заказ {orderNumber} отправлен", body: "Здравствуйте, {name}!\n\nВаш заказ {orderNumber} отправлен.\n\nСлужба доставки: {carrier}\nТрек-номер: {trackingNumber}\n{trackingUrl}\n\nС уважением,\n{agent}" },
    TRACKING_SMS: { body: "Здравствуйте, {name}! Заказ {orderNumber} отправлен. {carrier} трек: {trackingNumber} {trackingUrl}" },
    TRACKING_WHATSAPP: { body: "Здравствуйте, {name}! Ваш заказ {orderNumber} отправлен.\n{carrier} трек-номер: {trackingNumber}\n{trackingUrl}" },
  },
  en: {
    RECHNUNG: {
      subject: "Invoice {invoiceNumber}",
      body: "Hello {name},\n\nplease find our invoice below.\n\nCustomer number: {customerNo}\nInvoice number: {invoiceNumber}\nInvoice date: {invoiceDate}\n{invoiceLine}\nNet: {net}\nVAT {vatRate} %: {vat}\nTotal: {gross}\n\nPlease transfer the amount within 14 days to:\nAccount holder: {company}\nIBAN: {iban}\nBIC/SWIFT: {bic}\n{bank}\nReference: {invoiceNumber}\n\nKind regards\n{agent}\n{company}",
    },
    EMAIL: { subject: "Your offer: {product}", body: "Hello {name},\n\nthank you for the call. As discussed, here is our offer:\n\n{offer}\n\nFeel free to get in touch with any questions.\n\nKind regards\n{agent}" },
    MAHNUNG: { subject: "Payment reminder for order {orderNumber}", body: "Hello {name},\n\nwe have not yet received payment for order {orderNumber} of {orderDate} ({orderLine}) amounting to {amount}. Please transfer the amount within 7 days.\n\nIf your payment has crossed with this message, please disregard it.\n\nKind regards\n{agent}" },
    SMS: { body: "Hello {name}, this is {agent}. {offerShort} Please call me back. Thank you!" },
    WHATSAPP: { body: "Hello {name}, this is {agent}. As discussed, here is your offer:\n\n{offer}" },
    TRACKING: { subject: "Your order {orderNumber} is on its way", body: "Hello {name},\n\nyour order {orderNumber} has been shipped.\n\nCarrier: {carrier}\nTracking number: {trackingNumber}\n{trackingUrl}\n\nKind regards\n{agent}" },
    TRACKING_SMS: { body: "Hello {name}, your order {orderNumber} is on its way. {carrier} tracking no.: {trackingNumber} {trackingUrl}" },
    TRACKING_WHATSAPP: { body: "Hello {name}, your order {orderNumber} has been shipped.\n{carrier} tracking number: {trackingNumber}\n{trackingUrl}" },
  },
};

export const DISCOUNT_OPTIONS = [1, 2, 3, 4, 5] as const;

/** Bausteine für Angebotstexte (Menge × Preis) je Sprache. */
export const OFFER_TEXT: Record<Locale, { each: string; discount: string; total: string; vat: string; short: string; shortMany: string; items: string }> = {
  de: { each: "à", discount: "abzgl. {pct} % Rabatt", total: "Gesamtpreis", vat: "inkl. {vat} % USt.", short: "Ihr Angebot: {qty} × {product} für {total}.", shortMany: "Ihr Angebot: {list} – gesamt {total}.", items: "Artikel" },
  ru: { each: "по", discount: "скидка {pct} %", total: "Итого", vat: "вкл. НДС {vat} %", short: "Ваше предложение: {qty} × {product} за {total}.", shortMany: "Ваше предложение: {list} — итого {total}.", items: "товаров" },
  en: { each: "at", discount: "less {pct}% discount", total: "Total", vat: "incl. {vat}% VAT", short: "Your offer: {qty} × {product} for {total}.", shortMany: "Your offer: {list} – total {total}.", items: "items" },
};
