import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { audit } from "@/lib/audit";
import { getInvoice } from "@/modules/invoices/service";
import { invoiceProblems, type Seller } from "@/config/invoice";
import { invoiceLines, vatBreakdown } from "@/modules/invoices/lines";
import { PrintButton } from "./print-button";

type Recipient = { customerNo?: number; name: string; street?: string | null; zip?: string | null; city?: string | null; country?: string | null };

/** Druckansicht der Rechnung (Browser: „Als PDF speichern“). Zeigt die bei Erstellung gespeicherte Momentaufnahme. */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const inv = await getInvoice((await params).id);
  if (!inv) notFound();
  await audit({ userId: user.id, action: "view", entityType: "Invoice", entityId: inv.id });
  const s = inv.seller as Seller;
  const r = inv.recipient as Recipient;
  const P = t.invoice.page;
  const lines = invoiceLines(inv);
  const vats = vatBreakdown(lines);
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Berlin" }).format(inv.issuedAt);
  const problems = invoiceProblems(s);

  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 print:hidden">
        <PrintButton label={P.print} />
      </div>
      <article className="mx-auto max-w-[210mm] bg-white p-[18mm] text-[10.5pt] leading-snug text-slate-900 shadow print:shadow-none" data-testid="invoice-page">
        {problems.length > 0 && (
          <p role="note" className="mb-4 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="invoice-draft-warning">
            ⚠ {P.draftWarning} ({problems.map((p) => t.invoice.problems[p as keyof typeof t.invoice.problems]).join(", ")})
          </p>
        )}
        <header className="mb-10 flex justify-between gap-6">
          <div className="text-xs text-slate-600">
            <p className="text-base font-semibold text-slate-900" data-testid="seller-name">
              {s.name}
            </p>
            {s.street && <p>{s.street}</p>}
            {(s.zip || s.city) && (
              <p>
                {s.zip} {s.city}
              </p>
            )}
            {s.country && <p>{s.country}</p>}
            {s.email && <p>{s.email}</p>}
            {s.phone && <p>{s.phone}</p>}
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-semibold">{P.invoice}</h1>
            <p className="mt-1">
              {t.invoice.number}: <strong className="font-mono" data-testid="page-number">{inv.number}</strong>
            </p>
            <p>
              {P.date}: {date}
            </p>
            {r.customerNo && (
              <p>
                {P.customerNo}: <span className="font-mono" data-testid="page-customer-no">{r.customerNo}</span>
              </p>
            )}
          </div>
        </header>

        <section className="mb-10">
          <p className="mb-1 text-[8pt] text-slate-500 underline">
            {s.name}
            {s.street ? ` · ${s.street}` : ""}
            {s.city ? ` · ${s.zip} ${s.city}` : ""}
          </p>
          <p className="font-medium">{r.name}</p>
          {r.street && <p>{r.street}</p>}
          <p>
            {r.zip} {r.city}
          </p>
          {r.country && r.country !== "DE" && <p>{r.country}</p>}
        </section>

        <table className="mb-6 w-full text-left">
          <thead className="border-b border-slate-400 text-xs text-slate-600">
            <tr>
              <th className="py-1">{P.pos}</th>
              <th>{t.invoice.description}</th>
              <th className="text-right">{P.qty}</th>
              <th className="text-right">{P.unitPrice}</th>
              <th className="text-right">{t.invoice.discount}</th>
              <th className="text-right">{P.amount}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, k) => (
              <tr key={k} className="border-b border-slate-200" data-testid="page-line">
                <td className="py-2 align-top">{k + 1}</td>
                <td className="py-2">
                  {l.description}
                  {vats.length > 1 && <span className="ml-1 text-xs text-slate-500">({l.vatRate} %)</span>}
                </td>
                <td className="py-2 text-right" data-testid="page-qty">
                  {l.quantity}
                </td>
                <td className="py-2 text-right tabular-nums" data-testid="page-unit">
                  {eur.format(l.unitPrice)}
                </td>
                <td className="py-2 text-right">{l.discountPct ? `${l.discountPct} %` : "—"}</td>
                <td className="py-2 text-right tabular-nums">{eur.format(l.gross)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="mb-10 ml-auto w-72 space-y-1 tabular-nums" data-testid="page-sums">
          <div className="flex justify-between">
            <dt>{t.invoice.net}</dt>
            <dd>{eur.format(Number(inv.netAmount))}</dd>
          </div>
          {vats.map((v) => (
            <div key={v.rate} className="flex justify-between">
              <dt>
                {t.invoice.vat} {v.rate} %{vats.length > 1 ? ` (${t.invoice.net} ${eur.format(v.net)})` : ""}
              </dt>
              <dd>{eur.format(v.vat)}</dd>
            </div>
          ))}
          <div className="flex justify-between border-t border-slate-400 pt-1 font-semibold">
            <dt>{t.invoice.total}</dt>
            <dd>{eur.format(Number(inv.grossAmount))}</dd>
          </div>
        </dl>

        <p className="mb-1">{P.payable}</p>
        <p className="mb-6 text-xs text-slate-500">{P.deliveryNote}</p>

        <section className="rounded border border-slate-300 p-3" data-testid="page-bank">
          <p className="mb-1 text-xs uppercase text-slate-500">{t.invoice.bank}</p>
          <p>
            {t.invoice.holder}: <strong>{s.name}</strong>
          </p>
          <p className="font-mono">IBAN {s.iban}</p>
          <p className="font-mono">SWIFT {s.bic}</p>
          {s.bank && <p>{s.bank}</p>}
          <p className="mt-1">
            {P.reference}: <strong className="font-mono">{inv.number}</strong>
          </p>
        </section>

        <footer className="mt-10 border-t border-slate-200 pt-2 text-[8pt] text-slate-500">
          {s.name}
          {s.taxId ? ` · ${P.taxId} ${s.taxId}` : ""}
          {s.vatId ? ` · ${P.vatId} ${s.vatId}` : ""}
          {` · IBAN ${s.iban} · SWIFT ${s.bic}`}
        </footer>
      </article>
    </div>
  );
}
