import ExcelJS from "exceljs";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";

/** Einheitsformat für den Lead-Import (Excel). Spaltennamen werden automatisch erkannt; weitere eigene Spalten werden als „Weitere Angaben“ übernommen. */
const LEAD_TEMPLATE_COLUMNS = ["Vorname", "Nachname", "Telefon", "Telefon 2", "E-Mail", "WhatsApp", "Firma", "Straße", "PLZ", "Ort", "Land", "Sprache", "Einwilligung", "Einwilligungsdatum", "Einwilligungsquelle", "Nachweis", "Notiz"];

export async function GET() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN") return new Response("forbidden", { status: 403 });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Leads");
  ws.addRow(LEAD_TEMPLATE_COLUMNS);
  ws.addRow(["Anna", "Müller", "0351 1234567", "", "anna@example.de", "", "", "Hauptstr. 1", "01067", "Dresden", "Deutschland", "de", "ja", "15.11.2026", "Webformular", "DOI-123", "Interesse an Omega-3"]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 18));
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="leads-vorlage.xlsx"',
    },
  });
}
