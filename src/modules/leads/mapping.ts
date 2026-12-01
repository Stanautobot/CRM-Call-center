import { normalizePhone } from "@/lib/phone";

export const LEAD_FIELDS = [
  "firstName",
  "lastName",
  "fullName",
  "phone",
  "phone2",
  "email",
  "company",
  "locale",
  "consent",
  "consentDate",
  "consentSource",
  "consentProof",
  "notes",
  "street",
  "zip",
  "city",
  "country",
  "whatsapp",
] as const;
export type LeadField = (typeof LEAD_FIELDS)[number];
/** Spaltenindex → Feld (oder "" = ignorieren) */
export type Mapping = (LeadField | "")[];

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-zа-яё0-9]/g, "");

/** Bekannte Überschriften (de/en/ru), bereits normalisiert. */
const SYNONYMS: Record<LeadField, string[]> = {
  firstName: ["vorname", "firstname", "first", "givenname", "имя"],
  lastName: ["nachname", "name", "lastname", "surname", "familienname", "фамилия"],
  fullName: ["vollername", "fullname", "kontakt", "ansprechpartner", "фио", "клиент"],
  phone: ["telefon", "telefonnummer", "tel", "phone", "phonenumber", "mobil", "handy", "mobile", "rufnummer", "телефон", "номер", "мобильный"],
  phone2: ["telefon2", "tel2", "phone2", "festnetz", "weiterenummer", "телефон2"],
  email: ["email", "mail", "emailadresse", "почта", "электроннаяпочта"],
  company: ["firma", "unternehmen", "company", "organisation", "компания", "организация"],
  locale: ["sprache", "language", "lang", "язык"],
  consent: ["einwilligung", "optin", "consent", "werbeeinwilligung", "anrufeinwilligung", "согласие"],
  consentDate: ["einwilligungsdatum", "datumeinwilligung", "optindatum", "consentdate", "датасогласия"],
  consentSource: ["einwilligungsquelle", "quelleeinwilligung", "consentsource", "источниксогласия"],
  consentProof: ["nachweis", "doiid", "optinid", "proof", "доказательство"],
  notes: ["notiz", "notizen", "bemerkung", "kommentar", "notes", "note", "comment", "примечание", "комментарий"],
  street: ["strasse", "strassehausnummer", "adresse", "anschrift", "street", "address", "улица", "адрес"],
  zip: ["plz", "postleitzahl", "zip", "zipcode", "postcode", "индекс"],
  city: ["ort", "stadt", "wohnort", "city", "town", "город"],
  country: ["land", "country", "staat", "страна"],
  whatsapp: ["whatsapp", "wa", "whatsappnummer", "ватсап", "вотсап"],
};

export function guessMapping(headers: string[]): Mapping {
  const used = new Set<LeadField>();
  const normed = headers.map(norm);
  // „Name“ ohne „Vorname“-Spalte enthält meist den vollen Namen
  if (normed.includes("name") && !normed.some((n) => SYNONYMS.firstName.includes(n))) used.add("lastName");
  const result: Mapping = headers.map((h) => {
    const n = norm(h);
    const hit = (Object.keys(SYNONYMS) as LeadField[]).find((f) => !used.has(f) && SYNONYMS[f].includes(n));
    if (hit) {
      used.add(hit);
      return hit;
    }
    return "";
  });
  if (used.has("lastName") && !result.includes("lastName")) {
    const i = normed.indexOf("name");
    if (i >= 0 && result[i] === "" && !result.includes("fullName")) result[i] = "fullName";
  }
  return result;
}

const YES = ["ja", "j", "yes", "y", "true", "1", "x", "да", "д", "granted", "erteilt"];

export function parseYes(v: string) {
  return YES.includes(v.trim().toLowerCase());
}

/** "31.12.2025", "2025-12-31", "31/12/2025" → Date (UTC-Mittag, um Zeitzonenverschiebung zu vermeiden) */
export function parseDate(v: string): Date | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return mk(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (m) return mk(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
function mk(y: number, mo: number, d: number) {
  const dt = new Date(Date.UTC(y, mo - 1, d, 12));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt : null;
}

export type LeadRow = {
  row: number; // Zeilennummer in der Datei (1 = Überschrift)
  firstName: string | null;
  lastName: string | null;
  phones: { e164: string; raw: string }[];
  email: string | null;
  company: string | null;
  locale: "de" | "ru" | "en";
  consent: { grantedAt: Date; source: string | null; proof: string | null } | null;
  /** Rohwert der Spalte Einwilligungsdatum (für die Sammelbestätigung beim Import) */
  consentDateRaw: string | null;
  notes: string | null;
  street: string | null;
  zip: string | null;
  city: string | null;
  country: string | null;
  whatsapp: string | null;
  /** alle übrigen, nicht zugeordneten Spalten mit Inhalt (Überschrift → Wert) */
  extra: { label: string; value: string }[];
  warnings: RowIssue[];
};
export type RowIssue = "NO_VALID_PHONE" | "NO_CONTACT" | "INVALID_WHATSAPP" | "INVALID_PHONE2" | "INVALID_EMAIL" | "CONSENT_WITHOUT_DATE" | "NO_NAME";
export type RowError = { row: number; reason: RowIssue | "DUPLICATE_IN_FILE" | "EXISTS"; value: string };

const LOCALES: Record<string, "de" | "ru" | "en"> = { de: "de", deutsch: "de", german: "de", ru: "ru", russisch: "ru", russian: "ru", русский: "ru", en: "en", englisch: "en", english: "en" };

/** Eine Zeile prüfen und normalisieren. Liefert Zeile oder Fehler (Zeile wird dann nicht importiert). */
export function toLead(cells: string[], mapping: Mapping, rowNumber: number, headers: string[] = []): { lead: LeadRow } | { error: RowError } {
  const get = (f: LeadField) => {
    const i = mapping.indexOf(f);
    return i >= 0 ? (cells[i] ?? "").trim() : "";
  };
  let firstName = get("firstName") || null;
  let lastName = get("lastName") || null;
  const full = get("fullName");
  if (full && !firstName && !lastName) {
    const parts = full.split(/\s+/);
    lastName = parts.pop() ?? null;
    firstName = parts.join(" ") || null;
  }
  const warnings: RowIssue[] = [];
  const phoneRaw = get("phone");
  const e164 = normalizePhone(phoneRaw);
  const phones: { e164: string; raw: string }[] = e164 ? [{ e164, raw: phoneRaw }] : [];
  const p2raw = get("phone2");
  if (p2raw) {
    const p2 = normalizePhone(p2raw);
    if (p2 && !phones.some((p) => p.e164 === p2)) phones.push({ e164: p2, raw: p2raw });
    else if (!p2) warnings.push("INVALID_PHONE2");
  }
  let email: string | null = get("email").toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    warnings.push("INVALID_EMAIL");
    email = null;
  }
  // Mindestens eine Telefonnummer oder eine E-Mail-Adresse; ungültige Hauptnummer bei vorhandener E-Mail → nur Hinweis
  if (!phones.length && !email) return { error: { row: rowNumber, reason: phoneRaw ? "NO_VALID_PHONE" : "NO_CONTACT", value: phoneRaw } };
  if (phoneRaw && !e164) warnings.push("NO_VALID_PHONE");
  const waRaw = get("whatsapp");
  const whatsapp = waRaw ? normalizePhone(waRaw) : null;
  if (waRaw && !whatsapp) warnings.push("INVALID_WHATSAPP");
  if (!firstName && !lastName) warnings.push("NO_NAME");

  let consent: LeadRow["consent"] = null;
  if (parseYes(get("consent"))) {
    const date = parseDate(get("consentDate"));
    if (date) consent = { grantedAt: date, source: get("consentSource") || null, proof: get("consentProof") || null };
    else warnings.push("CONSENT_WITHOUT_DATE"); // ohne Datum kein Nachweis → nicht als Einwilligung speichern
  }

  return {
    lead: {
      row: rowNumber,
      firstName,
      lastName,
      phones,
      email,
      company: get("company") || null,
      locale: LOCALES[get("locale").toLowerCase()] ?? "de",
      consent,
      consentDateRaw: get("consentDate") || null,
      notes: get("notes") || null,
      street: get("street") || null,
      zip: get("zip") || null,
      city: get("city") || null,
      country: countryCode(get("country")),
      whatsapp,
      extra: mapping.flatMap((f, i) => {
        const value = (cells[i] ?? "").trim();
        if (f !== "" || !value) return [];
        // nicht zugeordnete Spalte; unbenannte Spalten heißen „Spalte n“
        return [{ label: (headers[i] ?? "").trim() || `Spalte ${i + 1}`, value: value.slice(0, 2000) }];
      }),
      warnings,
    },
  };
}

const COUNTRIES: Record<string, string> = {
  deutschland: "DE", germany: "DE", германия: "DE", oesterreich: "AT", österreich: "AT", austria: "AT", австрия: "AT",
  schweiz: "CH", switzerland: "CH", швейцария: "CH", polen: "PL", poland: "PL", польша: "PL", niederlande: "NL", netherlands: "NL",
  belgien: "BE", belgium: "BE", frankreich: "FR", france: "FR", italien: "IT", italy: "IT", luxemburg: "LU", luxembourg: "LU",
  tschechien: "CZ", czechia: "CZ", russland: "RU", russia: "RU", россия: "RU", ukraine: "UA", украина: "UA",
};
/** "Deutschland", "DE", "Germany" → "DE"; Unbekanntes bleibt als Text (max. 56 Zeichen). */
export function countryCode(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  return COUNTRIES[s.toLowerCase()] ?? s.slice(0, 56);
}
