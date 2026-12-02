import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { parseSheet } from "@/modules/leads/parse";
import { productRowsFromSheet, upsertProducts } from "@/modules/products/catalog";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX = 4 * 1024 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Export von Supliful erkennen (Spalte „Supliful SKU“) → Lieferant „Supliful“ vorschlagen bzw. anlegen. */
const isSupliful = (headers: string[]) => headers.some((h) => /supliful/i.test(h));

/**
 * Produkt-Import (Administrator): Excel/CSV im Einheitsformat oder Export des Lieferanten (z. B. Supliful).
 * POST multipart: file, mode=preview|run, supplierId, rate (USD→EUR), defaultVat.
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
    stage = "parse";
    let sheet;
    try {
      sheet = await parseSheet(Buffer.from(await file.arrayBuffer()), file.name);
    } catch (e) {
      return json({ ok: false, error: "FORMAT", detail: e instanceof Error ? e.message : String(e) });
    }
    const rate = fd.get("rate") ? z.coerce.number().positive().max(100).parse(String(fd.get("rate")).replace(",", ".")) : undefined;
    const defaultVat = fd.get("defaultVat") ? Number(z.enum(["0", "7", "19"]).parse(fd.get("defaultVat"))) : undefined;
    const { items, errors, missingName, currency } = productRowsFromSheet(sheet.headers, sheet.rows, { rate, defaultVat });
    const supliful = isSupliful(sheet.headers);

    if (fd.get("mode") !== "run") {
      stage = "preview";
      const skus = items.map((i) => i.sku).filter((x): x is string => !!x);
      const ext = items.map((i) => i.externalId).filter((x): x is string => !!x);
      const existing = await prisma.product.findMany({ where: { OR: [{ sku: { in: skus } }, { externalId: { in: ext } }] }, select: { sku: true, externalId: true } });
      const known = new Set(existing.flatMap((p) => [p.sku, p.externalId]).filter(Boolean));
      return json({
        ok: true,
        total: sheet.rows.length,
        count: items.length,
        currency,
        supliful,
        missingName,
        errors: errors.slice(0, 50),
        items: items.slice(0, 200).map((i) => ({ row: i.row, sku: i.sku, externalId: i.externalId, name: i.name, price: i.price, costPrice: i.costPrice, vatRate: i.vatRate, imageUrl: i.imageUrl, update: known.has(i.sku ?? "") || known.has(i.externalId ?? "") })),
      });
    }

    stage = "import";
    let supplierId = String(fd.get("supplierId") ?? "") || null;
    if (!supplierId && supliful) {
      const sup = await prisma.supplier.upsert({ where: { name: "Supliful" }, update: {}, create: { name: "Supliful", website: "https://supliful.com" } });
      supplierId = sup.id;
    }
    const res = await upsertProducts(s.user.id, items, { supplierId, origin: "EXCEL", defaultVat });
    revalidatePath("/agent/products");
    revalidatePath("/agent", "layout");
    return json({ ok: true, created: res.created, updated: res.updated, errors: errors.length + res.errors.length });
  } catch (e) {
    console.error("product import failed", stage, e);
    return json({ ok: false, error: "SERVER", detail: `${stage}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) }, 500);
  }
}
