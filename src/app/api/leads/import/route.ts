import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { parseSheet } from "@/modules/leads/parse";
import { guessMapping } from "@/modules/leads/mapping";
import ExcelJS from "exceljs";
import { importLeads, validateSheet } from "@/modules/leads/import";
import { getDictionary } from "@/i18n";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Import in Teilen; jede Anfrage darf etwas länger laufen (Vercel). */
export const maxDuration = 60;

/** Vercel nimmt Anfragen bis 4,5 MB an. */
const MAX = 4 * 1024 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status });

/**
 * Lead-Import (Administrator), als Route statt Server-Aktion: dieselbe robuste Technik wie der Vorlagen-Download.
 * POST multipart: file, mode=preview|run|errors, owners (JSON), from, to, turnStart, consentAll=1.
 * mode=errors: Excel mit allen nicht importierbaren Zeilen (Originalspalten + Spalte „Fehler“) zum Korrigieren und erneut Hochladen.
 */
export async function POST(req: Request) {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) return json({ ok: false, error: "FORBIDDEN" }, 403);
  let stage = "form";
  try {
    const fd = await req.formData();
    const file = fd.get("file");
    if (!file || typeof file === "string" || file.size === 0) return json({ ok: false, error: "NO_FILE" });
    if (file.size > MAX) return json({ ok: false, error: "TOO_LARGE" });
    if (/\.(xls|ods|numbers)$/i.test(file.name)) return json({ ok: false, error: "OLD_FORMAT" });
    stage = "parse";
    let sheet;
    try {
      sheet = await parseSheet(Buffer.from(await file.arrayBuffer()), file.name);
    } catch (e) {
      console.error("lead import: parse failed", file.name, e);
      return json({ ok: false, error: "FORMAT", detail: e instanceof Error ? e.message : String(e) });
    }
    stage = "mapping";
    const mapping = guessMapping(sheet.headers);
    if (fd.get("mode") === "errors") {
      const { errors } = validateSheet(sheet, mapping);
      const { t } = await getDictionary();
      const reasons = t.pool.reasons as Record<string, string>;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Fehler");
      ws.addRow([...sheet.headers, t.pool.errorColumn]);
      ws.getRow(1).font = { bold: true };
      // je Zeile alle Gründe; Reihenfolge wie in der Datei
      const byRow = new Map<number, string[]>();
      for (const e of errors) byRow.set(e.row, [...(byRow.get(e.row) ?? []), `${reasons[e.reason] ?? e.reason}${e.value ? ` (${e.value})` : ""}`]);
      for (const [row, why] of [...byRow].sort((a, b) => a[0] - b[0])) {
        const r = ws.addRow([...sheet.rows[row - 2], `${t.pool.row} ${row}: ${why.join("; ")}`]);
        r.getCell(sheet.headers.length + 1).font = { color: { argb: "FFB91C1C" } };
      }
      ws.columns.forEach((c) => (c.width = 16));
      const base = file.name.replace(/\.[^.]+$/, "");
      return new Response(await wb.xlsx.writeBuffer(), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${base}-fehler.xlsx`)}`,
        },
      });
    }
    if (fd.get("mode") !== "run") {
      const { leads, errors } = validateSheet(sheet, mapping);
      return json({
        ok: true,
        file: file.name,
        total: sheet.rows.length,
        valid: leads.length,
        columns: sheet.headers.map((h, i) => ({ header: h, field: mapping[i] || null })),
        errors: errors.slice(0, 50),
        errorRows: new Set(errors.map((e) => e.row)).size,
        missingPhone: !mapping.includes("phone") && !mapping.includes("email"),
      });
    }
    stage = "import";
    const owners = z.array(z.string().min(1)).max(50).parse(JSON.parse(String(fd.get("owners") ?? "[]")));
    const num = (k: string) => (fd.get(k) == null ? undefined : z.coerce.number().int().min(0).parse(fd.get(k)));
    const report = await importLeads(sheet, mapping, { userId: s.user.id, source: "EXCEL_IMPORT", sourceRef: file.name, owners, from: num("from"), to: num("to"), turnStart: num("turnStart"), consentAll: fd.get("consentAll") === "1" ? { confirmedBy: s.user.name ?? s.user.email ?? "Administrator" } : undefined });
    revalidatePath("/agent", "layout");
    return json({ ok: true, report: { created: report.created, existing: report.existing, errors: report.errors.length, consents: report.consents } });
  } catch (e) {
    console.error("lead import failed", stage, e);
    // Nur Administratoren sehen das: technische Ursache anzeigen, damit sie gemeldet werden kann
    return json({ ok: false, error: "SERVER", detail: `${stage}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) }, 500);
  }
}
