import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

const DEFAULT_COUNTRY = (process.env.DEFAULT_PHONE_COUNTRY ?? "DE") as CountryCode;
const MIN_DE_NATIONAL_DIGITS = 7;
/** Zahlen ohne „+“, die eindeutig international sind: +49 Mobil/Festnetz (12–13 Ziffern), +7 9… (Mobil RU). */
const CLEARLY_INTL = /^(49\d{10,11}|79\d{9})$/;

/**
 * Normalisiert eine Telefonnummer in E.164 (+493511234567).
 * Akzeptiert z. B. "0351 1234567", "+49 351 1234567", "0049 351/1234567", "(0351) 123-4567".
 * Gibt null zurück, wenn die Nummer nicht gültig ist.
 */
export function normalizePhone(input: string | null | undefined, country: CountryCode = DEFAULT_COUNTRY): string | null {
  if (!input) return null;
  let s = input.trim();
  if (!s) return null;
  // Excel: Zahl in wissenschaftlicher Schreibweise (4,91701234567E+11) → Ziffern
  if (/^\d+([.,]\d+)?e\+?\d+$/i.test(s)) {
    const n = Number(s.replace(",", "."));
    if (Number.isFinite(n)) s = BigInt(Math.round(n)).toString();
  }
  // "0049..." → "+49..."
  s = s.replace(/^00(?=[1-9])/, "+");
  // Excel speichert "+49 170 …" oft als Zahl 49170… (ohne „+“): mit bekannter Landesvorwahl international lesen
  const digits = s.replace(/[\s()\-/.]/g, "");
  const intl = /^[1-9]\d{9,14}$/.test(digits) ? parsePhoneNumberFromString("+" + digits) : undefined;
  if (intl?.isValid() && CLEARLY_INTL.test(digits)) return intl.number;
  const parsed = parsePhoneNumberFromString(s, country);
  if (!parsed || !parsed.isValid()) return intl?.isValid() ? intl.number : null;
  // Deutsche Rufnummern ohne Landesvorwahl haben praktisch mind. 7 Ziffern (Vorwahl + Teilnehmer).
  // Kürzere „gültige“ Nummern (z. B. 12345) sind fast immer Tippfehler oder Platzhalter.
  if (parsed.countryCallingCode === "49" && parsed.nationalNumber.length < MIN_DE_NATIONAL_DIGITS) return null;
  return parsed.number;
}

/** Lesbare Darstellung, z. B. "+49 351 1234567". */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}
