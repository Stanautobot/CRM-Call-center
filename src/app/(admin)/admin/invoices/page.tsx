import Link from "next/link";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { listInvoices, type InvoiceFilter } from "@/modules/invoices/payment";
import { contactName } from "@/modules/contacts/search";
import { ConfirmPaymentButton } from "./confirm-payment-button";
import { cn } from "@/lib/cn";

type SP = { f?: string; q?: string };

/** Zahlungseingang: offene Rechnungen; „Zahlung bestätigen“ → Lead „Bestellung“, Bestellung in der Historie. */
export default async function InvoicesAdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const filter: InvoiceFilter = sp.f === "paid" || sp.f === "all" ? sp.f : "open";
  const rows = await listInvoices(filter, sp.q);
  const P = t.payments;
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Berlin" });
  const openSum = rows.filter((r) => !r.paidAt).reduce((s, r) => s + Number(r.grossAmount), 0);
  const tab = (f: InvoiceFilter) => `/admin/invoices?f=${f}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`;

  return (
    <AppShell user={user}>
      <div className="mb-4 flex items-center gap-4">
        <Link href="/admin" className="text-sm text-slate-500 hover:underline">
          ← {t.admin.title}
        </Link>
        <h1 className="text-2xl font-semibold">{P.title}</h1>
      </div>
      <p className="mb-4 text-sm text-slate-500">{P.hint}</p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(["open", "paid", "all"] as const).map((f) => (
          <Link
            key={f}
            href={tab(f)}
            aria-current={filter === f ? "page" : undefined}
            className={cn("rounded-md border px-3 py-1.5 text-sm", filter === f ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white hover:bg-slate-50")}
            data-testid={`pay-filter-${f}`}
          >
            {P.filter[f]}
          </Link>
        ))}
        <form className="ml-auto flex gap-2">
          <input type="hidden" name="f" value={filter} />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder={P.search} className="w-64" aria-label={P.search} />
          <Button type="submit" variant="outline">
            {P.searchBtn}
          </Button>
        </form>
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm" data-testid="payments-table">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-2">{P.number}</th>
              <th className="px-3">{P.date}</th>
              <th className="px-3">{P.customer}</th>
              <th className="px-3">{P.description}</th>
              <th className="px-3 text-right">{P.amount}</th>
              <th className="px-3">{P.createdBy}</th>
              <th className="px-3">{P.status}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                  {P.empty}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} data-invoice={r.number} data-paid={r.paidAt ? "1" : "0"}>
                <td className="px-3 py-2 font-mono">
                  <a href={`/invoices/${r.id}`} target="_blank" rel="noopener" className="hover:underline">
                    {r.number}
                  </a>
                </td>
                <td className="px-3 whitespace-nowrap">{day.format(r.issuedAt)}</td>
                <td className="px-3">
                  {r.contact ? (
                    <>
                      <span className="mr-1 font-mono text-xs text-slate-500">#{r.contact.customerNo}</span>
                      <Link href={`/contacts/${r.contact.id}`} className="hover:underline">
                        {contactName(r.contact)}
                      </Link>
                    </>
                  ) : (
                    <span className="text-slate-400">{P.deletedCustomer}</span>
                  )}
                </td>
                <td className="max-w-[14rem] truncate px-3" title={r.description}>
                  {r.description}
                </td>
                <td className="px-3 text-right tabular-nums font-medium">{eur.format(Number(r.grossAmount))}</td>
                <td className="px-3 whitespace-nowrap">{r.user?.name ?? "—"}</td>
                <td className="px-3 py-1.5">
                  {r.paidAt ? (
                    <span className="block text-green-700" data-testid="paid-info">
                      ✓ {fmt(P.paidOn, { date: dt.format(r.paidAt), by: r.paidBy?.name ?? "—" })}
                    </span>
                  ) : (
                    <ConfirmPaymentButton
                      invoiceId={r.id}
                      labels={{ confirm: P.confirm, question: fmt(P.question, { number: r.number, amount: eur.format(Number(r.grossAmount)) }), errors: P.errors }}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {filter !== "paid" && rows.some((r) => !r.paidAt) && (
        <p className="mt-2 text-right text-sm text-slate-600" data-testid="open-sum">
          {P.openSum}: <strong className="tabular-nums">{eur.format(openSum)}</strong>
        </p>
      )}
    </AppShell>
  );
}
