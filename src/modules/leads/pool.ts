import type { ContactSource, Locale, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";
import { reassignLead } from "./assign";

/**
 * Administrator: neue Leads je Herkunft verteilen.
 * operator = Excel-Import, manuell, Partner, eingehender Anruf · email = per E-Mail · website = Formular der Webseite.
 */
export const POOLS = {
  operator: ["EXCEL_IMPORT", "MANUAL", "PARTNER", "INBOUND_CALL"],
  email: ["EMAIL"],
  website: ["WEBSITE"],
} as const satisfies Record<string, readonly ContactSource[]>;
export type PoolKey = keyof typeof POOLS;
export const isPool = (x: string | undefined): x is PoolKey => !!x && x in POOLS;

const PAGE = 100;

function where(pool: PoolKey, f: { unassigned?: boolean; q?: string | null }): Prisma.ContactWhereInput {
  const q = f.q?.trim();
  return {
    deletedAt: null,
    leadStatus: "NEW",
    source: { in: [...POOLS[pool]] },
    ...(f.unassigned ? { ownerId: null } : {}),
    ...(q
      ? {
          OR: [
            { lastName: { contains: q, mode: "insensitive" } },
            { firstName: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { sourceRef: { contains: q, mode: "insensitive" } },
            ...(/^#?\d{5}$/.test(q) ? [{ customerNo: Number(q.replace("#", "")) }] : []),
            ...(q.replace(/\D/g, "").length >= 4 ? [{ phones: { some: { e164: { contains: q.replace(/\D/g, "").replace(/^0/, "") } } } }] : []),
          ],
        }
      : {}),
  };
}

export async function listPool(pool: PoolKey, f: { unassigned?: boolean; q?: string | null; page?: number } = {}) {
  const page = Math.max(1, f.page ?? 1);
  const w = where(pool, f);
  const [rows, total, unassigned, all] = await Promise.all([
    prisma.contact.findMany({
      where: w,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { phones: { orderBy: { isPrimary: "desc" }, take: 1 }, owner: { select: { id: true, name: true } } },
    }),
    prisma.contact.count({ where: w }),
    prisma.contact.count({ where: where(pool, { unassigned: true }) }),
    prisma.contact.count({ where: where(pool, {}) }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE)), counts: { unassigned, all } };
}

/** Ausgewählte Leads einem Operator oder reihum mehreren zuweisen. */
export async function assignLeads(adminId: string, contactIds: string[], ownerIds: string[]) {
  if (!ownerIds.length || !contactIds.length) return { ok: false as const, error: "INVALID" as const };
  const owners = await prisma.user.findMany({ where: { id: { in: ownerIds }, active: true }, select: { id: true } });
  if (owners.length !== new Set(ownerIds).size) return { ok: false as const, error: "INVALID" as const };
  const perOwner: Record<string, number> = {};
  let i = 0;
  for (const id of contactIds) {
    const owner = ownerIds[i++ % ownerIds.length];
    const r = await reassignLead(adminId, id, owner);
    if (r.ok) perOwner[owner] = (perOwner[owner] ?? 0) + 1;
  }
  return { ok: true as const, perOwner };
}

export type InboundLead = {
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  message?: string | null;
  product?: string | null;
  locale?: string | null;
  consent?: boolean | string | null;
};

/**
 * Lead aus Webformular oder E-Mail anlegen (nicht zugewiesen → Administrator verteilt).
 * Bekannte Nummer/E-Mail → kein Duplikat, Nachricht als Kommentar in der Historie.
 */
export async function createInboundLead(source: "WEBSITE" | "EMAIL", input: InboundLead, opt: { userId?: string | null; sourceRef?: string; proof?: string; now?: Date } = {}) {
  const now = opt.now ?? new Date();
  const clean = (v?: string | null, max = 200) => (v ?? "").toString().trim().slice(0, max) || null;
  let firstName = clean(input.firstName, 100);
  let lastName = clean(input.lastName, 100);
  const full = clean(input.name, 200);
  if (full && !firstName && !lastName) {
    const parts = full.split(/\s+/);
    lastName = parts.pop() ?? null;
    firstName = parts.join(" ") || null;
  }
  let email = clean(input.email)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) email = null;
  const e164 = input.phone ? normalizePhone(String(input.phone)) : null;
  if (!e164 && !email) return { ok: false as const, error: "NO_CONTACT" as const };
  const message = [clean(input.product) ? `Produkt: ${clean(input.product)}` : null, clean(input.message, 4000)].filter(Boolean).join("\n") || null;
  const locale: Locale = input.locale === "ru" || input.locale === "en" ? input.locale : "de";
  const consent = input.consent === true || ["1", "true", "ja", "yes", "on"].includes(String(input.consent ?? "").toLowerCase());

  const existing = await prisma.contact.findFirst({
    where: { deletedAt: null, OR: [...(e164 ? [{ phones: { some: { e164 } } }] : []), ...(email ? [{ email }] : [])] },
    select: { id: true, customerNo: true },
  });
  if (existing) {
    if (message) await prisma.activity.create({ data: { contactId: existing.id, userId: opt.userId ?? null, type: "COMMENT", body: message, data: { via: source.toLowerCase() }, createdAt: now } });
    await audit({ userId: opt.userId ?? null, action: "inbound_lead_existing", entityType: "Contact", entityId: existing.id, meta: { source } });
    return { ok: true as const, id: existing.id, customerNo: existing.customerNo, existing: true };
  }
  const c = await prisma.contact.create({
    data: {
      firstName,
      lastName: lastName ?? (email ? email.split("@")[0] : null),
      email,
      locale,
      source,
      sourceRef: opt.sourceRef ?? (source === "WEBSITE" ? "Webformular" : "E-Mail"),
      notes: message,
      lastActionAt: now,
      phones: e164 ? { create: [{ e164, raw: String(input.phone), isPrimary: true }] } : undefined,
      consents: consent ? { create: [{ type: "CALLS", status: "GRANTED", grantedAt: now, source: source === "WEBSITE" ? "Webformular" : "E-Mail", proof: opt.proof ?? null }] } : undefined,
    },
  });
  await audit({ userId: opt.userId ?? null, action: "create", entityType: "Contact", entityId: c.id, meta: { via: source.toLowerCase() } });
  return { ok: true as const, id: c.id, customerNo: c.customerNo, existing: false };
}
