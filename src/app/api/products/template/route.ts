import ExcelJS from "exceljs";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";

/** Einheitsformat für den Produkt-Import (Excel). */
export async function GET() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN") return new Response("forbidden", { status: 403 });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Produkte");
  ws.addRow(["Artikelnummer", "Name", "Preis", "USt", "Lieferant", "Aktiv"]);
  ws.addRow(["NEM-011", "Vitamin K2 MK-7 60 Kapseln", "24,90", "7", "", "ja"]);
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 22));
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="produkte-vorlage.xlsx"' },
  });
}
