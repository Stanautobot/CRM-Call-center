import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { retentionConfig } from "@/config/retention";

export const ANON_NUMBER = "anonymisiert";

/** Auskunft (Art. 15 DSGVO): alle gespeicherten Daten zu einem Kontakt als JSON. */
export async function exportContact(contactId: string, userId: string) {
  const c = await prisma.contact.findUnique({
    where: { id: contactId },
    include: {
      company: true,
      phones: true,
      consents: true,
      calls: { include: { agent: { select: { name: true } } }, orderBy: { startedAt: "asc" } },
      tickets: { include: { events: { include: { user: { select: { name: true } } } } } },
      tasks: true,
      deals: true,
      campaignEntries: { include: { campaign: { select: { name: true } } } },
      owner: { select: { name: true } },
      product: { select: { name: true } },
      orders: { orderBy: { orderedAt: "asc" } },
      offerItems: { orderBy: { position: "asc" } },
      invoices: { orderBy: { issuedAt: "asc" } },
      activities: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (!c) return null;
  const dnc = await prisma.doNotCall.findMany({ where: { e164: { in: c.phones.map((p) => p.e164) } } });
  await audit({ userId, action: "export", entityType: "Contact", entityId: contactId });
  return {
    exportedAt: new Date().toISOString(),
    purpose: "Auskunft nach Art. 15 DSGVO",
    contact: {
      customerNo: c.customerNo,
      firstName: c.firstName,
      lastName: c.lastName,
      email: c.email,
      language: c.locale,
      source: c.source,
      sourceRef: c.sourceRef,
      notes: c.notes,
      company: c.company?.name ?? null,
      owner: c.owner?.name ?? null,
      address: { street: c.street, zip: c.zip, city: c.city, country: c.country },
      whatsapp: c.whatsapp,
      leadStatus: c.leadStatus,
      product: c.product?.name ?? null,
      discountPct: c.discountPct,
      leadComment: c.leadComment,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    },
    phones: c.phones.map((p) => ({ number: p.e164, label: p.label })),
    consents: c.consents.map((x) => ({ type: x.type, status: x.status, source: x.source, proof: x.proof, grantedAt: x.grantedAt, revokedAt: x.revokedAt })),
    doNotCall: dnc.map((d) => ({ number: d.e164, reason: d.reason, since: d.createdAt })),
    calls: c.calls.map((x) => ({
      at: x.startedAt,
      direction: x.direction,
      number: x.e164,
      agent: x.agent?.name ?? null,
      durationSec: x.durationSec,
      result: x.disposition,
      note: x.note,
    })),
    tickets: c.tickets.map((t) => ({
      number: t.number,
      subject: t.subject,
      description: t.description,
      status: t.status,
      createdAt: t.createdAt,
      history: t.events.map((e) => ({ at: e.createdAt, by: e.user?.name ?? null, type: e.type, data: e.data })),
    })),
    tasks: c.tasks.map((t) => ({ title: t.title, dueAt: t.dueAt, status: t.status })),
    deals: c.deals.map((d) => ({ title: d.title, stage: d.stage, amount: d.amount?.toString() ?? null })),
    campaigns: c.campaignEntries.map((e) => ({ campaign: e.campaign.name, status: e.status, attempts: e.attempts })),
    orders: c.orders.map((o) => ({ number: o.number, date: o.orderedAt, product: o.productName, amount: o.amount.toString(), discountPct: o.discountPct, status: o.status, payment: o.paymentMethod })),
    invoices: c.invoices.map((i) => ({ number: i.number, date: i.issuedAt, description: i.description, gross: i.grossAmount.toString(), net: i.netAmount.toString(), vat: i.vatAmount.toString() })),
    offer: c.offerItems.map((i) => ({ product: i.productName, quantity: i.quantity, unitPrice: i.unitPrice.toString(), discountPct: i.discountPct })),
    history: c.activities.map((a) => ({ at: a.createdAt, type: a.type, by: a.user?.name ?? null, delivery: a.delivery, subject: a.subject, text: a.body, data: a.data })),
  };
}

/**
 * Löschung (Art. 17 DSGVO). Kontakt, Nummern, Einwilligungen, Kundenhistorie (Nachrichten, Kommentare), Aufgaben, Deals
 * und Kampagneneinträge werden gelöscht; Anrufe und Tickets bleiben anonymisiert für die Statistik erhalten.
 * Bestellungen bleiben ohne Personenbezug erhalten (handels-/steuerrechtliche Aufbewahrungspflicht, contactId → null).
 * Rechnungen bleiben unverändert inkl. Empfänger (gesetzliche Aufbewahrungspflicht 10 Jahre, Art. 17 Abs. 3 lit. b DSGVO),
 * werden aber vom gelöschten Kontakt getrennt.
 * keepDoNotCall: Nummern bleiben auf der Sperrliste, damit der Mensch nicht erneut angerufen wird (Art. 17 Abs. 3).
 */
export async function eraseContact(contactId: string, userId: string | null, opts: { keepDoNotCall: boolean } = { keepDoNotCall: true }) {
  const c = await prisma.contact.findUnique({ where: { id: contactId }, include: { phones: true, tickets: { select: { id: true } } } });
  if (!c) return { ok: false as const, error: "NOT_FOUND" as const };
  const numbers = c.phones.map((p) => p.e164);
  const ticketIds = c.tickets.map((t) => t.id);

  const counts = await prisma.$transaction(async (tx) => {
    const calls = await tx.call.updateMany({ where: { OR: [{ contactId }, { e164: { in: numbers } }] }, data: { contactId: null, e164: ANON_NUMBER, note: null } });
    const tickets = await tx.ticket.count({ where: { id: { in: ticketIds } } });
    for (const t of await tx.ticket.findMany({ where: { id: { in: ticketIds } }, select: { id: true, number: true } })) {
      await tx.ticket.update({ where: { id: t.id }, data: { contactId: null, subject: `Anonymisiert (#${t.number})`, description: null } });
    }
    await tx.ticketEvent.updateMany({
      where: { ticketId: { in: ticketIds }, type: { in: ["comment", "escalated", "email_prepared"] } },
      data: { data: { redacted: true } },
    });
    await tx.task.deleteMany({ where: { contactId } });
    await tx.deal.deleteMany({ where: { contactId } });
    await tx.campaignEntry.deleteMany({ where: { contactId } });
    await tx.activity.deleteMany({ where: { contactId } });
    await tx.order.updateMany({ where: { contactId }, data: { contactId: null } });
    await tx.invoice.updateMany({ where: { contactId }, data: { contactId: null } });
    if (!opts.keepDoNotCall) await tx.doNotCall.deleteMany({ where: { e164: { in: numbers } } });
    await tx.contact.delete({ where: { id: contactId } }); // Phones + Consents per Cascade
    if (c.companyId && (await tx.contact.count({ where: { companyId: c.companyId } })) === 0) {
      await tx.company.delete({ where: { id: c.companyId } });
    }
    return { calls: calls.count, tickets };
  });

  await audit({ userId, action: "erase", entityType: "Contact", entityId: contactId, meta: { ...counts, keepDoNotCall: opts.keepDoNotCall } });
  return { ok: true as const, data: counts };
}

const monthsAgo = (now: Date, m: number) => {
  const d = new Date(now);
  d.setMonth(d.getMonth() - m);
  return d;
};

/** Fristen anwenden (täglich per Cron). */
export async function applyRetention(now: Date = new Date(), cfg = retentionConfig()) {
  const callsBefore = monthsAgo(now, cfg.callsMonths);
  const inactiveBefore = monthsAgo(now, cfg.inactiveContactMonths);

  const calls = await prisma.call.updateMany({
    where: { startedAt: { lt: callsBefore }, e164: { not: ANON_NUMBER } },
    data: { e164: ANON_NUMBER, note: null, contactId: null },
  });
  const audits = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: monthsAgo(now, cfg.auditMonths) } } });
  const statusLogs = await prisma.agentStatusLog.deleteMany({ where: { endedAt: { lt: monthsAgo(now, cfg.statusLogMonths) } } });

  const inactive = await prisma.contact.findMany({
    where: {
      updatedAt: { lt: inactiveBefore },
      calls: { none: { startedAt: { gte: inactiveBefore } } },
      tickets: { none: { updatedAt: { gte: inactiveBefore } } },
      deals: { none: { updatedAt: { gte: inactiveBefore } } },
      tasks: { none: { createdAt: { gte: inactiveBefore } } },
    },
    select: { id: true },
  });
  for (const c of inactive) await eraseContact(c.id, null, { keepDoNotCall: true });

  const result = { anonymizedCalls: calls.count, deletedAuditLogs: audits.count, deletedStatusLogs: statusLogs.count, erasedContacts: inactive.length };
  await audit({ action: "retention", entityType: "System", meta: result });
  return result;
}
