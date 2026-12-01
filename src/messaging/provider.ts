/**
 * Schnittstelle für Nachrichtendienste (E-Mail, SMS, WhatsApp) — wie TelephonyProvider für Anrufe.
 * Neue Anbieter (z. B. SMS über Fonial, WhatsApp Business API) implementieren nur diese Schnittstelle
 * und werden in src/messaging/index.ts eingetragen. Der Rest der CRM bleibt unverändert.
 */
export type MessageChannel = "EMAIL" | "SMS" | "WHATSAPP";

export type OutgoingMessage = {
  to: string; // E-Mail-Adresse oder E.164-Nummer
  subject?: string;
  body: string;
  /** Absender, z. B. "Anna Becker <anna@firma.de>" (Postfach des Operators); leer = Firmenabsender */
  from?: string;
  /** Antworten des Kunden gehen hierhin */
  replyTo?: string;
  /** Kopie (z. B. an das Postfach des Operators, damit er seine gesendeten E-Mails dort sieht) */
  bcc?: string;
};

export type SendResult = { ok: true; externalId?: string } | { ok: false; error: string };

export interface MessagingProvider {
  readonly id: string;
  readonly channel: MessageChannel;
  /** true = Versand direkt aus dem CRM möglich */
  isConfigured(): boolean;
  /** Testmodus: Versand wird nur simuliert (nichts verlässt das CRM) */
  readonly simulated?: boolean;
  send(msg: OutgoingMessage): Promise<SendResult>;
}

/** Platzhalter, solange kein Dienst angebunden ist: sendet NIE und behauptet nie Erfolg. */
export function notConfigured(channel: MessageChannel): MessagingProvider {
  return {
    id: `none-${channel.toLowerCase()}`,
    channel,
    isConfigured: () => false,
    send: async () => ({ ok: false, error: "NOT_CONFIGURED" }),
  };
}
