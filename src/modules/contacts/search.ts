import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";

const DEFAULT_COUNTRY_CODE = "49";

/**
 * Aus einer Eingabe die Ziffernfolge bauen, die in E.164-Nummern gesucht wird.
 * "0351 400" → "351400", "+49 351 4" → "493514", "0049 351" → "49351".
 * Liefert null, wenn die Eingabe nicht nach Telefonnummer aussieht (< 3 Ziffern oder Buchstaben).
 */
export function phoneSearchDigits(q: string): string | null {
  const t = q.trim();
  if (!/^[+\d\s()/.-]+$/.test(t)) return null;
  let digits = t.replace(/\D/g, "");
  if (digits.length < 3) return null;
  if (t.startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) digits = DEFAULT_COUNTRY_CODE + digits.slice(1);
  return digits;
}

export type ContactSearchResult = Awaited<ReturnType<typeof searchContacts>>[number];

export async function searchContacts(q: string, take = 20) {
  const query = q.trim();
  const base: Prisma.ContactWhereInput = { deletedAt: null };
  let where: Prisma.ContactWhereInput = base;

  if (query) {
    const full = normalizePhone(query);
    const digits = phoneSearchDigits(query);
    if (full || digits) {
      // Deutsche Nummern haben variable Länge: "0151 234" ist formal gültig, kann aber Teil einer längeren Nummer sein.
      const or: Prisma.PhoneWhereInput[] = [];
      if (full) or.push({ e164: full });
      if (digits) or.push({ e164: { contains: digits } });
      where = { ...base, phones: { some: { OR: or } } };
    } else {
      const words = query.split(/\s+/).filter(Boolean);
      where = {
        ...base,
        AND: words.map((w) => ({
          OR: [
            { firstName: { contains: w, mode: "insensitive" as const } },
            { lastName: { contains: w, mode: "insensitive" as const } },
            { email: { contains: w, mode: "insensitive" as const } },
            { company: { name: { contains: w, mode: "insensitive" as const } } },
          ],
        })),
      };
    }
  }

  return prisma.contact.findMany({
    where,
    take,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: { phones: { orderBy: { isPrimary: "desc" } }, company: true },
  });
}

/** Exakte Zuordnung Nummer → Kontakt (für eingehende Anrufe). */
export async function findContactByPhone(input: string) {
  const e164 = normalizePhone(input);
  if (!e164) return null;
  const phone = await prisma.phone.findUnique({ where: { e164 }, include: { contact: true } });
  return phone?.contact && !phone.contact.deletedAt ? phone.contact : null;
}

export function contactName(c: { firstName: string | null; lastName: string | null }) {
  return [c.firstName, c.lastName].filter(Boolean).join(" ") || "—";
}
