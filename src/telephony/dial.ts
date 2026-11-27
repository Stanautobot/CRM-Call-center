import type { DialNumberFormat, DialScheme } from "@prisma/client";

/** Wählparameter je Agent (Mein Konto). Reine Funktionen — auch im Browser nutzbar (Test-Seite). */
export type DialPrefs = { scheme: DialScheme; format: DialNumberFormat; sipDomain?: string | null };

export const DEFAULT_DIAL: DialPrefs = { scheme: "TEL", format: "E164", sipDomain: null };
const PREFIX: Record<DialScheme, string> = { TEL: "tel:", SIP: "sip:", CALLTO: "callto:" };
const HOME_CC = "49";

/** +493511234567 → +493511234567 | 00493511234567 | 03511234567 (Ausland national: 00…) */
export function formatDialNumber(e164: string, format: DialNumberFormat): string {
  const digits = e164.replace(/^\+/, "");
  if (format === "E164") return `+${digits}`;
  if (format === "INTL00") return `00${digits}`;
  return digits.startsWith(HOME_CC) ? `0${digits.slice(HOME_CC.length)}` : `00${digits}`;
}

const DOMAIN_RE = /^[a-z0-9.-]+(:\d{1,5})?$/i;

export function isValidSipDomain(d: string) {
  return DOMAIN_RE.test(d) && d.includes(".");
}

export function buildDialLink(e164: string, prefs: DialPrefs = DEFAULT_DIAL): string | null {
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) return null;
  const number = formatDialNumber(e164, prefs.format);
  const domain = prefs.scheme === "SIP" && prefs.sipDomain && isValidSipDomain(prefs.sipDomain) ? `@${prefs.sipDomain}` : "";
  return `${PREFIX[prefs.scheme]}${number}${domain}`;
}

/** Alle sinnvollen Varianten für die Test-Seite. */
export function dialVariants(e164: string, sipDomain?: string | null): (DialPrefs & { link: string })[] {
  const out: (DialPrefs & { link: string })[] = [];
  for (const scheme of ["SIP", "TEL", "CALLTO"] as const) {
    for (const format of ["NATIONAL", "INTL00", "E164"] as const) {
      const domains = scheme === "SIP" && sipDomain ? [sipDomain, null] : [null];
      for (const d of domains) {
        const link = buildDialLink(e164, { scheme, format, sipDomain: d });
        if (link) out.push({ scheme, format, sipDomain: d, link });
      }
    }
  }
  return out;
}
