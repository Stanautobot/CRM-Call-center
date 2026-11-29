import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { CARRIERS } from "@/config/messages";

/**
 * Versand nach bestätigter Zahlung (Administrator): Sendungsnummer → „Versandt“ (in Zustellung), danach „Zugestellt“.
 * Stand wird am Kontakt gespiegelt (Contact.orderStage), damit der Operator in „Bestellung“ Bezahlt/Versandt/Zugestellt sieht.
 */
type Tx = Prisma.TransactionClient;
export type ShipError = "NOT_FOUND" | "NOT_PAID" | "INVALID";
export type ShipResult = { ok: true; orderNumber: string } | { ok: false; error: ShipError };

const SHIPPABLE: OrderStatus[] = ["PAID", "SHIPPED", "DELIVERED"];

export function normalizeCarrier(input?: string | null) {
  const v = input?.trim();
  if (!v) return null;
  return CARRIERS.find((c) => c.toLowerCase() === v.toLowerCase()) ?? v.slice(0, 40);
}

async function mirror(tx: Tx, contactId: string | null, stage: OrderStatus) {
  if (!contactId) return;
  await tx.contact.updateMany({ where: { id: contactId, leadStatus: "WON" }, data: { orderStage: stage } });
}

/** Sendungsnummer eintragen/ändern → Bestellung „versandt“. */
export async function setTracking(adminId: string, orderId: string, input: { trackingNumber: string; carrier?: string | null }, now: Date = new Date()): Promise<ShipResult> {
  const trackingNumber = input.trackingNumber.trim().replace(/\s+/g, "");
  if (!/^[A-Za-z0-9-]{4,40}$/.test(trackingNumber)) return { ok: false, error: "INVALID" };
  const o = await prisma.order.findUnique({ where: { id: orderId } });
  if (!o) return { ok: false, error: "NOT_FOUND" };
  if (!SHIPPABLE.includes(o.status)) return { ok: false, error: "NOT_PAID" };
  const carrier = normalizeCarrier(input.carrier);
  await prisma.$transaction(async (tx) => {
    const stage: OrderStatus = o.status === "DELIVERED" ? "DELIVERED" : "SHIPPED";
    await tx.order.update({ where: { id: o.id }, data: { trackingNumber, carrier, status: stage, shippedAt: o.shippedAt ?? now } });
    if (o.contactId) {
      await tx.activity.create({
        data: { contactId: o.contactId, userId: adminId, type: "SHIPMENT", data: { orderNumber: o.number, trackingNumber, carrier, stage }, createdAt: now },
      });
      await tx.contact.update({ where: { id: o.contactId }, data: { lastActionAt: now } });
    }
    await mirror(tx, o.contactId, stage);
  });
  await audit({ userId: adminId, action: "order_shipped", entityType: "Order", entityId: o.id, meta: { trackingNumber, carrier } });
  return { ok: true, orderNumber: o.number };
}

/** Bestellung „zugestellt“. */
export async function markDelivered(adminId: string, orderId: string, now: Date = new Date()): Promise<ShipResult> {
  const o = await prisma.order.findUnique({ where: { id: orderId } });
  if (!o) return { ok: false, error: "NOT_FOUND" };
  if (!SHIPPABLE.includes(o.status)) return { ok: false, error: "NOT_PAID" };
  if (o.status === "DELIVERED") return { ok: true, orderNumber: o.number };
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: o.id }, data: { status: "DELIVERED", deliveredAt: now, shippedAt: o.shippedAt ?? now } });
    if (o.contactId) {
      await tx.activity.create({
        data: { contactId: o.contactId, userId: adminId, type: "SHIPMENT", data: { orderNumber: o.number, trackingNumber: o.trackingNumber, carrier: o.carrier, stage: "DELIVERED" }, createdAt: now },
      });
    }
    await mirror(tx, o.contactId, "DELIVERED");
  });
  await audit({ userId: adminId, action: "order_delivered", entityType: "Order", entityId: o.id });
  return { ok: true, orderNumber: o.number };
}

export type TrackingRow = { ref: string; trackingNumber: string; carrier?: string; delivered?: boolean };
export type TrackingMatch = TrackingRow & { line: number; orderId?: string; orderNumber?: string; customer?: string; error?: ShipError | "NO_MATCH" };

const DELIVERED_WORDS = /^(zugestellt|delivered|доставлен[оа]?|ja|yes|1|x)$/i;

/**
 * Liste des Lieferanten (CSV/Excel/eingefügter Text): Spalten Referenz (Bestellnr., Rechnungsnr. oder Kundennr.),
 * Sendungsnummer, optional Versanddienst und Status („zugestellt“). Kopfzeile wird erkannt.
 */
export function rowsFromSheet(headers: string[], rows: string[][]): TrackingRow[] {
  const h = headers.map((x) => x.trim().toLowerCase());
  const find = (re: RegExp) => h.findIndex((x) => re.test(x));
  let iRef = find(/bestell|order|rechnung|invoice|kunde|customer|ref|заказ|сч[её]т|клиент/);
  let iTrk = find(/sendung|track|трек|paket|parcel/);
  let iCar = find(/dienst|carrier|versand|служб|перевоз/);
  let iSt = find(/status|zugestellt|delivered|статус/);
  let data = rows;
  if (iRef < 0 || iTrk < 0) {
    // keine erkennbare Kopfzeile: Spalten 1 = Referenz, 2 = Sendungsnr., 3 = Dienst, 4 = Status; Kopf ist erste Datenzeile
    data = [headers, ...rows];
    [iRef, iTrk, iCar, iSt] = [0, 1, 2, 3];
  }
  return data
    .map((r) => ({ ref: (r[iRef] ?? "").trim(), trackingNumber: (r[iTrk] ?? "").trim(), carrier: iCar >= 0 ? (r[iCar] ?? "").trim() || undefined : undefined, delivered: iSt >= 0 ? DELIVERED_WORDS.test((r[iSt] ?? "").trim()) : false }))
    .filter((r) => r.ref || r.trackingNumber);
}

/** Zeilen den bezahlten Bestellungen zuordnen (Vorschau, ändert nichts). */
export async function matchTracking(rows: TrackingRow[]): Promise<TrackingMatch[]> {
  const out: TrackingMatch[] = [];
  for (const [i, r] of rows.entries()) {
    const ref = r.ref.replace(/^#/, "").trim();
    let order = ref ? await prisma.order.findUnique({ where: { number: ref }, include: { contact: true } }) : null;
    if (!order && /^\d{10,}$/.test(ref)) {
      const inv = await prisma.invoice.findUnique({ where: { number: ref }, include: { order: { include: { contact: true } } } });
      order = inv?.order ?? null;
    }
    if (!order && /^\d{1,7}$/.test(ref)) {
      // Kundennummer → neueste bezahlte, noch nicht versendete Bestellung
      order = await prisma.order.findFirst({ where: { contact: { customerNo: Number(ref) }, status: "PAID" }, orderBy: { orderedAt: "desc" }, include: { contact: true } });
    }
    const m: TrackingMatch = { ...r, line: i + 1 };
    if (!order) m.error = "NO_MATCH";
    else {
      m.orderId = order.id;
      m.orderNumber = order.number;
      m.customer = order.contact ? `#${order.contact.customerNo} ${[order.contact.firstName, order.contact.lastName].filter(Boolean).join(" ")}` : undefined;
      if (!SHIPPABLE.includes(order.status)) m.error = "NOT_PAID";
      else if (!/^[A-Za-z0-9-]{4,40}$/.test(r.trackingNumber.replace(/\s+/g, ""))) m.error = "INVALID";
    }
    out.push(m);
  }
  return out;
}

/** Zugeordnete Zeilen übernehmen: Sendungsnummer → „versandt“, Status „zugestellt“ → zusätzlich „zugestellt“. */
export async function applyTracking(adminId: string, rows: TrackingRow[], now: Date = new Date()) {
  const matches = await matchTracking(rows);
  let shipped = 0;
  let delivered = 0;
  for (const m of matches) {
    if (m.error || !m.orderId) continue;
    const r = await setTracking(adminId, m.orderId, { trackingNumber: m.trackingNumber, carrier: m.carrier }, now);
    if (r.ok) shipped++;
    if (r.ok && m.delivered && (await markDelivered(adminId, m.orderId, now)).ok) delivered++;
  }
  return { matches, shipped, delivered, skipped: matches.filter((m) => m.error).length };
}

export type ShipmentStage = "PAID" | "SHIPPED" | "DELIVERED" | "all";

/** Administrator, Reiter „Versand“: bezahlte Bestellungen mit Versandstand. */
export async function listShipments(stage: ShipmentStage = "PAID", q?: string | null) {
  const term = q?.trim();
  const where: Prisma.OrderWhereInput = {
    status: stage === "all" ? { in: SHIPPABLE } : stage,
    contact: { deletedAt: null },
    invoices: { some: { paidAt: { not: null } } }, // nur vom Administrator als bezahlt bestätigte Bestellungen
    ...(term
      ? {
          OR: [
            { number: { contains: term } },
            { trackingNumber: { contains: term } },
            { contact: { OR: [{ lastName: { contains: term, mode: "insensitive" } }, { firstName: { contains: term, mode: "insensitive" } }] } },
            ...(/^#?\d{5}$/.test(term) ? [{ contact: { customerNo: Number(term.replace("#", "")) } }] : []),
          ],
        }
      : {}),
  };
  const [rows, counts] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { orderedAt: "desc" },
      take: 300,
      include: {
        contact: { select: { id: true, customerNo: true, firstName: true, lastName: true, email: true, whatsapp: true, owner: { select: { name: true } }, phones: { select: { e164: true }, take: 1 } } },
        invoices: { select: { number: true, paidAt: true }, take: 1 },
      },
    }),
    prisma.order.groupBy({ by: ["status"], where: { status: { in: SHIPPABLE }, contact: { deletedAt: null }, invoices: { some: { paidAt: { not: null } } } }, _count: true }),
  ]);
  const count = Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<OrderStatus, number>>;
  return { rows, count };
}
