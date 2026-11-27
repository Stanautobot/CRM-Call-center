"use server";

import { z } from "zod";
import { ContactSource } from "@prisma/client";
import { auth } from "@/auth";
import { parseSheet } from "./parse";
import { guessMapping, LEAD_FIELDS, type Mapping } from "./mapping";
import { importLeads, validateSheet, type ImportReport } from "./import";

async function supervisor() {
  const s = await auth();
  if (!s?.user || !["SUPERVISOR", "ADMIN"].includes(s.user.role)) throw new Error("Kein Zugriff");
  return s.user;
}

async function readFile(fd: FormData) {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("NO_FILE");
  return { sheet: await parseSheet(await file.arrayBuffer(), file.name), name: file.name };
}

export type Preview =
  | { ok: true; headers: string[]; sample: string[][]; mapping: Mapping; rowCount: number; errorCount: number }
  | { ok: false; error: "UNSUPPORTED_FORMAT" | "NO_FILE" };

export async function previewImportAction(fd: FormData): Promise<Preview> {
  await supervisor();
  try {
    const { sheet } = await readFile(fd);
    const mapping = guessMapping(sheet.headers);
    return {
      ok: true,
      headers: sheet.headers,
      sample: sheet.rows.slice(0, 5),
      mapping,
      rowCount: sheet.rows.length,
      errorCount: validateSheet(sheet, mapping).errors.length,
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message === "NO_FILE" ? "NO_FILE" : "UNSUPPORTED_FORMAT" };
  }
}

const mappingSchema = z.array(z.enum(["", ...LEAD_FIELDS]));

export async function runImportAction(fd: FormData): Promise<{ ok: true; report: ImportReport } | { ok: false; error: string }> {
  const user = await supervisor();
  const { sheet, name } = await readFile(fd);
  const mapping = mappingSchema.parse(JSON.parse(String(fd.get("mapping") ?? "[]")));
  if (!mapping.includes("phone")) return { ok: false, error: "NEED_PHONE" };
  const report = await importLeads(sheet, mapping, {
    userId: user.id,
    source: z.nativeEnum(ContactSource).parse(fd.get("source") || "EXCEL_IMPORT"),
    sourceRef: String(fd.get("sourceRef") || name).slice(0, 200),
    campaignId: fd.get("campaignId") ? String(fd.get("campaignId")) : null,
  });
  return { ok: true, report };
}
