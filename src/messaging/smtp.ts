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
        const from = msg.from && senderAllowed(msg.from, env) ? msg.from : env.SMTP_FROM;
        const info = await get().sendMail({ from, replyTo: msg.replyTo, bcc: msg.bcc, to: msg.to, subject: msg.subject ?? "", text: msg.body });
        return { ok: true, externalId: info.messageId };
      } catch (e) {
        return { ok: false, error: (e as Error).message.slice(0, 200) };
      }
    },
  };
}

/**
 * Darf das CRM mit diesem Absender senden? MAIL_FROM_DOMAINS (z. B. "firma.de,firma.com") begrenzt auf eigene Domains;
 * ohne Angabe: Domain von SMTP_FROM. So kann niemand im CRM fremde Absender eintragen.
 */
export function senderAllowed(from: string, env: NodeJS.ProcessEnv = process.env) {
  const addr = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
  const domain = addr.split("@")[1];
  if (!domain) return false;
  const own = (env.SMTP_FROM ?? "").match(/@([^>\s]+)/)?.[1]?.toLowerCase();
  const allowed = (env.MAIL_FROM_DOMAINS ?? own ?? "").split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(domain);
}
