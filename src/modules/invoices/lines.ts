/** Rechnungsposition (Momentaufnahme). Preise brutto; net/vat je Position zur USt.-Aufschlüsselung. */
export type InvoiceLine = {
  description: string;
  quantity: number;
  unitPrice: number;
  discountPct: number | null;
  vatRate: number;
  gross: number;
  net: number;
  vat: number;
};

/** Positionen einer Rechnung: mehrere aus `lines`, sonst die eine aus den Einzelfeldern (ältere Rechnungen). */
export function invoiceLines(inv: {
  lines: unknown;
  description: string;
  quantity: number;
  unitPrice: unknown;
  discountPct: number | null;
  vatRate: unknown;
  grossAmount: unknown;
  netAmount: unknown;
  vatAmount: unknown;
}): InvoiceLine[] {
  if (Array.isArray(inv.lines) && inv.lines.length) return inv.lines as InvoiceLine[];
  const gross = Number(inv.grossAmount);
  return [
    {
      description: inv.description,
      quantity: inv.quantity,
      unitPrice: inv.unitPrice != null ? Number(inv.unitPrice) : gross,
      discountPct: inv.unitPrice != null ? inv.discountPct : null,
      vatRate: Number(inv.vatRate),
      gross,
      net: Number(inv.netAmount),
      vat: Number(inv.vatAmount),
    },
  ];
}

/** USt. je Satz (Pflichtangabe § 14 Abs. 4 Nr. 8 UStG bei mehreren Steuersätzen). */
export function vatBreakdown(lines: InvoiceLine[]) {
  const m = new Map<number, { rate: number; net: number; vat: number; gross: number }>();
  const r2 = (x: number) => Math.round(x * 100) / 100;
  for (const l of lines) {
    const e = m.get(l.vatRate) ?? { rate: l.vatRate, net: 0, vat: 0, gross: 0 };
    e.net = r2(e.net + l.net);
    e.vat = r2(e.vat + l.vat);
    e.gross = r2(e.gross + l.gross);
    m.set(l.vatRate, e);
  }
  return [...m.values()].sort((a, b) => a.rate - b.rate);
}
