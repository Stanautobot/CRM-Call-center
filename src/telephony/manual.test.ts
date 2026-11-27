import { describe, it, expect } from "vitest";
import { manualProvider } from "./manual";

describe("manualProvider.dialLink", () => {
  it("baut tel:-Link aus E.164", () => {
    expect(manualProvider.dialLink("+493511234567")).toBe("tel:+493511234567");
  });
  it("Link-Art je Agent: sip: und callto: (falls tel: von Skype/Teams belegt ist)", () => {
    expect(manualProvider.dialLink("+493511234567", "SIP")).toBe("sip:+493511234567");
    expect(manualProvider.dialLink("+493511234567", "CALLTO")).toBe("callto:+493511234567");
    expect(manualProvider.dialLink("+493511234567", "TEL")).toBe("tel:+493511234567");
  });
  it("lehnt nicht normalisierte Eingaben ab", () => {
    expect(manualProvider.dialLink("0351 1234567")).toBeNull();
    expect(manualProvider.dialLink("+49abc")).toBeNull();
  });
});
