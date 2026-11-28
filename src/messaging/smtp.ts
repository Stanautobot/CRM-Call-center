import nodemailer, { type Transporter } from "nodemailer";
import type { MessagingProvider } from "./provider";

/**
 * E-Mail-Versand über SMTP (z. B. Postfach der Firma bei einem EU-Anbieter).
 * Aktiv, sobald SMTP_HOST und SMTP_FROM gesetzt sind (siehe .env.example).
 */
export function smtpProvider(env: NodeJS.ProcessEnv = process.env, transport?: Transporter): MessagingProvider {
  const configured = !!(env.SMTP_HOST && env.SMTP_FROM);
  let t = transport;
  const get = () =>
    (t ??= nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT ?? 587),
      secure: env.SMTP_SECURE === "true",
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    }));
  return {
    id: "smtp",
    channel: "EMAIL",
    isConfigured: () => configured || !!transport,
    async send(msg) {
      if (!configured && !transport) return { ok: false, error: "NOT_CONFIGURED" };
      try {
        const info = await get().sendMail({ from: env.SMTP_FROM, to: msg.to, subject: msg.subject ?? "", text: msg.body });
        return { ok: true, externalId: info.messageId };
      } catch (e) {
        return { ok: false, error: (e as Error).message.slice(0, 200) };
      }
    },
  };
}
