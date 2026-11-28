import type { Locale } from "@prisma/client";
import { OFFER_TEXT } from "@/config/messages";

/** Eine Angebotsposition: Menge × Einzelpreis (brutto) − Rabatt. Einzige Stelle für diese Rechnung. */
export type OfferInput = { productName: string; unitPrice: number; quantity: number; discountPct?: number | null; vatRate?: number | null };

const r2 = (x: number) => Math.round(x * 100) / 100;

export function computeOffer(i: OfferInput) {
  const quantity = Math.max(1, Math.floor(i.quantity || 1));
  const subtotal = r2(i.unitPrice * quantity);
  const discountAmount = r2((subtotal * (i.discountPct ?? 0)) / 100);
  return { ...i, quantity, subtotal, discountAmount, total: r2(subtotal - discountAmount) };
}
export type Offer = ReturnType<typeof computeOffer>;

/** Text für Nachrichten in der Sprache des Kunden: Block (E-Mail/WhatsApp/Rechnung) und Kurzform (SMS). */
export function offerText(o: Offer, locale: Locale) {
  const T = OFFER_TEXT[locale];
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const line = `${o.quantity} × ${o.productName} ${T.each} ${eur.format(o.unitPrice)}`;
  const lines = [line];
  if (o.discountAmount > 0) lines.push(`${T.discount.replace("{pct}", String(o.discountPct))}: −${eur.format(o.discountAmount)}`);
  lines.push(`${T.total}: ${eur.format(o.total)}${o.vatRate != null ? ` (${T.vat.replace("{vat}", String(o.vatRate))})` : ""}`);
  return {
    line,
    positions: lines.slice(0, o.discountAmount > 0 ? 2 : 1).join("\n"), // ohne Gesamtzeile (Rechnung hat eigene Summen)
    block: lines.join("\n"),
    short: T.short.replace("{qty}", String(o.quantity)).replace("{product}", o.productName).replace("{total}", eur.format(o.total)),
  };
}
