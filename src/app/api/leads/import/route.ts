import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { parseSheet } from "@/modules/leads/parse";
import { guessMapping } from "@/modules/leads/mapping";
import { importLeads, validateSheet } from "@/modules/leads/import";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Import in Teilen; jede Anfrage darf etwas länger laufen (Vercel). */
export const maxDuration = 60;

/** Vercel nimmt Anfragen bis 4,5 MB an. */
const MAX = 4 * 1024 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status });

/**
 * Lead-Import (Administrator), als Route statt Server-Aktion: dieselbe robuste Technik wie der Vorlagen-Download.
 * POST multipart: file, mode=preview|run, owners (JSON), from, to, turnStart.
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
    if (fd.get("mode") !== "run") {
      const { leads, errors } = validateSheet(sheet, mapping);
      return json({
        ok: true,
        file: file.name,
        total: sheet.rows.length,
        valid: leads.length,
        columns: sheet.headers.map((h, i) => ({ header: h, field: mapping[i] || null })),
        errors: errors.slice(0, 50),
        missingPhone: !mapping.includes("phone") && !mapping.includes("email"),
      });
    }
    stage = "import";
    const owners = z.array(z.string().min(1)).max(50).parse(JSON.parse(String(fd.get("owners") ?? "[]")));
    const num = (k: string) => (fd.get(k) == null ? undefined : z.coerce.number().int().min(0).parse(fd.get(k)));
    const report = await importLeads(sheet, mapping, { userId: s.user.id, source: "EXCEL_IMPORT", sourceRef: file.name, owners, from: num("from"), to: num("to"), turnStart: num("turnStart") });
    revalidatePath("/agent", "layout");
    return json({ ok: true, report: { created: report.created, existing: report.existing, errors: report.errors.length } });
  } catch (e) {
    console.error("lead import failed", stage, e);
    // Nur Administratoren sehen das: technische Ursache anzeigen, damit sie gemeldet werden kann
    return json({ ok: false, error: "SERVER", detail: `${stage}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) }, 500);
  }
}
