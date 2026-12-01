import Link from "next/link";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AgentHeader } from "@/components/leads/agent-header";
import { DeliveredButton, SendTrackingButtons, TrackingEditor, TrackingImport } from "@/components/leads/shipping-controls";
import { agentContext } from "@/modules/leads/agent-context";
import { listShipments, type ShipmentStage } from "@/modules/orders/shipping";
import { contactName } from "@/modules/contacts/search";
import { CARRIERS } from "@/config/messages";
import { cn } from "@/lib/cn";

type SP = { stage?: string; q?: string };

/**
 * Reiter „Versand“ (Administrator; Supervisor sieht nur): bezahlte Bestellungen.
 * Sendungsnummer eintragen (einzeln oder Liste des Lieferanten) → Lead beim Operator „Versandt“; „Zugestellt“; Sendungsnummer an den Kunden.
 */
export default async function ShippingTab({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireRole("SUPERVISOR", "ADMIN");
  const { t, locale } = await getDictionary();
  const sp = await searchParams;
  const ctx = await agentContext(user);
  const stage: ShipmentStage = sp.stage === "SHIPPED" || sp.stage === "DELIVERED" || sp.stage === "all" ? sp.stage : "PAID";
  const { rows, count } = await listShipments(stage, sp.q);
  const S = t.shipping;
  const isAdmin = user.role === "ADMIN";
  const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "Europe/Berlin" });
  const tabs: [ShipmentStage, string, number | undefined][] = [
    ["PAID", S.toShip, count.PAID],
    ["SHIPPED", S.shipped, count.SHIPPED],
    ["DELIVERED", S.delivered, count.DELIVERED],
    ["all", S.all, (count.PAID ?? 0) + (count.SHIPPED ?? 0) + (count.DELIVERED ?? 0)],
  ];
  const dialogLabels = { ...t.dialog, orderStatus: t.orderStatus };

  return (
    <AppShell user={user}>
      <AgentHeader t={t} role={user.role} name={ctx.me.name} status={ctx.me.status} active="shipping" />
      {isAdmin && <TrackingImport labels={S} />}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {tabs.map(([k, label, n]) => (
          <Link
            key={k}
            href={`/agent/shipping?stage=${k}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}
            aria-current={stage === k ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1 text-sm", stage === k ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white hover:bg-stone-50")}
            data-testid={`ship-filter-${k}`}
          >
            {label} <span className="tabular-nums opacity-70">{n ?? 0}</span>
          </Link>
        ))}
        <form className="ml-auto flex shrink-0 items-center gap-2">
          <input type="hidden" name="stage" value={stage} />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder={S.search} aria-label={S.search} className="w-64" />
          <Button type="submit" variant="outline">
            🔍 {t.pool.searchButton}
          </Button>
        </form>
      </div>

      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm" data-testid="shipments">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2">{S.order}</th>
              <th className="px-2">{S.customer}</th>
              <th className="px-2">{S.items}</th>
              <th className="px-2 text-right">{S.amount}</th>
              <th className="px-2">{S.tracking}</th>
              <th className="px-2">{S.stage}</th>
              <th className="px-2">{S.sendToCustomer}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-stone-400">
                  {S.empty}
                </td>
              </tr>
            )}
            {rows.map((o) => (
              <tr key={o.id} data-order={o.number} data-stage={o.status}>
                <td className="px-3 py-2">
                  <span className="block font-mono">{o.number}</span>
                  <span className="text-xs text-stone-500">
                    {S.paidOn} {o.invoices[0]?.paidAt ? day.format(o.invoices[0].paidAt) : day.format(o.orderedAt)}
                  </span>
                </td>
                <td className="px-2">
                  {o.contact && (
                    <>
                      <Link href={`/agent/leads?q=${o.contact.customerNo}&open=${o.contact.id}`} className="hover:underline">
                        <span className="mr-1 font-mono text-xs text-stone-500">#{o.contact.customerNo}</span>
                        {contactName(o.contact)}
                      </Link>
                      <span className="block text-xs text-stone-500">👤 {o.contact.owner?.name ?? "—"}</span>
                    </>
                  )}
                </td>
                <td className="max-w-[14rem] truncate px-2" title={o.productName}>
                  {o.quantity > 1 ? `${o.quantity} × ` : ""}
                  {o.productName}
                </td>
                <td className="whitespace-nowrap px-2 text-right tabular-nums">{eur.format(Number(o.amount))}</td>
                <td className="px-2 py-1.5">
                  {isAdmin && o.status !== "DELIVERED" ? (
                    <TrackingEditor orderId={o.id} number={o.trackingNumber} carrier={o.carrier} carriers={CARRIERS} labels={S} />
                  ) : o.trackingNumber ? (
                    <span className="font-mono text-xs" data-testid="tracking-shown">
                      {o.carrier} {o.trackingNumber}
                    </span>
                  ) : (
                    <span className="text-xs text-stone-400">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2">
                  <span className={cn("text-xs font-medium", o.status === "DELIVERED" ? "text-green-700" : o.status === "SHIPPED" ? "text-orange-700" : "text-stone-600")}>
                    {o.status === "DELIVERED" ? `✓ ${S.delivered}` : o.status === "SHIPPED" ? `📦 ${S.shipped}` : `💶 ${S.toShip}`}
                  </span>
                  {isAdmin && o.status === "SHIPPED" && (
                    <span className="ml-2">
                      <DeliveredButton orderId={o.id} labels={S} />
                    </span>
                  )}
                </td>
                <td className="px-2">
                  {o.contact && o.trackingNumber ? (
                    <SendTrackingButtons
                      contactId={o.contact.id}
                      hasEmail={!!o.contact.email}
                      hasPhone={!!(o.contact.whatsapp ?? o.contact.phones[0])}
                      labels={t.lead.act}
                      dialogLabels={dialogLabels}
                    />
                  ) : (
                    <span className="text-xs text-stone-400">—</span>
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
