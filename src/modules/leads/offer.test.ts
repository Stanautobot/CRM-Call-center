import { describe, it, expect } from "vitest";
import { computeOffer, offerText } from "./offer";

const nb = (s: string) => s.replace(/ /g, " ");

describe("Angebot: Menge × Preis − Rabatt", () => {
  it("rechnet und formuliert (de)", () => {
    const o = computeOffer({ productName: "Omega-3 Fischöl 120 Kapseln", unitPrice: 29.9, quantity: 2, discountPct: 3, vatRate: 7 });
    expect(o).toMatchObject({ subtotal: 59.8, discountAmount: 1.79, total: 58.01 });
    const t = offerText(o, "de");
    expect(nb(t.block)).toBe("2 × Omega-3 Fischöl 120 Kapseln à 29,90 €\nabzgl. 3 % Rabatt: −1,79 €\nGesamtpreis: 58,01 € (inkl. 7 % USt.)");
    expect(nb(t.short)).toBe("Ihr Angebot: 2 × Omega-3 Fischöl 120 Kapseln für 58,01 €.");
  });
  it("ohne Rabatt keine Rabattzeile; ru/en", () => {
    const o = computeOffer({ productName: "Zink + Selen", unitPrice: 14.9, quantity: 1, vatRate: 7 });
    expect(nb(offerText(o, "ru").block)).toBe("1 × Zink + Selen по 14,90 €\nИтого: 14,90 € (вкл. НДС 7 %)");
    expect(nb(offerText(o, "en").block)).toBe("1 × Zink + Selen at €14.90\nTotal: €14.90 (incl. 7% VAT)");
  });
  it("Menge mindestens 1", () => {
    expect(computeOffer({ productName: "x", unitPrice: 10, quantity: 0 }).quantity).toBe(1);
  });
});
