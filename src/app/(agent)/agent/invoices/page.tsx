import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AgentHeader } from "@/components/leads/agent-header";
import { ConfirmPaymentButton } from "@/components/leads/confirm-payment-button";
import { agentContext } from "@/modules/leads/agent-context";
import { listInvoicesForAdmin } from "@/modules/invoices/payment";
import { contactName } from "@/modules/contacts/search";
import { cn } from "@/lib/cn";

type SP = { f?: string; user?: string; q?: string };

/**
 * Reiter „Rechnungen“ (Supervisor sieht, Administrator bestätigt Zahlungen): alle erstellten Rechnungen,
 * Versand- und Zahlungsstand. „Als bezahlt markieren“ → Lead des Operators wechselt zu „Bestellung“.
 */
export default async function InvoicesTab({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const status = sp.f === "paid" || sp.f === "all" ? sp.f : "open";
  const [{ rows, sums }, operators] = await Promise.all([
    listInvoicesForAdmin({ status, userId: sp.user || null, q: sp.q || null }),
    prisma.user.findMany({ where: { invoices: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const I = t.adminInvoices;
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Berlin" });
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const href = (f: string) => `/agent/invoices?f=${f}${sp.user ? `&user=${sp.user}` : ""}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`;
  const isAdmin = user.role === "ADMIN";

  return (
    <AppShell user={user}>
      <AgentHeader t={t} role={user.role} name={ctx.me.name} status={ctx.me.status} active="invoices" />

      <div className="mb-3 grid grid-cols-2 gap-3 sm:max-w-xl" data-testid="invoice-sums-admin">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-medium text-amber-800">{I.openSum}</p>
          <p className="text-2xl font-semibold tabular-nums text-amber-900" data-testid="sum-open">
            {eur.format(sums.open.amount)}
          </p>
          <p className="text-xs text-amber-800">{fmt(I.count, { n: sums.open.count })}</p>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50 p-3">
          <p className="text-xs font-medium text-green-800">{I.paidSum}</p>
          <p className="text-2xl font-semibold tabular-nums text-green-900" data-testid="sum-paid">
            {eur.format(sums.paid.amount)}
          </p>
          <p className="text-xs text-green-800">{fmt(I.count, { n: sums.paid.count })}</p>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(["open", "paid", "all"] as const).map((f) => (
          <Link
            key={f}
            href={href(f)}
            aria-current={status === f ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1 text-sm", status === f ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white hover:bg-stone-50")}
            data-testid={`inv-filter-${f}`}
          >
            {I.filter[f]}
          </Link>
        ))}
        <form className="ml-auto flex shrink-0 items-center gap-2">
          <input type="hidden" name="f" value={status} />
          <select name="user" defaultValue={sp.user ?? ""} aria-label={I.operator} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm">
            <option value="">{I.allOperators}</option>
            {operators.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <Input name="q" defaultValue={sp.q ?? ""} placeholder={I.search} aria-label={I.search} className="w-64" />
          <Button type="submit" variant="outline">
            {I.apply}
          </Button>
        </form>
      </div>

      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm" data-testid="admin-invoices">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2">{I.number}</th>
              <th className="px-2">{I.date}</th>
              <th className="px-2">{I.customer}</th>
              <th className="px-2">{I.items}</th>
              <th className="px-2 text-right">{I.amount}</th>
              <th className="px-2">{I.operator}</th>
              <th className="px-2">{I.sent}</th>
              <th className="px-2">{I.payment}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-stone-400">
                  {I.empty}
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
                <td className="whitespace-nowrap px-2">{day.format(r.issuedAt)}</td>
                <td className="px-2">
                  {r.contact && !r.contact.deletedAt ? (
                    <Link href={`/agent/leads?q=${r.contact.customerNo}&open=${r.contact.id}`} className="hover:underline">
                      <span className="mr-1 font-mono text-xs text-stone-500">#{r.contact.customerNo}</span>
                      {contactName(r.contact)}
                    </Link>
                  ) : (
                    <span className="text-stone-400">{I.deleted}</span>
                  )}
                  {r.contact && <span className="block text-xs text-stone-500">{t.leadStatus[r.contact.leadStatus]}</span>}
                </td>
                <td className="max-w-[16rem] truncate px-2" title={r.description}>
                  {r.description}
                </td>
                <td className="whitespace-nowrap px-2 text-right font-medium tabular-nums">{eur.format(Number(r.grossAmount))}</td>
                <td className="whitespace-nowrap px-2">{r.user?.name ?? "—"}</td>
                <td className="px-2 text-xs">
                  {r.sent ? (
                    <span className={r.sent.delivery === "SIMULATED" ? "text-orange-700" : "text-stone-700"} data-testid="sent-info">
                      {r.sent.delivery === "SIMULATED" ? "🧪 " : "✉ "}
                      {dt.format(r.sent.at)}
                    </span>
                  ) : (
                    <span className="text-stone-400">{I.notSent}</span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  {r.paidAt ? (
                    <span className="text-xs text-green-700" data-testid="paid-info">
                      ✓ {fmt(I.paidOn, { date: dt.format(r.paidAt), by: r.paidBy?.name ?? "—" })}
                    </span>
                  ) : isAdmin ? (
                    <ConfirmPaymentButton
                      invoiceId={r.id}
                      question={t.payments.question.replace("{number}", r.number).replace("{amount}", eur.format(Number(r.grossAmount)))}
                      labels={{ ...t.payments, confirm: I.markPaid }}
                    />
                  ) : (
                    <span className="text-xs text-amber-700">{t.payments.open}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
