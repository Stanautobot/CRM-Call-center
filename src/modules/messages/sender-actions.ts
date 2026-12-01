"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { setMailFrom } from "./sender";

export async function setMailFromAction(userId: string, address: string) {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  const r = await setMailFrom(s.user.id, z.string().min(1).parse(userId), z.string().max(200).parse(address));
  revalidatePath("/agent");
  return r;
}
