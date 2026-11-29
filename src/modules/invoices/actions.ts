"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { confirmPayment } from "./payment";

/** Zahlungseingang bestätigen — nur Administrator (zusätzlich zur Seitenberechtigung serverseitig geprüft). */
export async function confirmPaymentAction(invoiceId: string) {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  const r = await confirmPayment(s.user.id, z.string().min(1).parse(invoiceId));
  revalidatePath("/admin/invoices");
  revalidatePath("/agent", "layout");
  return r;
}
