import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

const DEFAULT_COUNTRY = (process.env.DEFAULT_PHONE_COUNTRY ?? "DE") as CountryCode;
const MIN_DE_NATIONAL_DIGITS = 7;

/**
 * Normalisiert eine Telefonnummer in E.164 (+493511234567).
 * Akzeptiert z. B. "0351 1234567", "+49 351 1234567", "0049 351/1234567", "(0351) 123-4567".
 * Gibt null zurück, wenn die Nummer nicht gültig ist.
 */
export function normalizePhone(input: string | null | undefined, country: CountryCode = DEFAULT_COUNTRY): string | null {
  if (!input) return null;
  let s = input.trim();
  if (!s) return null;
  // "0049..." → "+49..."
  s = s.replace(/^00(?=[1-9])/, "+");
  const parsed = parsePhoneNumberFromString(s, country);
  if (!parsed || !parsed.isValid()) return null;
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
