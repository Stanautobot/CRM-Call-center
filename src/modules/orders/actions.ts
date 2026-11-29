"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import Papa from "papaparse";
import { auth } from "@/auth";
import { parseSheet } from "@/modules/leads/parse";
import { applyTracking, markDelivered, matchTracking, rowsFromSheet, setTracking, type TrackingRow } from "./shipping";

async function admin() {
  const s = await auth();
  if (s?.user?.role !== "ADMIN" || !s.user.id) throw new Error("Kein Zugriff");
  return s.user;
}
const refresh = () => {
  revalidatePath("/agent", "layout");
};

export async function setTrackingAction(orderId: string, trackingNumber: string, carrier: string | null) {
  const u = await admin();
  const r = await setTracking(u.id, z.string().min(1).parse(orderId), { trackingNumber: z.string().max(60).parse(trackingNumber), carrier: carrier ? z.string().max(40).parse(carrier) : null });
  refresh();
  return r;
}

export async function markDeliveredAction(orderId: string) {
  const u = await admin();
  const r = await markDelivered(u.id, z.string().min(1).parse(orderId));
  refresh();
  return r;
}

/** Liste des Lieferanten lesen: Datei (CSV/XLSX) oder eingefügter Text. */
async function readRows(fd: FormData): Promise<TrackingRow[]> {
  const file = fd.get("file");
  if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) throw new Error("TOO_LARGE");
    const sheet = await parseSheet(await file.arrayBuffer(), file.name);
    return rowsFromSheet(sheet.headers, sheet.rows);
  }
  const text = String(fd.get("text") ?? "").trim();
  if (!text) return [];
  const res = Papa.parse<string[]>(text, { skipEmptyLines: "greedy", delimitersToGuess: [";", "\t", ","] });
  const all = res.data.map((r) => r.map((c) => (c ?? "").trim()));
  return rowsFromSheet(all[0] ?? [], all.slice(1));
}

export async function previewTrackingAction(fd: FormData) {
  await admin();
  const rows = await readRows(fd);
  return { rows, matches: await matchTracking(rows.slice(0, 1000)) };
}

export async function applyTrackingAction(rows: TrackingRow[]) {
  const u = await admin();
  const parsed = z
    .array(z.object({ ref: z.string().max(60), trackingNumber: z.string().max(60), carrier: z.string().max(40).optional(), delivered: z.boolean().optional() }))
    .max(1000)
    .parse(rows);
  const r = await applyTracking(u.id, parsed);
  refresh();
  return r;
}
