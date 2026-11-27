import type { Locale } from "@prisma/client";

/** Ticket-Kategorien. Schlüssel werden gespeichert, Anzeige über i18n (ticketCategory.*). Erweiterbar. */
export const TICKET_CATEGORIES = ["BILLING", "TECHNICAL", "CONTRACT", "DELIVERY", "GENERAL"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

/** Ab wie viel Rest-Zeit ein Ticket als „bald fällig“ markiert wird: 20 % des SLA-Fensters, mindestens 1 h. */
export const SLA_WARNING_SHARE = 0.2;
export const SLA_WARNING_MIN_MS = 3600_000;

export type EmailTemplateKey = "ACK" | "NEED_INFO" | "RESOLVED" | "ESCALATED";
export const EMAIL_TEMPLATE_KEYS: EmailTemplateKey[] = ["ACK", "NEED_INFO", "RESOLVED", "ESCALATED"];

/**
 * E-Mail-Vorlagen je Sprache des Kontakts. Platzhalter: {name} {number} {subject} {agent}.
 * Texte sind Entwürfe — vor Livegang mit eigenem Wording/Impressum ersetzen.
 */
export const EMAIL_TEMPLATES: Record<Locale, Record<EmailTemplateKey, { subject: string; body: string }>> = {
  de: {
    ACK: {
      subject: "Ihre Anfrage #{number}: {subject}",
      body: "Guten Tag {name},\n\nvielen Dank für Ihre Nachricht. Wir haben Ihre Anfrage unter der Nummer #{number} aufgenommen und melden uns so schnell wie möglich.\n\nMit freundlichen Grüßen\n{agent}",
    },
    NEED_INFO: {
      subject: "Rückfrage zu Ihrer Anfrage #{number}",
      body: "Guten Tag {name},\n\num Ihre Anfrage #{number} („{subject}“) bearbeiten zu können, benötigen wir noch folgende Informationen:\n\n- \n\nMit freundlichen Grüßen\n{agent}",
    },
    RESOLVED: {
      subject: "Ihre Anfrage #{number} wurde gelöst",
      body: "Guten Tag {name},\n\nIhre Anfrage #{number} („{subject}“) ist erledigt.\n\nLösung:\n\n\nFalls noch etwas offen ist, antworten Sie einfach auf diese E-Mail.\n\nMit freundlichen Grüßen\n{agent}",
    },
    ESCALATED: {
      subject: "Ihre Anfrage #{number} wird von unseren Spezialisten bearbeitet",
      body: "Guten Tag {name},\n\nwir haben Ihre Anfrage #{number} („{subject}“) an unser Fachteam weitergegeben. Sie erhalten so bald wie möglich eine Rückmeldung.\n\nMit freundlichen Grüßen\n{agent}",
    },
  },
  ru: {
    ACK: {
      subject: "Ваше обращение #{number}: {subject}",
      body: "Здравствуйте, {name}!\n\nСпасибо за обращение. Мы зарегистрировали его под номером #{number} и свяжемся с вами как можно скорее.\n\nС уважением,\n{agent}",
    },
    NEED_INFO: {
      subject: "Уточнение по обращению #{number}",
      body: "Здравствуйте, {name}!\n\nЧтобы продолжить работу над обращением #{number} («{subject}»), нам нужна следующая информация:\n\n- \n\nС уважением,\n{agent}",
    },
    RESOLVED: {
      subject: "Обращение #{number} решено",
      body: "Здравствуйте, {name}!\n\nВаше обращение #{number} («{subject}») решено.\n\nРешение:\n\n\nЕсли остались вопросы, просто ответьте на это письмо.\n\nС уважением,\n{agent}",
    },
    ESCALATED: {
      subject: "Обращение #{number} передано специалистам",
      body: "Здравствуйте, {name}!\n\nМы передали ваше обращение #{number} («{subject}») профильной команде. Мы свяжемся с вами как можно скорее.\n\nС уважением,\n{agent}",
    },
  },
  en: {
    ACK: {
      subject: "Your request #{number}: {subject}",
      body: "Hello {name},\n\nthank you for your message. We have logged your request as #{number} and will get back to you as soon as possible.\n\nKind regards\n{agent}",
    },
    NEED_INFO: {
      subject: "Question about your request #{number}",
      body: "Hello {name},\n\nto continue with your request #{number} (\"{subject}\") we need the following information:\n\n- \n\nKind regards\n{agent}",
    },
    RESOLVED: {
      subject: "Your request #{number} has been resolved",
      body: "Hello {name},\n\nyour request #{number} (\"{subject}\") has been resolved.\n\nSolution:\n\n\nIf anything is still open, just reply to this email.\n\nKind regards\n{agent}",
    },
    ESCALATED: {
      subject: "Your request #{number} is being handled by our specialists",
      body: "Hello {name},\n\nwe have passed your request #{number} (\"{subject}\") to our specialist team. We will get back to you as soon as possible.\n\nKind regards\n{agent}",
    },
  },
};
