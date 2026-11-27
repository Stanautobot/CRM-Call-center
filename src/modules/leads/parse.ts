import ExcelJS from "exceljs";
import Papa from "papaparse";

export type Sheet = { headers: string[]; rows: string[][] };

function cellToString(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text; // Hyperlink
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("result" in v) return cellToString(v.result as ExcelJS.CellValue); // Formel
    return "";
  }
  return String(v).trim();
}

/** Liest .xlsx (erstes Blatt) oder .csv (Trennzeichen ; oder , automatisch). Erste Zeile = Überschriften. */
export async function parseSheet(buf: Buffer | ArrayBuffer, filename: string): Promise<Sheet> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return { headers: [], rows: [] };
    const all: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) values.push(cellToString(row.getCell(c).value));
      all.push(values);
    });
    return split(all);
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = Buffer.from(buf as ArrayBuffer).toString("utf8").replace(/^﻿/, "");
    const res = Papa.parse<string[]>(text, { skipEmptyLines: "greedy", delimitersToGuess: [";", ",", "\t"] });
    return split(res.data.map((r) => r.map((c) => (c ?? "").trim())));
  }
  throw new Error("UNSUPPORTED_FORMAT");
}

function split(all: string[][]): Sheet {
  const nonEmpty = all.filter((r) => r.some((c) => c !== ""));
  const [headers = [], ...rows] = nonEmpty;
  const width = headers.length;
  return { headers: headers.map((h, i) => h || `Spalte ${i + 1}`), rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")) };
}
