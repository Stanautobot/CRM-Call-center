import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { senderAllowed } from "@/messaging/smtp";

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** Absender für E-Mails eines Operators: eigenes Postfach (Name <adresse>), Antworten dorthin; Kopie nur mit MAIL_COPY_TO_SENDER=1 (Text steht ohnehin in der Kundenhistorie). Sonst Firmenabsender. */
export async function senderFor(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, mailFrom: true } });
  if (!u?.mailFrom) return null;
  const from = `"${u.name.replace(/"/g, "")}" <${u.mailFrom}>`;
  return { address: u.mailFrom, from, replyTo: u.mailFrom, bcc: process.env.MAIL_COPY_TO_SENDER === "1" ? u.mailFrom : undefined };
}

/** Firmenabsender (SMTP_FROM) als Adresse — zur Anzeige. */
export function companySender() {
  const f = process.env.SMTP_FROM ?? "";
  return f.match(/<([^>]+)>/)?.[1] ?? (f || null);
}

/** Administrator: Postfach (Absenderadresse) eines Operators setzen oder leeren. Nur eigene Domains (MAIL_FROM_DOMAINS bzw. Domain von SMTP_FROM). */
export async function setMailFrom(adminId: string, userId: string, address: string | null) {
  const a = (address ?? "").trim().toLowerCase();
  if (a && !EMAIL.test(a)) return { ok: false as const, error: "INVALID" as const };
  const domains = process.env.MAIL_FROM_DOMAINS || process.env.SMTP_FROM;
  if (a && domains && !senderAllowed(a)) return { ok: false as const, error: "DOMAIN" as const };
  await prisma.user.update({ where: { id: userId }, data: { mailFrom: a || null } });
  await audit({ userId: adminId, action: "set_mail_from", entityType: "User", entityId: userId, meta: { mailFrom: a || null } });
  return { ok: true as const };
}

export async function listMailboxes() {
  return prisma.user.findMany({ where: { active: true, role: { in: ["AGENT", "SUPERVISOR", "ADMIN"] } }, select: { id: true, name: true, role: true, mailFrom: true }, orderBy: [{ role: "asc" }, { name: "asc" }] });
}
