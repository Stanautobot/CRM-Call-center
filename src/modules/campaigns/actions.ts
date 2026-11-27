"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CampaignStatus, DealStage } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { nextEntry, skipEntry, logQueue } from "./queue";

async function session(roles?: string[]) {
  const s = await auth();
  if (!s?.user?.id) redirect("/login");
  if (roles && !roles.includes(s.user.role)) throw new Error("Kein Zugriff");
  return s.user;
}

const time = z.string().regex(/^\d{2}:\d{2}$/);
const campaignSchema = z.object({
  name: z.string().trim().min(1).max(200),
  goal: z.string().trim().max(2000).optional(),
  status: z.nativeEnum(CampaignStatus),
  scriptId: z.string().optional(),
  callWindowStart: time,
  callWindowEnd: time,
  callDays: z.array(z.coerce.number().int().min(1).max(7)).min(1),
  maxAttempts: z.coerce.number().int().min(1).max(20),
  retryIntervalMin: z.coerce.number().int().min(5).max(60 * 24 * 14),
});

export async function saveCampaignAction(fd: FormData) {
  const user = await session(["SUPERVISOR", "ADMIN"]);
  const id = fd.get("id") ? String(fd.get("id")) : null;
  const data = campaignSchema.parse({
    ...Object.fromEntries(fd),
    callDays: fd.getAll("callDays"),
    scriptId: fd.get("scriptId") || undefined,
  });
  const payload = { ...data, scriptId: data.scriptId ?? null, goal: data.goal || null };
  const c = id ? await prisma.campaign.update({ where: { id }, data: payload }) : await prisma.campaign.create({ data: payload });
  await audit({ userId: user.id, action: id ? "update" : "create", entityType: "Campaign", entityId: c.id });
  revalidatePath("/campaigns");
  redirect(`/campaigns/${c.id}`);
}

export async function nextContactAction(fd: FormData) {
  const user = await session();
  const campaignId = String(fd.get("campaignId"));
  const r = await nextEntry(campaignId, user.id);
  if (r.ok) await logQueue(user.id, campaignId, "queue_next", r.data.entryId);
  redirect(`/dialer?campaign=${campaignId}${r.ok ? "" : `&error=${r.error}`}`);
}

export async function skipContactAction(fd: FormData) {
  const user = await session();
  const campaignId = String(fd.get("campaignId"));
  const entryId = String(fd.get("entryId"));
  await skipEntry(entryId, user.id);
  await logQueue(user.id, campaignId, "queue_skip", entryId);
  redirect(`/dialer?campaign=${campaignId}`);
}

export async function moveDealAction(fd: FormData) {
  const user = await session();
  const id = String(fd.get("dealId"));
  const stage = z.nativeEnum(DealStage).parse(fd.get("stage"));
  const probability = { NEW: 10, CONTACTED: 25, QUALIFIED: 50, OFFER: 75, WON: 100, LOST: 0 }[stage];
  await prisma.deal.update({ where: { id }, data: { stage, probability } });
  await audit({ userId: user.id, action: "update", entityType: "Deal", entityId: id, meta: { stage } });
  revalidatePath("/deals");
}
