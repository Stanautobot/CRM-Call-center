import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";

/**
 * Produktkatalog (Administrator, Reiter „Produkte“): Lieferanten, Produkte von Hand, per Excel oder per API des Lieferanten.
 * Preise sind Bruttopreise; USt.-Satz 0, 7 oder 19 %.
 */
export type ProductInput = {
  sku?: string | null;
  name: string;
  price?: number | null;
  vatRate?: number | null;
  supplier?: string | null;
  active?: boolean;
  /** Artikelnummer beim Lieferanten (z. B. „Supliful SKU“) */
  externalId?: string | null;
  costPrice?: number | null;
  description?: string | null;
  imageUrl?: string | null;
  productUrl?: string | null;
};
export type ProductRowError = { row: number; reason: "NO_NAME" | "BAD_PRICE" | "BAD_VAT" | "UNKNOWN_SUPPLIER" | "DUPLICATE_SKU"; value: string };

const VATS = [0, 7, 19];
const norm = (s: string) => s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-zа-яё0-9]/g, "");

/** "29,90 €" / "29.90" / "1.299,00" → 29.9 (null = leer, NaN = ungültig) */
export function parsePrice(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : NaN;
  let s = String(v).replace(/[€$\s]|USD|EUR/gi, "");
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
}

function parseVat(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/[%\s]/g, "").replace(",", "."));
  return VATS.includes(n) ? n : NaN;
}

const COLS = {
  sku: ["artikelnummer", "artnr", "sku", "customsku", "artikel", "nummer", "id", "артикул"],
  name: ["name", "produkt", "produktname", "bezeichnung", "product", "title", "producttitle", "название", "товар"],
  price: ["preis", "bruttopreis", "vkpreis", "verkaufspreis", "uvp", "price", "retailprice", "retailpriceusd", "retailpriceeur", "цена"],
  vatRate: ["ust", "mwst", "steuer", "steuersatz", "vat", "tax", "ндс"],
  supplier: ["lieferant", "hersteller", "supplier", "vendor", "поставщик"],
  active: ["aktiv", "active", "активен"],
  externalId: ["suplifulsku", "suppliersku", "lieferantenartikelnummer", "herstellerartikelnummer", "externalid", "артикулпоставщика"],
  costPrice: ["einkaufspreis", "ekpreis", "ek", "costprice", "costpriceusd", "costpriceeur", "cost", "закупочнаяцена"],
  description: ["beschreibung", "description", "descriptiontext", "produktbeschreibung", "описание"],
  imageUrl: ["bild", "bildurl", "image", "imageurl", "mainimage", "foto", "фото"],
  productUrl: ["produktseite", "productpage", "suplifulproductpage", "url", "link", "ссылка"],
} as const;

/** Preise in US-Dollar? (Überschrift „Retail Price (USD)“, „Preis $“ …) */
export function priceCurrency(headers: string[]): "USD" | "EUR" {
  const i = headers.map(norm).findIndex((x) => (COLS.price as readonly string[]).includes(x));
  return i >= 0 && /usd|\$/i.test(headers[i]) ? "USD" : "EUR";
}

/** Excel/CSV im Einheitsformat: Artikelnummer, Name, Preis (brutto), USt. %, Lieferant, Aktiv. */
export function productRowsFromSheet(headers: string[], rows: string[][], opt: { rate?: number; defaultVat?: number } = {}) {
  // Umrechnung (z. B. USD → EUR): Kurs vom Administrator; 1 = Preise wie in der Datei
  const rate = priceCurrency(headers) === "USD" && opt.rate && opt.rate > 0 ? opt.rate : 1;
  const conv = (n: number | null) => (n === null ? null : Math.round(n * rate * 100) / 100);
  const h = headers.map(norm);
  const idx = Object.fromEntries((Object.keys(COLS) as (keyof typeof COLS)[]).map((k) => [k, h.findIndex((x) => (COLS[k] as readonly string[]).includes(x))])) as Record<keyof typeof COLS, number>;
  const items: (ProductInput & { row: number })[] = [];
  const errors: ProductRowError[] = [];
  const skus = new Set<string>();
  rows.forEach((r, i) => {
    const row = i + 2;
    const get = (k: keyof typeof COLS) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
    const name = get("name");
    if (!name) return errors.push({ row, reason: "NO_NAME", value: "" });
    const price = parsePrice(get("price"));
    if (Number.isNaN(price)) return errors.push({ row, reason: "BAD_PRICE", value: get("price") });
    const cost = parsePrice(get("costPrice"));
    const vat = parseVat(get("vatRate")) ?? (opt.defaultVat !== undefined ? opt.defaultVat : null);
    if (Number.isNaN(vat)) return errors.push({ row, reason: "BAD_VAT", value: get("vatRate") });
    const sku = get("sku") || null;
    if (sku && skus.has(sku)) return errors.push({ row, reason: "DUPLICATE_SKU", value: sku });
    if (sku) skus.add(sku);
    const act = get("active").toLowerCase();
    const url = (v: string) => (/^https?:\/\//i.test(v) ? v.slice(0, 1000) : null);
    items.push({
      row,
      sku,
      name,
      price: conv(price),
      vatRate: vat,
      supplier: get("supplier") || null,
      active: !["nein", "no", "0", "false", "нет"].includes(act),
      externalId: get("externalId") || null,
      costPrice: Number.isNaN(cost) ? null : conv(cost),
      description: get("description").slice(0, 8000) || null,
      imageUrl: url(get("imageUrl")),
      productUrl: url(get("productUrl")),
    });
  });
  return { items, errors, missingName: idx.name < 0, currency: priceCurrency(headers) };
}

/** Anlegen oder aktualisieren: gleiche Artikelnummer → aktualisieren, sonst gleicher Name beim gleichen Lieferanten. */
export async function upsertProducts(
  adminId: string,
  items: ProductInput[],
  opt: { supplierId?: string | null; origin: "EXCEL" | "API" | "MANUAL"; now?: Date; defaultVat?: number },
) {
  const now = opt.now ?? new Date();
  const suppliers = await prisma.supplier.findMany({ select: { id: true, name: true } });
  const byName = new Map(suppliers.map((s) => [s.name.toLowerCase(), s.id]));
  let created = 0;
  let updated = 0;
  const errors: ProductRowError[] = [];
  for (const [i, it] of items.entries()) {
    const supplierId = it.supplier ? byName.get(it.supplier.toLowerCase()) : (opt.supplierId ?? null);
    if (it.supplier && !supplierId) {
      errors.push({ row: i + 2, reason: "UNKNOWN_SUPPLIER", value: it.supplier });
      continue;
    }
    const data = {
      name: it.name.slice(0, 200),
      price: it.price ?? null,
      vatRate: it.vatRate ?? opt.defaultVat ?? 19,
      supplierId: supplierId ?? null,
      origin: opt.origin,
      syncedAt: opt.origin === "MANUAL" ? null : now,
      ...(it.active === undefined ? {} : { active: it.active }),
      // Zusatzangaben nur setzen, wenn in der Datei vorhanden (bestehende nicht löschen)
      ...(it.costPrice != null ? { costPrice: it.costPrice } : {}),
      ...(it.description ? { description: it.description } : {}),
      ...(it.imageUrl ? { imageUrl: it.imageUrl } : {}),
      ...(it.productUrl ? { productUrl: it.productUrl } : {}),
    };
    const existing =
      (it.sku ? await prisma.product.findUnique({ where: { sku: it.sku } }) : null) ??
      (it.externalId ? await prisma.product.findUnique({ where: { externalId: it.externalId } }) : null) ??
      (!it.sku && !it.externalId ? await prisma.product.findFirst({ where: { name: { equals: it.name, mode: "insensitive" }, supplierId: supplierId ?? null } }) : null);
    if (existing) {
      await prisma.product.update({ where: { id: existing.id }, data: { ...data, ...(it.externalId && !existing.externalId ? { externalId: it.externalId } : {}) } });
      updated++;
    } else {
      await prisma.product.create({ data: { ...data, sku: it.sku || null, externalId: it.externalId || null } });
      created++;
    }
  }
  await audit({ userId: adminId, action: "products_import", entityType: "Product", meta: { origin: opt.origin, created, updated, errors: errors.length } });
  return { created, updated, errors };
}

export type SupplierInput = { name: string; contactName?: string | null; email?: string | null; phone?: string | null; website?: string | null; apiUrl?: string | null; apiKeyEnv?: string | null; notes?: string | null };

export async function saveSupplier(adminId: string, input: SupplierInput, id?: string | null) {
  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false as const, error: "INVALID" as const };
  const apiUrl = input.apiUrl?.trim() || null;
  if (apiUrl && !/^https:\/\/[^\s]+$/i.test(apiUrl)) return { ok: false as const, error: "BAD_URL" as const };
  const apiKeyEnv = input.apiKeyEnv?.trim().toUpperCase() || null;
  if (apiKeyEnv && !/^[A-Z][A-Z0-9_]{2,63}$/.test(apiKeyEnv)) return { ok: false as const, error: "BAD_ENV" as const };
  const clash = await prisma.supplier.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (clash) return { ok: false as const, error: "EXISTS" as const };
  const data = {
    name,
    contactName: input.contactName?.trim() || null,
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    website: input.website?.trim() || null,
    apiUrl,
    apiKeyEnv,
    notes: input.notes?.trim() || null,
  };
  const s = id ? await prisma.supplier.update({ where: { id }, data }) : await prisma.supplier.create({ data });
  await audit({ userId: adminId, action: id ? "update" : "create", entityType: "Supplier", entityId: s.id });
  return { ok: true as const, id: s.id };
}

/** Eine API-Antwort in Produkte übersetzen: Liste oder {products|items|data: [...]}; Feldnamen tolerant. */
export function productsFromApi(json: unknown): ProductInput[] {
  const list = Array.isArray(json) ? json : json && typeof json === "object" ? ((json as Record<string, unknown>).products ?? (json as Record<string, unknown>).items ?? (json as Record<string, unknown>).data) : null;
  if (!Array.isArray(list)) throw new Error("FORMAT");
  return list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => {
      const pick = (...k: string[]) => k.map((kk) => x[kk]).find((v) => v !== undefined && v !== null && v !== "");
      const price = parsePrice(pick("price", "grossPrice", "preis", "bruttopreis"));
      const vat = parseVat(pick("vatRate", "vat", "tax", "ust", "mwst"));
      return {
        sku: (pick("sku", "articleNumber", "artikelnummer", "id") as string | number | undefined)?.toString() ?? null,
        name: String(pick("name", "title", "bezeichnung") ?? "").trim(),
        price: Number.isNaN(price) ? null : price,
        vatRate: Number.isNaN(vat) ? null : vat,
        active: x.active === undefined ? undefined : !!x.active,
      };
    })
    .filter((p) => p.name);
}

/** Produkte des Lieferanten über seine API holen (GET apiUrl, Bearer-Schlüssel aus Umgebungsvariable). */
export async function syncSupplierApi(adminId: string, supplierId: string, fetchImpl: typeof fetch = fetch, now: Date = new Date()) {
  const s = await prisma.supplier.findUnique({ where: { id: supplierId } });
  if (!s) return { ok: false as const, error: "NOT_FOUND" as const };
  if (!s.apiUrl) return { ok: false as const, error: "NO_API" as const };
  const key = s.apiKeyEnv ? process.env[s.apiKeyEnv] : undefined;
  if (s.apiKeyEnv && !key) return { ok: false as const, error: "NO_KEY" as const };
  let items: ProductInput[];
  try {
    const res = await fetchImpl(s.apiUrl, { headers: { Accept: "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    items = productsFromApi(await res.json());
  } catch (e) {
    const msg = (e as Error).message.slice(0, 200);
    await prisma.supplier.update({ where: { id: s.id }, data: { lastSyncAt: now, lastSyncResult: `Fehler: ${msg}` } });
    return { ok: false as const, error: "FETCH" as const, detail: msg };
  }
  const r = await upsertProducts(adminId, items, { supplierId: s.id, origin: "API", now });
  await prisma.supplier.update({ where: { id: s.id }, data: { lastSyncAt: now, lastSyncResult: `${r.created} neu, ${r.updated} aktualisiert` } });
  return { ok: true as const, ...r };
}

/**
 * Produkte löschen (Administrator). Mit Bestellungen → nicht löschbar (Bestellungen/Rechnungen bleiben nachvollziehbar), stattdessen deaktiviert.
 * Offene Angebote behalten ihre Positionen (Name/Preis als Momentaufnahme); die Produktspalte der Lead-Tabelle wird geleert.
 */
export async function deleteProducts(adminId: string, ids: string[]) {
  let deleted = 0;
  let deactivated = 0;
  for (const id of [...new Set(ids)]) {
    const p = await prisma.product.findUnique({ where: { id }, select: { id: true, name: true, _count: { select: { orders: true } } } });
    if (!p) continue;
    if (p._count.orders > 0) {
      await prisma.product.update({ where: { id }, data: { active: false } });
      deactivated++;
      continue;
    }
    await prisma.$transaction([prisma.contact.updateMany({ where: { productId: id }, data: { productId: null } }), prisma.product.delete({ where: { id } })]);
    deleted++;
  }
  await audit({ userId: adminId, action: "products_delete", entityType: "Product", meta: { requested: ids.length, deleted, deactivated } });
  return { ok: true as const, deleted, deactivated };
}
