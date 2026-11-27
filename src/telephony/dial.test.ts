import { describe, it, expect } from "vitest";
import { buildDialLink, dialVariants, formatDialNumber } from "./dial";

describe("Wählformat", () => {
  it.each([
    ["E164", "+493511234567"],
    ["INTL00", "00493511234567"],
    ["NATIONAL", "03511234567"],
  ] as const)("%s", (f, r) => expect(formatDialNumber("+493511234567", f)).toBe(r));

  it("national: Auslandsnummern mit 00", () => {
    expect(formatDialNumber("+4315123456", "NATIONAL")).toBe("004315123456");
  });

  it("Links", () => {
    expect(buildDialLink("+493511234567")).toBe("tel:+493511234567");
    expect(buildDialLink("+493511234567", { scheme: "SIP", format: "NATIONAL", sipDomain: "sip.example.de" })).toBe("sip:03511234567@sip.example.de");
    expect(buildDialLink("+493511234567", { scheme: "SIP", format: "INTL00" })).toBe("sip:00493511234567");
    expect(buildDialLink("+493511234567", { scheme: "TEL", format: "NATIONAL", sipDomain: "ignoriert.de" })).toBe("tel:03511234567");
  });

  it("ungültige Domain wird ignoriert (keine Link-Injektion)", () => {
    expect(buildDialLink("+493511234567", { scheme: "SIP", format: "E164", sipDomain: "x.de?y=1" })).toBe("sip:+493511234567");
    expect(buildDialLink("0351", { scheme: "SIP", format: "E164" })).toBeNull();
  });

  it("Varianten für die Test-Seite: 3 Formate × (sip mit/ohne Domain, tel, callto)", () => {
    expect(dialVariants("+493511234567")).toHaveLength(9);
    expect(dialVariants("+493511234567", "sip.example.de")).toHaveLength(12);
  });
});
