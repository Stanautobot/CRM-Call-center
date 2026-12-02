"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { deleteProducts, parsePrice, saveSupplier, syncSupplierApi } from "./catalog";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  return s.user;
}
const refresh = () => {
  revalidatePath("/agent/products");
  revalidatePath("/agent", "layout");
};

export async function saveSupplierAction(fd: FormData) {
  const u = await admin();
  const g = (k: string) => (fd.get(k) ? String(fd.get(k)) : null);
  const r = await saveSupplier(u.id, { name: g("name") ?? "", contactName: g("contactName"), email: g("email"), phone: g("phone"), website: g("website"), apiUrl: g("apiUrl"), apiKeyEnv: g("apiKeyEnv"), notes: g("notes") }, g("id"));
  refresh();
  return r;
}

export async function syncSupplierAction(supplierId: string) {
  const u = await admin();
  const r = await syncSupplierApi(u.id, z.string().min(1).parse(supplierId));
  refresh();
  return r;
}

/** Produkt von Hand anlegen/ändern (mit Lieferant). */
export async function saveCatalogProductAction(fd: FormData) {
  const u = await admin();
  const name = z.string().trim().min(1).max(200).parse(fd.get("name"));
  const price = parsePrice(fd.get("price"));
  if (Number.isNaN(price)) return { ok: false as const, error: "BAD_PRICE" as const };
  const vatRate = z.enum(["0", "7", "19"]).parse(String(fd.get("vatRate") ?? "19"));
  const sku = String(fd.get("sku") ?? "").trim() || null;
  const supplierId = String(fd.get("supplierId") ?? "") || null;
  if (sku && (await prisma.product.findFirst({ where: { sku, ...(fd.get("id") ? { NOT: { id: String(fd.get("id")) } } : {}) } }))) return { ok: false as const, error: "SKU_EXISTS" as const };
  const data = { name, sku, price, vatRate: Number(vatRate), supplierId };
  const id = fd.get("id") ? String(fd.get("id")) : null;
  const p = id ? await prisma.product.update({ where: { id }, data }) : await prisma.product.create({ data: { ...data, origin: "MANUAL" } });
  await audit({ userId: u.id, action: id ? "update" : "create", entityType: "Product", entityId: p.id });
  refresh();
  return { ok: true as const };
}

export async function toggleCatalogProductAction(id: string, active: boolean) {
  const u = await admin();
  await prisma.product.update({ where: { id: z.string().min(1).parse(id) }, data: { active } });
  await audit({ userId: u.id, action: active ? "activate" : "deactivate", entityType: "Product", entityId: id });
  refresh();
  return { ok: true as const };
}

/** Ausgewählte Produkte löschen (mit Bestellungen: nur deaktivieren). */
export async function deleteProductsAction(ids: string[]) {
  const u = await admin();
  const r = await deleteProducts(u.id, z.array(z.string().min(1)).min(1).max(5000).parse(ids));
  refresh();
  return r;
}
