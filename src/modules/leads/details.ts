import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { offerSummary } from "./offer-items";

export type HistoryItem = {
  id: string;
  at: string;
  kind: "CALL_STARTED" | "PAYMENT" | "SHIPMENT" | "TRACKING" | "OWNER_CHANGE" | "EMAIL" | "MAHNUNG" | "SMS" | "WHATSAPP" | "STATUS_CHANGE" | "COMMENT" | "PRODUCT_CHANGE" | "DISCOUNT_CHANGE" | "INVOICE";
  user: string | null;
  text: string | null; // Notiz, Betreff, Kommentar
  /** voller Text gesendeter Nachrichten (E-Mail, SMS, WhatsApp, Rechnung, Mahnung, Sendungsnummer) — aufklappbar in der Historie */
  message: string | null;
  data: Record<string, unknown>;
};

/** Daten für die aufklappbare Kundenkarte unter der Tabellenzeile. */
export async function leadDetails(contactId: string, viewerId: string) {
  const c = await prisma.contact.findFirst({
    where: { id: contactId, deletedAt: null },
    include: {
      phones: { orderBy: { isPrimary: "desc" } },
      orders: { orderBy: { orderedAt: "desc" } },
      consents: { orderBy: { grantedAt: "desc" } },
      invoices: { where: { paidAt: null }, orderBy: { issuedAt: "desc" }, select: { id: true, number: true, issuedAt: true, grossAmount: true } },
      activities: { orderBy: { createdAt: "desc" }, take: 200, include: { user: { select: { name: true } } } },
      leadCommentBy: { select: { name: true } },
      company: { select: { name: true } },
    },
  });
  if (!c) return null;
  await audit({ userId: viewerId, action: "view", entityType: "Contact", entityId: c.id, meta: { via: "lead-table" } });

  const history: HistoryItem[] = [
    ...c.activities.map((a) => ({
      id: a.id,
      at: a.createdAt.toISOString(),
      kind: a.type as HistoryItem["kind"],
      user: a.user?.name ?? null,
      text: a.subject ?? a.body,
      message: a.subject && a.body ? a.body : null,
      data: { ...((a.data as object) ?? {}), delivery: a.delivery, provider: a.provider },
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return {
    id: c.id,
    offer: await offerSummary(c.id),
    /** aktueller Kurzkommentar (wie in der Tabelle) mit Zeit und Autor; frühere Kommentare aus der Historie */
    comment: c.leadComment ? { text: c.leadComment, at: c.leadCommentAt?.toISOString() ?? null, by: c.leadCommentBy?.name ?? null } : null,
    previousComments: c.activities
      .filter((a) => a.type === "COMMENT" && a.body && a.body !== c.leadComment)
      .slice(0, 5)
      .map((a) => ({ id: a.id, text: a.body!, at: a.createdAt.toISOString(), by: a.user?.name ?? null })),
    consents: c.consents.map((x) => ({ type: x.type, status: x.status, source: x.source, at: (x.grantedAt ?? x.createdAt).toISOString() })),
    openInvoices: c.invoices.map((i) => ({ id: i.id, number: i.number, issuedAt: i.issuedAt.toISOString(), gross: Number(i.grossAmount) })),
    /** alles Weitere aus Importdatei / Formular: Notiz, Herkunft, nicht zugeordnete Spalten */
    fileData: {
      source: c.source,
      sourceRef: c.sourceRef,
      notes: c.notes,
      extra: (Array.isArray(c.importData) ? (c.importData as { label?: unknown; value?: unknown; file?: unknown }[]) : [])
        .filter((e) => e && typeof e.label === "string" && typeof e.value === "string")
        .map((e) => ({ label: String(e.label), value: String(e.value), file: typeof e.file === "string" ? e.file : null })),
    },
    personal: { company: c.company?.name ?? null, regularSince: c.isRegular ? (c.regularSince ?? c.createdAt).toISOString() : null, customerNo: c.customerNo, firstName: c.firstName, lastName: c.lastName, street: c.street, zip: c.zip, city: c.city, country: c.country },
    contact: {
      phone: c.phones[0]?.e164 ?? null,
      phone2: c.phones[1]?.e164 ?? null,
      email: c.email,
      whatsapp: c.whatsapp ?? null,
    },
    orders: c.orders.map((o) => ({
      id: o.id,
      number: o.number,
      orderedAt: o.orderedAt.toISOString(),
      product: o.quantity > 1 ? `${o.quantity} × ${o.productName}` : o.productName,
      amount: Number(o.amount),
      discountPct: o.discountPct,
      status: o.status,
      paymentMethod: o.paymentMethod,
    })),
    history,
  };
}

export type LeadDetails = NonNullable<Awaited<ReturnType<typeof leadDetails>>>;
