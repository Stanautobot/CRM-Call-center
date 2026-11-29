"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { eraseContact } from "./service";

export type EraseState = { error?: "CONFIRM" | "FORBIDDEN" | "NOT_FOUND" } | undefined;

export async function eraseContactAction(_prev: EraseState, fd: FormData): Promise<EraseState> {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") return { error: "FORBIDDEN" };
  if (String(fd.get("confirm") ?? "").trim().normalize("NFC").toUpperCase() !== "LÖSCHEN") return { error: "CONFIRM" };
  const r = await eraseContact(String(fd.get("contactId")), session.user.id, { keepDoNotCall: fd.get("keepDnc") === "on" });
  if (!r.ok) return { error: "NOT_FOUND" };
  redirect("/agent/leads?erased=1");
}
