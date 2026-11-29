import type { Locale } from "@prisma/client";

/**
 * Vorlagen für Nachrichten an Leads/Kunden. Platzhalter: {name} {agent} {product} {orderNumber} {orderDate} {amount}.
 * Angebot: {offer} (Block mit Menge × Preis, Rabatt, Gesamt) {offerShort} (eine Zeile) {orderLine} (Bestellposition).
 * Rechnung zusätzlich: {invoiceLine} (Position mit Menge × Einzelpreis, Rabatt, Gesamt) {customerNo} {invoiceNumber} {invoiceDate} {description} {net} {vatRate} {vat} {gross} {company} {iban} {bic} {bank}.
 * Entwürfe — vor Livegang mit eigenem Wording, Bankverbindung und Impressum ersetzen.
 */
export type MessageKind = "RECHNUNG" | "EMAIL" | "MAHNUNG" | "SMS" | "WHATSAPP";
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
  },
};

export const DISCOUNT_OPTIONS = [1, 2, 3, 4, 5] as const;

/** Bausteine für Angebotstexte (Menge × Preis) je Sprache. */
export const OFFER_TEXT: Record<Locale, { each: string; discount: string; total: string; vat: string; short: string; shortMany: string; items: string }> = {
  de: { each: "à", discount: "abzgl. {pct} % Rabatt", total: "Gesamtpreis", vat: "inkl. {vat} % USt.", short: "Ihr Angebot: {qty} × {product} für {total}.", shortMany: "Ihr Angebot: {list} – gesamt {total}.", items: "Artikel" },
  ru: { each: "по", discount: "скидка {pct} %", total: "Итого", vat: "вкл. НДС {vat} %", short: "Ваше предложение: {qty} × {product} за {total}.", shortMany: "Ваше предложение: {list} — итого {total}.", items: "товаров" },
  en: { each: "at", discount: "less {pct}% discount", total: "Total", vat: "incl. {vat}% VAT", short: "Your offer: {qty} × {product} for {total}.", shortMany: "Your offer: {list} – total {total}.", items: "items" },
};
