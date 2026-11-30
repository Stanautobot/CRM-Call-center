import { applyOutcomeToCampaign } from "@/modules/campaigns/queue";
import type { Disposition, LeadStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";

type Tx = Prisma.TransactionClient;

/** Startseite: Kacheln (Reihenfolge wie im Entwurf), „Bestellung“ (WON) zuletzt und grün. */
export const LEAD_BUCKETS: LeadStatus[] = ["NEW", "NO_ANSWER", "CALLBACK", "EMAIL_SENT", "OFFER_SENT", "INVOICE_SENT", "WON"];

/** Verkaufszyklus in Reihenfolge (Filterleiste, Dropdown, Kacheln): „Bestellung“ zuletzt. „Termin“ = CALLBACK (mit Datum/Uhrzeit). Kein „Interessiert“: Interessierte bekommen ein Angebot oder eine Rechnung. */
export const LEAD_PIPELINE: LeadStatus[] = ["NEW", "NO_ANSWER", "CALLBACK", "EMAIL_SENT", "OFFER_SENT", "INVOICE_SENT", "WON"];
/** Ausgeschieden — eigene Gruppe */
export const LEAD_CLOSED: LeadStatus[] = ["NOT_INTERESTED", "WRONG_NUMBER", "DO_NOT_CALL"];

/** Auswahl im Dropdown (manuell setzbar). NEW ist nur Ausgangszustand; „Bestellung“ nur Administrator. */
export const MANUAL_STATUSES: LeadStatus[] = [...LEAD_PIPELINE.filter((s) => s !== "NEW"), ...LEAD_CLOSED];

/** Anzeige-Reihenfolge aller Status (Filter, Statistik). */
export const STATUS_ORDER: LeadStatus[] = [...LEAD_PIPELINE, ...LEAD_CLOSED];

/** Anrufergebnis → Lead-Status. null = Status bleibt (z. B. Support-Anruf). */
export function leadStatusForDisposition(d: Disposition): LeadStatus | null {
  switch (d) {
    case "NO_ANSWER":
    case "BUSY":
    case "VOICEMAIL":
      return "NO_ANSWER";
    case "CALLBACK":
      return "CALLBACK";
    case "NOT_INTERESTED":
      return "NOT_INTERESTED";
    case "WRONG_NUMBER":
      return "WRONG_NUMBER";
    case "DO_NOT_CALL":
      return "DO_NOT_CALL";
    case "SUCCESS":
      return "WON";
    default:
      return null; // RESOLVED, ESCALATED: Support, kein Vertriebsstatus
  }
}

/** Lead-Status aus der Tabelle → Anrufergebnis (wenn der Agent gerade mit diesem Lead telefoniert). */
export function dispositionForLeadStatus(s: LeadStatus): Disposition {
  switch (s) {
    case "NO_ANSWER":
      return "NO_ANSWER";
    case "CALLBACK":
      return "CALLBACK";
    case "WON":
      return "SUCCESS";
    case "NOT_INTERESTED":
      return "NOT_INTERESTED";
    case "WRONG_NUMBER":
      return "WRONG_NUMBER";
    case "DO_NOT_CALL":
      return "DO_NOT_CALL";
    default:
      return "CONNECTED"; // Termin, Angebot, E-Mail, In Bearbeitung
  }
}

/** Offene Rückruf-Erinnerungen eines Kontakts erledigen (veraltet, sobald sich der Status ändert oder ein neuer Rückruf kommt). */
export async function closeOpenCallbacks(tx: Tx, contactId: string, now: Date) {
  await tx.task.updateMany({ where: { contactId, type: "CALLBACK", status: "OPEN" }, data: { status: "DONE", doneAt: now } });
}

/** Statuswechsel mit Eintrag in der Kundenhistorie (eine Stelle für alle Wege: manuell, Anruf, E-Mail). */
export async function changeLeadStatusTx(
  tx: Tx,
  userId: string | null,
  c: { id: string; leadStatus: LeadStatus },
  to: LeadStatus,
  now: Date,
  via: "manual" | "call" | "email" | "payment",
) {
  await tx.contact.update({
    where: { id: c.id },
    // Stand der Bestellung: beim Wechsel zu „Bestellung“ „bezahlt“ (falls noch keiner), beim Verlassen leer
    data: { leadStatus: to, leadStatusAt: now, lastActionAt: now, ...(to === "WON" ? {} : { orderStage: null }) },
  });
  if (to === "WON") await tx.contact.updateMany({ where: { id: c.id, orderStage: null }, data: { orderStage: "PAID" } });
  // Rückruf-Erinnerung ist erledigt, sobald der Lead einen anderen Status bekommt
  if (to !== "CALLBACK") await closeOpenCallbacks(tx, c.id, now);
  if (c.leadStatus !== to) {
    await tx.activity.create({ data: { contactId: c.id, userId, type: "STATUS_CHANGE", data: { from: c.leadStatus, to, via }, createdAt: now } });
  }
}

export type LeadError = "NOT_FOUND" | "INVALID" | "DO_NOT_CALL" | "NO_CONSENT";

/** Manuelle Änderung im Dropdown. DO_NOT_CALL → Sperrliste, CALLBACK → Rückruf-Aufgabe. */
export async function setLeadStatus(
  userId: string,
  contactId: string,
  status: LeadStatus,
  opts: { callbackAt?: Date | null; now?: Date } = {},
): Promise<{ ok: true } | { ok: false; error: LeadError }> {
  if (!MANUAL_STATUSES.includes(status)) return { ok: false, error: "INVALID" };
  const now = opts.now ?? new Date();
  const c = await prisma.contact.findFirst({ where: { id: contactId, deletedAt: null }, include: { phones: true } });
  if (!c) return { ok: false, error: "NOT_FOUND" };

  await prisma.$transaction(async (tx) => {
    await changeLeadStatusTx(tx, userId, c, status, now, "manual");
    // Kampagnen-Modus: Status = Ergebnis für den reservierten Eintrag
    await applyOutcomeToCampaign(tx, { agentId: userId, contactId: c.id }, dispositionForLeadStatus(status), now, opts.callbackAt);
    if (status === "DO_NOT_CALL") {
      for (const p of c.phones) {
        await tx.doNotCall.upsert({ where: { e164: p.e164 }, update: {}, create: { e164: p.e164, reason: "Lead-Status: Nicht mehr anrufen", createdBy: userId } });
      }
    }
    if (status === "CALLBACK") {
      await closeOpenCallbacks(tx, c.id, now); // neuer Termin ersetzt den alten
      await tx.task.create({
        data: {
          type: "CALLBACK",
          title: `Termin ${[c.firstName, c.lastName].filter(Boolean).join(" ")}`,
          dueAt: opts.callbackAt ?? new Date(now.getTime() + 24 * 3600_000),
          contactId: c.id,
          assigneeId: c.ownerId ?? userId,
          createdById: userId,
        },
      });
    }
  });
  await audit({ userId, action: "lead_status", entityType: "Contact", entityId: c.id, meta: { from: c.leadStatus, to: status } });
  return { ok: true };
}

export type LeadScope = { ownerId?: string | null };

export async function leadCounts(scope: LeadScope) {
  const rows = await prisma.contact.groupBy({
    by: ["leadStatus"],
    where: { deletedAt: null, ...(scope.ownerId ? { ownerId: scope.ownerId } : {}) },
    _count: true,
  });
  return Object.fromEntries(rows.map((r) => [r.leadStatus, r._count])) as Partial<Record<LeadStatus, number>>;
}

export const PAGE_SIZE = 50;

export const SORTS = ["name", "product", "discount", "status", "lastAction"] as const;
export type LeadSort = (typeof SORTS)[number];

export type LeadFilter = {
  status?: LeadStatus | null;
  q?: string;
  page?: number;
  productId?: string | null;
  discount?: number | null;
  sort?: LeadSort | null;
  dir?: "asc" | "desc" | null;
  /** nur in „Bestellung“: Bezahlt / Versandt / Zugestellt */
  stage?: "PAID" | "SHIPPED" | "DELIVERED" | null;
};

function orderBy(f: LeadFilter): Prisma.ContactOrderByWithRelationInput[] {
  const dir = f.dir === "desc" ? "desc" : "asc";
  switch (f.sort) {
    case "name":
      return [{ lastName: dir }, { firstName: dir }];
    case "product":
      return [{ product: { name: dir } }, { lastName: "asc" }];
    case "discount":
      return [{ discountPct: { sort: dir, nulls: "last" } }, { lastName: "asc" }];
    case "status":
      return [{ leadStatus: dir }, { lastName: "asc" }];
    case "lastAction":
      return [{ lastActionAt: { sort: dir, nulls: "last" } }];
    default:
      // Standard: neue Leads in Importreihenfolge, sonst zuletzt bearbeitete zuerst
      return f.status === "NEW" ? [{ createdAt: "asc" }] : [{ lastActionAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }];
  }
}

export async function listLeads(scope: LeadScope, filter: LeadFilter) {
  const q = filter.q?.trim();
  const digits = q?.replace(/\D/g, "") ?? "";
  const where: Prisma.ContactWhereInput = {
    deletedAt: null,
    ...(scope.ownerId ? { ownerId: scope.ownerId } : {}),
    ...(filter.status ? { leadStatus: filter.status } : {}),
    ...(filter.productId ? { productId: filter.productId === "none" ? null : filter.productId } : {}),
    ...(filter.discount != null ? { discountPct: filter.discount === 0 ? null : filter.discount } : {}),
    ...(filter.stage ? { orderStage: filter.stage } : {}),
    ...(q
      ? {
          OR: [
            { firstName: { contains: q, mode: "insensitive" } },
            { lastName: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { company: { name: { contains: q, mode: "insensitive" } } },
            ...(digits.length >= 3 ? [{ phones: { some: { e164: { contains: digits.replace(/^0+/, "") } } } }] : []),
            ...(/^#?\d{5}$/.test(q) ? [{ customerNo: Number(q.replace("#", "")) }] : []),
          ],
        }
      : {}),
  };
  const page = Math.max(1, filter.page ?? 1);
  const [total, rows] = await Promise.all([
    prisma.contact.count({ where }),
    prisma.contact.findMany({
      where,
      orderBy: orderBy(filter),
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        company: true,
        product: true,
        phones: { orderBy: { isPrimary: "desc" } },
        consents: true,
        owner: { select: { name: true } },
        leadCommentBy: { select: { name: true } },
        _count: { select: { offerItems: true } },
        invoices: { where: { paidAt: null }, orderBy: { issuedAt: "desc" }, select: { id: true, number: true, grossAmount: true } },
        orders: { where: { trackingNumber: { not: null } }, orderBy: { orderedAt: "desc" }, take: 1, select: { id: true, number: true, trackingNumber: true, carrier: true } },
        // nächster offener Rückruf (Anzeige „wann zurückrufen“)
        tasks: { where: { status: "OPEN", type: "CALLBACK" }, orderBy: { dueAt: "asc" }, take: 1, select: { dueAt: true } },
      },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), rows };
}

/** „Bestellung“ unterteilt nach Versandstand (Bezahlt / Versandt / Zugestellt). */
export async function orderStageCounts(scope: LeadScope) {
  const rows = await prisma.contact.groupBy({ by: ["orderStage"], where: { ...scope, deletedAt: null, leadStatus: "WON" }, _count: true });
  return Object.fromEntries(rows.filter((r) => r.orderStage).map((r) => [r.orderStage, r._count])) as Partial<Record<"PAID" | "SHIPPED" | "DELIVERED", number>>;
}
