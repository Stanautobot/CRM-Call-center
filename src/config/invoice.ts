/**
 * Firmen- und Bankdaten für Rechnungen — aus Umgebungsvariablen (siehe .env.example), damit sie ohne
 * Programmierung geändert werden können. Standardwerte = Angaben aus der Vorgabe (Platzhalter!).
 */
export type Seller = {
  name: string;
  street: string;
  zip: string;
  city: string;
  country: string;
  taxId: string; // Steuernummer
  vatId: string; // USt-IdNr.
  iban: string;
  bic: string;
  bank: string;
  email: string;
  phone: string;
};

export function sellerConfig(env: NodeJS.ProcessEnv = process.env): Seller {
  const v = (k: string, d = "") => (env[k] ?? d).trim();
  return {
    name: v("INVOICE_COMPANY_NAME", "Autobot Unternehemen"),
    street: v("INVOICE_COMPANY_STREET"),
    zip: v("INVOICE_COMPANY_ZIP"),
    city: v("INVOICE_COMPANY_CITY"),
    country: v("INVOICE_COMPANY_COUNTRY", "Deutschland"),
    taxId: v("INVOICE_TAX_ID"),
    vatId: v("INVOICE_VAT_ID"),
    iban: v("INVOICE_IBAN", "123456789123456").replace(/\s+/g, ""),
    bic: v("INVOICE_BIC", "XXXBSCD233").replace(/\s+/g, ""),
    bank: v("INVOICE_BANK"),
    email: v("INVOICE_EMAIL"),
    phone: v("INVOICE_PHONE"),
  };
}

export function vatRate(env: NodeJS.ProcessEnv = process.env) {
  const r = Number((env.INVOICE_VAT_RATE ?? "19").replace(",", "."));
  return Number.isFinite(r) && r >= 0 && r <= 100 ? r : 19;
}

/** IBAN-Prüfziffer (ISO 13616, mod 97). */
export function isValidIban(iban: string) {
  const s = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  const digits = moved.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rem = 0;
  for (const ch of digits) rem = (rem * 10 + Number(ch)) % 97;
  return rem === 1;
}

export const isValidBic = (bic: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic.toUpperCase());

/** Fehlende/ungültige Pflichtangaben nach §14 UStG (vereinfachte Prüfung). */
export function invoiceProblems(s: Seller): string[] {
  const p: string[] = [];
  if (!s.name) p.push("COMPANY_NAME");
  if (!s.street || !s.zip || !s.city) p.push("COMPANY_ADDRESS");
  if (!s.taxId && !s.vatId) p.push("TAX_ID");
  if (!isValidIban(s.iban)) p.push("IBAN");
  if (!isValidBic(s.bic)) p.push("BIC");
  return p;
}
