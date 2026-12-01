"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { parseSheet } from "./parse";
import { guessMapping } from "./mapping";
import { importLeads, validateSheet } from "./import";
import { assignLeads, createInboundLead } from "./pool";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  return s.user;
}
const refresh = () => revalidatePath("/agent", "layout");
/** Vercel nimmt Anfragen bis 4,5 MB an. */
const MAX = 4 * 1024 * 1024;

async function readFile(fd: FormData) {
  const file = fd.get("file");
  if (!file || typeof file !== "object" || !("arrayBuffer" in file) || file.size === 0) return { error: "NO_FILE" as const };
  if (file.size > MAX) return { error: "TOO_LARGE" as const };
  if (/\.(xls|ods|numbers)$/i.test(file.name)) return { error: "OLD_FORMAT" as const };
  try {
    const sheet = await parseSheet(await file.arrayBuffer(), file.name);
    return { sheet, name: file.name };
  } catch (e) {
    console.error("lead import: parse failed", file.name, e instanceof Error ? e.message : e);
    return { error: "FORMAT" as const };
  }
}

/** Vorschau: Spaltenzuordnung (Einheitsformat wird automatisch erkannt), gültige Zeilen, Fehler. */
export async function previewLeadImportAction(fd: FormData) {
  await admin();
  const r = await readFile(fd);
  if ("error" in r) return { ok: false as const, error: r.error };
  const mapping = guessMapping(r.sheet.headers);
  const { leads, errors } = validateSheet(r.sheet, mapping);
  return {
    ok: true as const,
    file: r.name,
    total: r.sheet.rows.length,
    valid: leads.length,
    columns: r.sheet.headers.map((h, i) => ({ header: h, field: mapping[i] || null })),
    sample: leads.slice(0, 5).map((l) => ({ row: l.row, name: [l.firstName, l.lastName].filter(Boolean).join(" "), phone: l.phones[0]?.raw, email: l.email, city: l.city })),
    errors: errors.slice(0, 50),
    missingPhone: !mapping.includes("phone") && !mapping.includes("email"),
    extraColumns: r.sheet.headers.filter((_, i) => !mapping[i]),
  };
}

/**
 * Import: neue Leads (Quelle Excel-Import) reihum den gewählten Operatoren zuweisen — oder nicht zugewiesen.
 * In Teilen: der Browser ruft die Aktion mit from/to mehrmals auf (Zeitlimit je Anfrage auf Vercel).
 */
export async function runLeadImportAction(fd: FormData) {
  const u = await admin();
  const r = await readFile(fd);
  if ("error" in r) return { ok: false as const, error: r.error };
  const owners = z.array(z.string().min(1)).max(50).parse(JSON.parse(String(fd.get("owners") ?? "[]")));
  const num = (k: string) => (fd.get(k) == null ? undefined : z.coerce.number().int().min(0).parse(fd.get(k)));
  const from = num("from");
  const to = num("to");
  try {
    const report = await importLeads(r.sheet, guessMapping(r.sheet.headers), { userId: u.id, source: "EXCEL_IMPORT", sourceRef: r.name, owners, from, to, turnStart: num("turnStart") });
    refresh();
    return { ok: true as const, report };
  } catch (e) {
    console.error("lead import failed", r.name, from, to, e instanceof Error ? e.message : e);
    return { ok: false as const, error: "SERVER" as const };
  }
}

export async function assignLeadsAction(contactIds: string[], ownerIds: string[]) {
  const u = await admin();
  const r = await assignLeads(u.id, z.array(z.string().min(1)).max(1000).parse(contactIds), z.array(z.string().min(1)).min(1).max(50).parse(ownerIds));
  refresh();
  return r;
}

const inbound = z.object({
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  message: z.string().max(4000).optional(),
  locale: z.enum(["de", "ru", "en"]).optional(),
  consent: z.boolean().optional(),
});

/** Lead aus E-Mail bzw. Webformular von Hand erfassen (bis das Postfach/Formular angebunden ist). */
export async function createInboundLeadAction(source: "EMAIL" | "WEBSITE", input: z.infer<typeof inbound>) {
  const u = await admin();
  const r = await createInboundLead(z.enum(["EMAIL", "WEBSITE"]).parse(source), inbound.parse(input), { userId: u.id, sourceRef: source === "EMAIL" ? "E-Mail (manuell)" : "Webformular (manuell)" });
  refresh();
  return r;
}
