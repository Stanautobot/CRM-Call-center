import type { Prisma } from "@prisma/client";
import { TZ } from "@/lib/format";

/** Kalendertag in Berlin als TTMMJJJJ. */
export function invoiceDay(now: Date): string {
  const p = new Intl.DateTimeFormat("de-DE", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("day")}${g("month")}${g("year")}`;
}

export function formatInvoiceNumber(day: string, seq: number) {
  return `${day}${String(seq).padStart(2, "0")}`;
}

/**
 * Nächste Rechnungsnummer des Tages — atomar in der Datenbank (gleichzeitige Rechnungen bekommen nie dieselbe Nummer).
 * Muss in derselben Transaktion laufen, in der die Rechnung angelegt wird, damit keine Lücken durch Fehler entstehen.
 */
export async function nextInvoiceNumber(tx: Prisma.TransactionClient, now: Date): Promise<string> {
  const day = invoiceDay(now);
  const rows = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "InvoiceCounter" ("day", "last") VALUES (${day}, 1)
    ON CONFLICT ("day") DO UPDATE SET "last" = "InvoiceCounter"."last" + 1
    RETURNING "last"`;
  return formatInvoiceNumber(day, Number(rows[0].last));
}
