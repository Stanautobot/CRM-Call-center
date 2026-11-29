import type { MessageChannel, MessagingProvider } from "./provider";

/**
 * Testmodus für den E-Mail-Versand (Testumgebung, solange kein Postfach angebunden ist).
 * Die Nachricht verlässt das CRM NICHT; sie wird als „Testversand“ (SIMULATED) protokolliert,
 * damit der Ablauf (Status „Angebot gesendet“ / „Rechnung gesendet“) durchgespielt werden kann.
 * Aktiv mit MAIL_DEMO=1 oder auf dem Demo-Stand (DEMO_SEED=1), nie wenn SMTP eingerichtet ist.
 */
export function demoProvider(channel: MessageChannel): MessagingProvider {
  return {
    id: `demo-${channel.toLowerCase()}`,
    channel,
    simulated: true,
    isConfigured: () => true,
    send: async () => ({ ok: true, externalId: `demo-${Date.now()}` }),
  };
}

export function mailDemoEnabled(env: NodeJS.ProcessEnv = process.env) {
  if (env.MAIL_DEMO === "0") return false;
  return env.MAIL_DEMO === "1" || env.DEMO_SEED === "1";
}
