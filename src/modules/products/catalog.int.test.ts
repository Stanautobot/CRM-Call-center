import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "@/test/db";
import { parsePrice, productRowsFromSheet, productsFromApi, saveSupplier, syncSupplierApi, upsertProducts } from "./catalog";

describe("Produktkatalog: Lieferanten, Excel, API", () => {
  let adminId: string;
  beforeEach(async () => {
    await resetDb();
    adminId = (await prisma.user.create({ data: { name: "Admin", email: "a@x.de", role: "ADMIN", passwordHash: "x" } })).id;
  });

  it("Preise lesen", () => {
    expect([parsePrice("29,90 €"), parsePrice("1.299,00"), parsePrice("19.9"), parsePrice(""), parsePrice("abc")]).toEqual([29.9, 1299, 19.9, null, NaN]);
  });

  it("Lieferant anlegen: Pflichtname, https-API, Name der Umgebungsvariable, kein Duplikat", async () => {
    expect(await saveSupplier(adminId, { name: "" })).toEqual({ ok: false, error: "INVALID" });
    expect(await saveSupplier(adminId, { name: "A", apiUrl: "http://x" })).toEqual({ ok: false, error: "BAD_URL" });
    expect(await saveSupplier(adminId, { name: "A", apiKeyEnv: "bad key" })).toEqual({ ok: false, error: "BAD_ENV" });
    expect(await saveSupplier(adminId, { name: "VitalPlus", apiUrl: "https://api.example/products", apiKeyEnv: "supplier_vp_key" })).toMatchObject({ ok: true });
    expect(await saveSupplier(adminId, { name: "vitalplus" })).toEqual({ ok: false, error: "EXISTS" });
    expect((await prisma.supplier.findFirstOrThrow()).apiKeyEnv).toBe("SUPPLIER_VP_KEY");
  });

  it("Excel im Einheitsformat: neu/aktualisieren über Artikelnummer, Lieferant per Name, Fehler je Zeile", async () => {
    await saveSupplier(adminId, { name: "VitalPlus" });
    await prisma.product.create({ data: { sku: "NEM-001", name: "Alt", price: 1, vatRate: 19 } });
    const { items, errors } = productRowsFromSheet(["Artikelnummer", "Name", "Preis", "USt", "Lieferant", "Aktiv"], [
      ["NEM-001", "Vitamin D3", "24,90", "7", "VitalPlus", "ja"],
      ["NEM-020", "Zink", "14.90", "7", "", ""],
      ["NEM-021", "", "1", "7", "", ""],
      ["NEM-022", "Teuer", "abc", "7", "", ""],
      ["NEM-023", "Steuer", "1", "16", "", ""],
      ["NEM-024", "Fremd", "1", "7", "Unbekannt GmbH", ""],
    ]);
    expect(errors.map((e) => e.reason)).toEqual(["NO_NAME", "BAD_PRICE", "BAD_VAT"]);
    const r = await upsertProducts(adminId, items, { origin: "EXCEL" });
    expect(r).toMatchObject({ created: 1, updated: 1 });
    expect(r.errors.map((e) => e.reason)).toEqual(["UNKNOWN_SUPPLIER"]);
    const d3 = await prisma.product.findUniqueOrThrow({ where: { sku: "NEM-001" }, include: { supplier: true } });
    expect(d3).toMatchObject({ name: "Vitamin D3", origin: "EXCEL" });
    expect(Number(d3.price)).toBe(24.9);
    expect(Number(d3.vatRate)).toBe(7);
    expect(d3.supplier?.name).toBe("VitalPlus");
  });

  it("API des Lieferanten: Schlüssel aus Umgebungsvariable, Liste oder {products}, Ergebnis am Lieferanten", async () => {
    const s = await saveSupplier(adminId, { name: "VitalPlus", apiUrl: "https://api.example/products", apiKeyEnv: "SUPPLIER_TEST_KEY" });
    if (!s.ok) throw new Error();
    expect(await syncSupplierApi(adminId, s.id)).toEqual({ ok: false, error: "NO_KEY" });
    process.env.SUPPLIER_TEST_KEY = "k123";
    let auth = "";
    const fake = (async (_url: string, init?: RequestInit) => {
      auth = String((init?.headers as Record<string, string>).Authorization);
      return new Response(JSON.stringify({ products: [{ sku: "VP-1", name: "Omega-3", price: "29,90", vatRate: 7 }, { articleNumber: "VP-2", title: "Shaker", grossPrice: 9.9, vat: 19 }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await syncSupplierApi(adminId, s.id, fake);
    expect(r).toMatchObject({ ok: true, created: 2, updated: 0 });
    expect(auth).toBe("Bearer k123");
    const ps = await prisma.product.findMany({ orderBy: { sku: "asc" } });
    expect(ps.map((p) => [p.sku, p.name, Number(p.price), Number(p.vatRate), p.origin, p.supplierId])).toEqual([
      ["VP-1", "Omega-3", 29.9, 7, "API", s.id],
      ["VP-2", "Shaker", 9.9, 19, "API", s.id],
    ]);
    expect((await prisma.supplier.findUniqueOrThrow({ where: { id: s.id } })).lastSyncResult).toBe("2 neu, 0 aktualisiert");
    // Fehler der API → am Lieferanten vermerkt
    const bad = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    expect(await syncSupplierApi(adminId, s.id, bad)).toMatchObject({ ok: false, error: "FETCH" });
    expect(() => productsFromApi({ foo: 1 })).toThrow("FORMAT");
    delete process.env.SUPPLIER_TEST_KEY;
  });
});
