import type { ContactSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { parseDate, toLead, type LeadRow, type Mapping, type RowError } from "./mapping";
import type { Sheet } from "./parse";

export type ImportOptions = {
  userId: string;
  source: ContactSource; // EXCEL_IMPORT, WEBSITE, PARTNER …
  sourceRef: string; // Dateiname / Partnername
  campaignId?: string | null;
  isB2C?: boolean;
  /** neue Leads reihum diesen Operatoren zuweisen (leer = nicht zugewiesen) */
  owners?: string[];
  /** Import in Teilen (Vercel: Zeitlimit je Anfrage): nur gültige Zeilen [from, to) verarbeiten */
  from?: number;
  to?: number;
  /** Fortsetzung der Reihum-Verteilung (= Anzahl bereits neu angelegter Leads) */
  turnStart?: number;
  /**
   * Sammelbestätigung des Administrators: alle Kunden der Datei haben in Werbeanrufe eingewilligt (Nachweis liegt dem Unternehmen vor).
   * Zeilen ohne eigene Einwilligung bekommen eine; Datum = Einwilligungsdatum der Zeile, sonst Importdatum.
   * Nicht für Kunden mit widerrufener Einwilligung oder im Status „Nicht anrufen“.
   */
  consentAll?: { confirmedBy: string };
};

export type ImportReport = {
  total: number;
  created: number;
  existing: number; // Nummer schon im CRM → nicht neu angelegt
  addedToCampaign: number;
  consents: number;
  errors: RowError[]; // nicht importiert
  warnings: RowError[]; // importiert, aber mit Hinweis
  /** neu angelegte Leads je Operator (userId → Anzahl; "" = nicht zugewiesen) */
  assigned: Record<string, number>;
};

/** Vorschau ohne Schreiben: wie würde jede Zeile behandelt? */
export function validateSheet(sheet: Sheet, mapping: Mapping) {
  const leads: LeadRow[] = [];
  const errors: RowError[] = [];
  const seen = new Map<string, number>();
  sheet.rows.forEach((cells, i) => {
    const rowNumber = i + 2;
    const r = toLead(cells, mapping, rowNumber, sheet.headers);
    if ("error" in r) return errors.push(r.error);
    const keys = [...r.lead.phones.map((p) => ({ k: p.e164, raw: p.raw })), ...(r.lead.email ? [{ k: r.lead.email, raw: r.lead.email }] : [])];
    const dup = keys.find((x) => seen.has(x.k));
    if (dup) return errors.push({ row: rowNumber, reason: "DUPLICATE_IN_FILE", value: `${dup.raw} (= Zeile ${seen.get(dup.k)})` });
    keys.forEach((x) => seen.set(x.k, rowNumber));
    leads.push(r.lead);
  });
  return { leads, errors };
}

export async function importLeads(sheet: Sheet, mapping: Mapping, opt: ImportOptions): Promise<ImportReport> {
  const { leads: all, errors } = validateSheet(sheet, mapping);
  const leads = all.slice(opt.from ?? 0, opt.to ?? all.length);
  const report: ImportReport = { total: sheet.rows.length, created: 0, existing: 0, addedToCampaign: 0, consents: 0, errors, warnings: [], assigned: {} };
  const owners = opt.owners ?? [];
  let turn = opt.turnStart ?? 0;

  const existingPhones = new Map(
    (await prisma.phone.findMany({ where: { e164: { in: leads.flatMap((l) => l.phones.map((p) => p.e164)) }, contact: { deletedAt: null } } })).map((p) => [p.e164, p.contactId]),
  );
  const emails = leads.map((l) => l.email).filter((e): e is string => !!e);
  const existingEmails = new Map(
    (await prisma.contact.findMany({ where: { deletedAt: null, email: { in: emails } }, select: { id: true, email: true } })).map((c) => [c.email!, c.id]),
  );
  const now = new Date();
  const extraOf = (l: LeadRow) => l.extra.map((e) => ({ ...e, file: opt.sourceRef, at: now.toISOString() }));
  const day = now.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" });
  if (opt.consentAll) {
    for (const l of leads) {
      if (l.consent) continue;
      const date = l.consentDateRaw ? parseDate(l.consentDateRaw) : null;
      l.consent = { grantedAt: date ?? now, source: `Import: ${opt.sourceRef} (Sammelbestätigung)`, proof: `Bestätigt durch ${opt.consentAll.confirmedBy} am ${day}` };
      l.warnings = l.warnings.filter((w) => w !== "CONSENT_WITHOUT_DATE");
    }
  }
  const consentSource = (l: LeadRow) => l.consent?.source || `${opt.source === "PARTNER" ? "Partner" : "Import"}: ${opt.sourceRef}`;

  // kleine Transaktionen mit großzügigem Zeitlimit: entfernte Datenbank (Vercel/Neon) braucht je Abfrage einige ms
  const CHUNK = 25;
  for (let i = 0; i < leads.length; i += CHUNK) {
    await prisma.$transaction(async (tx) => {
      for (const l of leads.slice(i, i + CHUNK)) {
        for (const w of l.warnings) report.warnings.push({ row: l.row, reason: w, value: "" });
        const existingId = l.phones.map((p) => existingPhones.get(p.e164)).find(Boolean) ?? (l.email ? existingEmails.get(l.email) : undefined);
        let contactId: string;
        if (existingId) {
          report.existing++;
          report.warnings.push({ row: l.row, reason: "EXISTS", value: l.phones[0]?.raw ?? l.email ?? "" });
          contactId = existingId;
          // Bestehender Kunde: nichts überschreiben, nur leere Felder ergänzen und alle Angaben aus der Datei mitnehmen
          const cur = await tx.contact.findUniqueOrThrow({ where: { id: existingId }, include: { phones: true, company: true } });
          const fill = <T,>(a: T | null | undefined, b: T | null) => (a === null || a === undefined || a === "" ? (b ?? undefined) : undefined);
          const known = new Set(cur.phones.map((p) => p.e164));
          const newPhones = l.phones.filter((p) => !known.has(p.e164) && !existingPhones.has(p.e164));
          const prevExtra = Array.isArray(cur.importData) ? (cur.importData as { label?: string; value?: string }[]) : [];
          // erneuter Import derselben Datei: nichts doppelt
          const newExtra = extraOf(l).filter((e) => !prevExtra.some((x) => x.label === e.label && x.value === e.value));
          const newNote = l.notes && !(cur.notes ?? "").includes(l.notes) ? l.notes : null;
          await tx.contact.update({
            where: { id: existingId },
            data: {
              firstName: fill(cur.firstName, l.firstName),
              lastName: fill(cur.lastName, l.lastName),
              email: fill(cur.email, l.email && !existingEmails.has(l.email) ? l.email : null),
              street: fill(cur.street, l.street),
              zip: fill(cur.zip, l.zip),
              city: fill(cur.city, l.city),
              country: l.country && (!cur.country || (cur.country === "DE" && !cur.street)) ? l.country : undefined,
              whatsapp: fill(cur.whatsapp, l.whatsapp),
              notes: newNote ? [cur.notes, newNote].filter(Boolean).join("\n") : undefined,
              company: !cur.company && l.company ? { create: { name: l.company } } : undefined,
              importData: newExtra.length ? [...prevExtra, ...newExtra] : undefined,
              phones: newPhones.length ? { create: newPhones.map((p) => ({ e164: p.e164, raw: p.raw, isPrimary: cur.phones.length === 0 && p === newPhones[0] })) } : undefined,
            },
          });
          newPhones.forEach((p) => existingPhones.set(p.e164, existingId));
          if (newNote) await tx.activity.create({ data: { contactId, userId: opt.userId, type: "COMMENT", body: newNote, data: { via: "import", file: opt.sourceRef } } });
          const consents = l.consent ? await tx.consent.findMany({ where: { contactId, type: "CALLS" }, select: { status: true, source: true } }) : [];
          const blocked = cur.leadStatus === "DO_NOT_CALL" || consents.some((x) => x.status === "REVOKED");
          const already = consents.some((x) => x.status === "GRANTED" && x.source === consentSource(l));
          if (l.consent && !blocked && !already) {
            // neue Einwilligung als zusätzlicher Nachweis anhängen (Historie bleibt erhalten)
            await tx.consent.create({ data: { contactId, type: "CALLS", status: "GRANTED", grantedAt: l.consent.grantedAt, source: consentSource(l), proof: l.consent.proof } });
            report.consents++;
          }
        } else {
          const c = await tx.contact.create({
            data: {
              firstName: l.firstName,
              lastName: l.lastName,
              email: l.email,
              locale: l.locale,
              notes: l.notes,
              street: l.street,
              zip: l.zip,
              city: l.city,
              country: l.country ?? undefined,
              whatsapp: l.whatsapp,
              importData: l.extra.length ? extraOf(l) : undefined,
              // Notiz aus der Datei = Kommentar des Leads (Tabelle und Karte)
              leadComment: l.notes ? l.notes.slice(0, 500) : undefined,
              leadCommentAt: l.notes ? now : undefined,
              leadCommentBy: l.notes ? { connect: { id: opt.userId } } : undefined,
              owner: owners.length ? { connect: { id: owners[turn++ % owners.length] } } : undefined,
              isB2C: opt.isB2C ?? true,
              source: opt.source,
              sourceRef: opt.sourceRef,
              company: l.company ? { create: { name: l.company } } : undefined,
              phones: { create: l.phones.map((p, idx) => ({ e164: p.e164, raw: p.raw, isPrimary: idx === 0 })) },
              consents: l.consent
                ? { create: [{ type: "CALLS", status: "GRANTED", grantedAt: l.consent.grantedAt, source: consentSource(l), proof: l.consent.proof }] }
                : undefined,
            },
          });
          contactId = c.id;
          report.created++;
          report.assigned[c.ownerId ?? ""] = (report.assigned[c.ownerId ?? ""] ?? 0) + 1;
          if (l.consent) report.consents++;
          l.phones.forEach((p) => existingPhones.set(p.e164, c.id));
          if (l.email) existingEmails.set(l.email, c.id);
        }
        if (opt.campaignId) {
          const r = await tx.campaignEntry.createMany({ data: [{ campaignId: opt.campaignId, contactId }], skipDuplicates: true });
          report.addedToCampaign += r.count;
        }
      }
    }, { timeout: 60_000, maxWait: 20_000 });
  }

  await audit({
    userId: opt.userId,
    action: "import",
    entityType: "Contact",
    meta: { sourceRef: opt.sourceRef, source: opt.source, campaignId: opt.campaignId ?? null, created: report.created, existing: report.existing, errors: report.errors.length },
  });
  return report;
}
