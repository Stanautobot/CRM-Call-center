import type { DialScheme } from "@prisma/client";

/**
 * Schnittstelle zur Telefonanlage. Der Rest der CRM kennt nur diese Schnittstelle —
 * alles Fonial-Spezifische liegt in diesem Ordner.
 */
export type CallEvent = {
  externalId: string;
  direction: "INBOUND" | "OUTBOUND";
  e164: string;
  extension?: string; // interne Durchwahl des Agenten
  startedAt: Date;
  endedAt?: Date;
  answered: boolean;
};

export interface TelephonyProvider {
  readonly id: string;
  /** Link für Click-to-Call (tel:, sip:, callto:) oder null, wenn der Anbieter selbst wählt. */
  dialLink(e164: string, scheme?: DialScheme): string | null;
  /** Anruf über die Anlage auslösen (nur mit API, Stufe 2). */
  startCall?(agentExtension: string, e164: string): Promise<void>;
  /** Webhook-Ereignisse auswerten (Stufe 2). */
  parseWebhook?(req: Request): Promise<CallEvent[]>;
  /** Anrufjournal importieren (Stufe 1). */
  importLog?(file: Buffer): Promise<CallEvent[]>;
}
