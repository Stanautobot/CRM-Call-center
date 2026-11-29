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

/** Angebot aus mehreren Positionen: Summe, Rabatt gesamt, USt. je Satz (Preise sind brutto). */
export function computeOfferTotal(items: OfferInput[]) {
  const positions = items.map(computeOffer);
  const subtotal = r2(positions.reduce((s, p) => s + p.subtotal, 0));
  const discountAmount = r2(positions.reduce((s, p) => s + p.discountAmount, 0));
  const total = r2(positions.reduce((s, p) => s + p.total, 0));
  const byRate = new Map<number, number>();
  for (const p of positions) {
    const rate = p.vatRate ?? 0;
    byRate.set(rate, r2((byRate.get(rate) ?? 0) + p.total));
  }
  const vat = [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, gross]) => {
      const net = r2(gross / (1 + rate / 100));
      return { rate, gross, net, vat: r2(gross - net) };
    });
  return { positions, subtotal, discountAmount, total, vat, count: positions.reduce((s, p) => s + p.quantity, 0) };
}
export type OfferTotal = ReturnType<typeof computeOfferTotal>;

/** Text eines Angebots mit mehreren Positionen (E-Mail/WhatsApp: Block; SMS: Kurzform). Eine Position = wie offerText. */
export function offerTextMulti(items: OfferInput[], locale: Locale) {
  if (items.length === 0) return { line: "", positions: "", block: "", short: "" };
  if (items.length === 1) return offerText(computeOffer(items[0]), locale);
  const T = OFFER_TEXT[locale];
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const t = computeOfferTotal(items);
  const lines = t.positions.map(
    (o) =>
      `${o.quantity} × ${o.productName} ${T.each} ${eur.format(o.unitPrice)}` +
      (o.discountAmount > 0 ? ` (${T.discount.replace("{pct}", String(o.discountPct))})` : "") +
      ` = ${eur.format(o.total)}`,
  );
  const rates = t.vat.filter((v) => v.rate > 0).map((v) => v.rate);
  const vatText = rates.length ? ` (${rates.map((r) => T.vat.replace("{vat}", String(r))).join(", ")})` : "";
  const totalLine = `${T.total}: ${eur.format(t.total)}${vatText}`;
  return {
    line: lines.join("\n"),
    positions: lines.join("\n"),
    block: [...lines, totalLine].join("\n"),
    short: T.shortMany.replace("{list}", t.positions.map((o) => `${o.quantity} × ${o.productName}`).join(", ")).replace("{total}", eur.format(t.total)),
  };
}
