import { prisma } from "@/lib/db";

/**
 * „Bestellung“ (WON) ist abgeschlossen: Der Operator kann am Lead nichts mehr ändern
 * (Status, Produkt, Rabatt, Kommentar, Angebot, Rechnung, Nachrichten, Anrufen) —
 * außer die Sendungsnummer an den Kunden zu schicken. Der Administrator darf alles.
 * Nach 30 Tagen kommt der Lead als Stammkunde zurück in „Neue Leads“ (recycleRegulars).
 */
export async function isLockedFor(role: string | undefined | null, contactId: string) {
  if (role === "ADMIN") return false;
  const c = await prisma.contact.findUnique({ where: { id: contactId }, select: { leadStatus: true } });
  return c?.leadStatus === "WON";
}

export const LOCKED = { ok: false as const, error: "LOCKED" as const };
