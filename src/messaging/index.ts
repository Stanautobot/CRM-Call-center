import { notConfigured, type MessageChannel, type MessagingProvider } from "./provider";
import { smtpProvider } from "./smtp";

let override: Partial<Record<MessageChannel, MessagingProvider>> = {};

/** Aktiver Dienst je Kanal. SMS/WhatsApp: noch kein Anbieter angebunden. */
export function getMessaging(channel: MessageChannel): MessagingProvider {
  if (override[channel]) return override[channel]!;
  if (channel === "EMAIL") return smtpProvider();
  return notConfigured(channel);
}

/** Nur für Tests. */
export function setMessagingForTests(p: Partial<Record<MessageChannel, MessagingProvider>>) {
  override = p;
}

export type { MessageChannel, MessagingProvider } from "./provider";
