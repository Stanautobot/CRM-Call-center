import type { ContactSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { toLead, type LeadRow, type Mapping, type RowError } from "./mapping";
import type { Sheet } from "./parse";

export type ImportOptions = {
  userId: string;
  source: ContactSource; // EXCEL_IMPORT, WEBSITE, PARTNER …
  sourceRef: string; // Dateiname / Partnername
  campaignId?: string | null;
  isB2C?: boolean;
  /** neue Leads reihum diesen Operatoren zuweisen (leer = nicht zugewiesen) */
  owners?: string[];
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
    const r = toLead(cells, mapping, rowNumber);
    if ("error" in r) return errors.push(r.error);
    const dup = r.lead.phones.find((p) => seen.has(p.e164));
    if (dup) return errors.push({ row: rowNumber, reason: "DUPLICATE_IN_FILE", value: `${dup.raw} (= Zeile ${seen.get(dup.e164)})` });
    r.lead.phones.forEach((p) => seen.set(p.e164, rowNumber));
    leads.push(r.lead);
  });
  return { leads, errors };
}

export async function importLeads(sheet: Sheet, mapping: Mapping, opt: ImportOptions): Promise<ImportReport> {
  const { leads, errors } = validateSheet(sheet, mapping);
  const report: ImportReport = { total: sheet.rows.length, created: 0, existing: 0, addedToCampaign: 0, consents: 0, errors, warnings: [], assigned: {} };
  const owners = opt.owners ?? [];
  let turn = 0;

  const existingPhones = new Map(
    (await prisma.phone.findMany({ where: { e164: { in: leads.flatMap((l) => l.phones.map((p) => p.e164)) } } })).map((p) => [p.e164, p.contactId]),
  );
  const consentSource = (l: LeadRow) => l.consent?.source || `${opt.source === "PARTNER" ? "Partner" : "Import"}: ${opt.sourceRef}`;

  for (let i = 0; i < leads.length; i += 200) {
    await prisma.$transaction(async (tx) => {
      for (const l of leads.slice(i, i + 200)) {
        for (const w of l.warnings) report.warnings.push({ row: l.row, reason: w, value: "" });
        const existingId = l.phones.map((p) => existingPhones.get(p.e164)).find(Boolean);
        let contactId: string;
        if (existingId) {
          report.existing++;
          report.warnings.push({ row: l.row, reason: "EXISTS", value: l.phones[0].raw });
          contactId = existingId;
          if (l.consent) {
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
        }
        if (opt.campaignId) {
          const r = await tx.campaignEntry.createMany({ data: [{ campaignId: opt.campaignId, contactId }], skipDuplicates: true });
          report.addedToCampaign += r.count;
        }
      }
    });
  }

  await audit({
    userId: opt.userId,
    action: "import",
    entityType: "Contact",
    meta: { sourceRef: opt.sourceRef, source: opt.source, campaignId: opt.campaignId ?? null, created: report.created, existing: report.existing, errors: report.errors.length },
  });
  return report;
}
