import type { Locale } from "@prisma/client";

/**
 * Vorlagen für Nachrichten an Leads/Kunden. Platzhalter: {name} {agent} {product} {orderNumber} {orderDate} {amount}.
 * Rechnung zusätzlich: {customerNo} {invoiceNumber} {invoiceDate} {description} {net} {vatRate} {vat} {gross} {company} {iban} {bic} {bank}.
 * Entwürfe — vor Livegang mit eigenem Wording, Bankverbindung und Impressum ersetzen.
 */
export type MessageKind = "RECHNUNG" | "EMAIL" | "MAHNUNG" | "SMS" | "WHATSAPP";
type Tpl = { subject?: string; body: string };

export const MESSAGE_TEMPLATES: Record<Locale, Record<MessageKind, Tpl>> = {
  de: {
    RECHNUNG: {
      subject: "Rechnung {invoiceNumber}",
      body: "Guten Tag {name},\n\nanbei erhalten Sie unsere Rechnung.\n\nKundennummer: {customerNo}\nRechnungsnummer: {invoiceNumber}\nRechnungsdatum: {invoiceDate}\nLeistung: {description}\nNetto: {net}\nUSt. {vatRate} %: {vat}\nGesamtbetrag: {gross}\n\nBitte überweisen Sie den Betrag innerhalb von 14 Tagen auf folgendes Konto:\nKontoinhaber: {company}\nIBAN: {iban}\nBIC/SWIFT: {bic}\n{bank}\nVerwendungszweck: {invoiceNumber}\n\nMit freundlichen Grüßen\n{agent}\n{company}",
    },
    EMAIL: { subject: "Ihr Angebot: {product}", body: "Guten Tag {name},\n\nvielen Dank für das nette Gespräch. Wie besprochen erhalten Sie hier die Informationen zu {product}.\n\nBei Fragen bin ich gern für Sie da.\n\nMit freundlichen Grüßen\n{agent}" },
    MAHNUNG: { subject: "Zahlungserinnerung zu Bestellung {orderNumber}", body: "Guten Tag {name},\n\nfür Ihre Bestellung {orderNumber} vom {orderDate} über {amount} konnten wir noch keinen Zahlungseingang feststellen. Bitte überweisen Sie den Betrag innerhalb von 7 Tagen.\n\nSollte sich Ihre Zahlung mit diesem Schreiben überschnitten haben, betrachten Sie es bitte als gegenstandslos.\n\nMit freundlichen Grüßen\n{agent}" },
    SMS: { body: "Guten Tag {name}, hier ist {agent}. Bitte rufen Sie mich kurz zurück. Danke!" },
    WHATSAPP: { body: "Guten Tag {name}, hier ist {agent}. Wie besprochen sende ich Ihnen die Infos zu {product}." },
  },
  ru: {
    RECHNUNG: {
      subject: "Счёт {invoiceNumber}",
      body: "Здравствуйте, {name}!\n\nНаправляем вам счёт.\n\nНомер клиента: {customerNo}\nНомер счёта: {invoiceNumber}\nДата: {invoiceDate}\nУслуга: {description}\nБез НДС: {net}\nНДС {vatRate} %: {vat}\nИтого: {gross}\n\nПожалуйста, оплатите в течение 14 дней:\nПолучатель: {company}\nIBAN: {iban}\nBIC/SWIFT: {bic}\n{bank}\nНазначение платежа: {invoiceNumber}\n\nС уважением,\n{agent}\n{company}",
    },
    EMAIL: { subject: "Ваше предложение: {product}", body: "Здравствуйте, {name}!\n\nСпасибо за разговор. Как договорились, отправляю информацию о {product}.\n\nЕсли будут вопросы — пишите.\n\nС уважением,\n{agent}" },
    MAHNUNG: { subject: "Напоминание об оплате заказа {orderNumber}", body: "Здравствуйте, {name}!\n\nМы пока не получили оплату по заказу {orderNumber} от {orderDate} на сумму {amount}. Пожалуйста, оплатите в течение 7 дней.\n\nЕсли вы уже оплатили, просто не обращайте внимания на это письмо.\n\nС уважением,\n{agent}" },
    SMS: { body: "Здравствуйте, {name}! Это {agent}. Пожалуйста, перезвоните мне. Спасибо!" },
    WHATSAPP: { body: "Здравствуйте, {name}! Это {agent}. Как договорились, отправляю информацию о {product}." },
  },
  en: {
    RECHNUNG: {
      subject: "Invoice {invoiceNumber}",
      body: "Hello {name},\n\nplease find our invoice below.\n\nCustomer number: {customerNo}\nInvoice number: {invoiceNumber}\nInvoice date: {invoiceDate}\nService: {description}\nNet: {net}\nVAT {vatRate} %: {vat}\nTotal: {gross}\n\nPlease transfer the amount within 14 days to:\nAccount holder: {company}\nIBAN: {iban}\nBIC/SWIFT: {bic}\n{bank}\nReference: {invoiceNumber}\n\nKind regards\n{agent}\n{company}",
    },
    EMAIL: { subject: "Your offer: {product}", body: "Hello {name},\n\nthank you for the call. As discussed, here is the information about {product}.\n\nFeel free to get in touch with any questions.\n\nKind regards\n{agent}" },
    MAHNUNG: { subject: "Payment reminder for order {orderNumber}", body: "Hello {name},\n\nwe have not yet received payment for order {orderNumber} of {orderDate} amounting to {amount}. Please transfer the amount within 7 days.\n\nIf your payment has crossed with this message, please disregard it.\n\nKind regards\n{agent}" },
    SMS: { body: "Hello {name}, this is {agent}. Please call me back. Thank you!" },
    WHATSAPP: { body: "Hello {name}, this is {agent}. As discussed, here is the information about {product}." },
  },
};

export const DISCOUNT_OPTIONS = [1, 2, 3, 4, 5] as const;
