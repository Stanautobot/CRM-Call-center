import { describe, it, expect } from "vitest";
import { guessMapping, parseDate, toLead } from "./mapping";
import { validateSheet } from "./import";

describe("guessMapping", () => {
  it("erkennt deutsche, englische und russische Überschriften", () => {
    expect(guessMapping(["Vorname", "Nachname", "Telefon", "E-Mail", "Einwilligung", "Einwilligungsdatum", "Egal"])).toEqual([
      "firstName", "lastName", "phone", "email", "consent", "consentDate", "",
    ]);
    expect(guessMapping(["First name", "Last name", "Mobile"])).toEqual(["firstName", "lastName", "phone"]);
    expect(guessMapping(["Имя", "Фамилия", "Телефон", "Согласие"])).toEqual(["firstName", "lastName", "phone", "consent"]);
  });
  it("„Name“ ohne Vorname → voller Name", () => {
    expect(guessMapping(["Name", "Telefon"])).toEqual(["fullName", "phone"]);
    expect(guessMapping(["Vorname", "Name", "Tel"])).toEqual(["firstName", "lastName", "phone"]);
  });
});

describe("parseDate", () => {
  it.each([
    ["31.12.2025", "2025-12-31"],
    ["2025-12-31", "2025-12-31"],
    ["1.2.25", "2025-02-01"],
  ])("%s", (s, iso) => expect(parseDate(s)?.toISOString().slice(0, 10)).toBe(iso));
  it("ungültig", () => {
    expect(parseDate("31.02.2025")).toBeNull();
    expect(parseDate("gestern")).toBeNull();
  });
});

describe("toLead", () => {
  const m = guessMapping(["Name", "Telefon", "E-Mail", "Einwilligung", "Einwilligungsdatum"]);
  it("normalisiert und teilt vollen Namen", () => {
    const r = toLead(["Anna Maria Müller", "0351 / 400 1234", "ANNA@EXAMPLE.DE", "ja", "01.03.2026"], m, 2);
    expect(r).toMatchObject({
      lead: { firstName: "Anna Maria", lastName: "Müller", phones: [{ e164: "+493514001234" }], email: "anna@example.de", warnings: [] },
    });
    if ("lead" in r) expect(r.lead.consent?.grantedAt.toISOString().slice(0, 10)).toBe("2026-03-01");
  });
  it("ungültige Nummer → Fehler, Zeile wird nicht importiert", () => {
    expect(toLead(["X", "12", "", "", ""], m, 5)).toEqual({ error: { row: 5, reason: "NO_VALID_PHONE", value: "12" } });
  });
  it("Einwilligung ohne Datum wird NICHT gespeichert (kein Nachweis)", () => {
    const r = toLead(["X Y", "0351 4001234", "", "ja", ""], m, 3);
    expect(r).toMatchObject({ lead: { consent: null, warnings: ["CONSENT_WITHOUT_DATE"] } });
  });
  it("ungültige E-Mail → Hinweis, Kontakt trotzdem", () => {
    expect(toLead(["X Y", "0351 4001234", "kaputt@", "", ""], m, 3)).toMatchObject({ lead: { email: null, warnings: ["INVALID_EMAIL"] } });
  });
});

describe("validateSheet", () => {
  it("Duplikate innerhalb der Datei (auch in anderem Format)", () => {
    const sheet = { headers: ["Name", "Telefon"], rows: [["A B", "0351 4001234"], ["C D", "+49 351 4001234"], ["E F", "0151 22223333"]] };
    const r = validateSheet(sheet, guessMapping(sheet.headers));
    expect(r.leads).toHaveLength(2);
    expect(r.errors).toEqual([{ row: 3, reason: "DUPLICATE_IN_FILE", value: "+49 351 4001234 (= Zeile 2)" }]);
  });
});
