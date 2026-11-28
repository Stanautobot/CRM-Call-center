"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN") throw new Error("Kein Zugriff");
  return s.user;
}

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().max(60).optional(),
  price: z.string().trim().regex(/^(\d+([.,]\d{1,2})?)?$/).optional(),
  vatRate: z.enum(["0", "7", "19"]).default("19"),
});

/** Produkt anlegen oder ändern (id gesetzt). */
export async function saveProductAction(fd: FormData) {
  const me = await admin();
  const d = schema.parse({ name: fd.get("name"), sku: fd.get("sku") || undefined, price: fd.get("price") || undefined, vatRate: fd.get("vatRate") || undefined });
  const data = { name: d.name, sku: d.sku || null, price: d.price ? Number(d.price.replace(",", ".")) : null, vatRate: Number(d.vatRate) };
  const id = fd.get("id") ? String(fd.get("id")) : null;
  const p = id ? await prisma.product.update({ where: { id }, data }) : await prisma.product.create({ data });
  await audit({ userId: me.id, action: id ? "update" : "create", entityType: "Product", entityId: p.id });
  revalidatePath("/admin/products");
}

export async function toggleProductAction(fd: FormData) {
  const me = await admin();
  const id = String(fd.get("id"));
  const active = fd.get("active") === "1";
  await prisma.product.update({ where: { id }, data: { active } });
  await audit({ userId: me.id, action: active ? "activate" : "deactivate", entityType: "Product", entityId: id });
  revalidatePath("/admin/products");
}
