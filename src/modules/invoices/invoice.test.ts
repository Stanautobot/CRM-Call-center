import { describe, it, expect } from "vitest";
import { formatInvoiceNumber, invoiceDay } from "./number";
import { invoiceProblems, isValidBic, isValidIban, sellerConfig } from "@/config/invoice";
import { splitGross } from "./service";

describe("Rechnungsnummer", () => {
  it("TTMMJJJJ + laufende Nummer, Berliner Datum", () => {
    expect(invoiceDay(new Date("2026-11-27T10:00:00Z"))).toBe("27112026");
    expect(invoiceDay(new Date("2026-11-27T23:30:00Z"))).toBe("28112026"); // in Berlin schon der 28.
    expect(formatInvoiceNumber("27112026", 1)).toBe("2711202601");
    expect(formatInvoiceNumber("27112026", 12)).toBe("2711202612");
    expect(formatInvoiceNumber("27112026", 100)).toBe("27112026100");
  });
});

describe("Bankdaten / Pflichtangaben", () => {
  it("IBAN-Prüfziffer und BIC-Format", () => {
    expect(isValidIban("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(isValidIban("123456789123456")).toBe(false);
    expect(isValidBic("COBADEFFXXX")).toBe(true);
    expect(isValidBic("XXXBSCD233")).toBe(false);
  });
  it("Vorgabe-Platzhalter: Name gesetzt, Adresse/Steuernr./IBAN/BIC fehlen bzw. ungültig", () => {
    const s = sellerConfig({} as unknown as NodeJS.ProcessEnv);
    expect(s).toMatchObject({ name: "Autobot Unternehemen", iban: "123456789123456", bic: "XXXBSCD233" });
    expect(invoiceProblems(s)).toEqual(["COMPANY_ADDRESS", "TAX_ID", "IBAN", "BIC"]);
    const full = sellerConfig({
      INVOICE_COMPANY_STREET: "Musterstr. 1",
      INVOICE_COMPANY_ZIP: "01067",
      INVOICE_COMPANY_CITY: "Dresden",
      INVOICE_VAT_ID: "DE123456789",
      INVOICE_IBAN: "DE89370400440532013000",
      INVOICE_BIC: "COBADEFFXXX",
    } as unknown as NodeJS.ProcessEnv);
    expect(invoiceProblems(full)).toEqual([]);
  });
});

describe("Brutto → Netto + USt", () => {
  it("19 %", () => {
    expect(splitGross(119, 19)).toEqual({ net: 100, vat: 19, gross: 119 });
    expect(splitGross(358.8, 19)).toEqual({ net: 301.51, vat: 57.29, gross: 358.8 });
  });
  it("0 %", () => expect(splitGross(50, 0)).toEqual({ net: 50, vat: 0, gross: 50 }));
});
