"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Channel, Locale, Priority, TicketStatus } from "@prisma/client";
import { auth } from "@/auth";
import { TICKET_CATEGORIES } from "@/config/tickets";
import { addComment, createKbArticle, createTicket, escalateTicket, logEmailPrepared, updateTicket } from "./service";

async function userId() {
  const s = await auth();
  if (!s?.user?.id) redirect("/login");
  return s.user.id;
}

const opt = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : String(v));
const category = z.enum(TICKET_CATEGORIES).optional();

export type FormState = { error?: string; ok?: boolean } | undefined;

export async function createTicketAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const uid = await userId();
  const parsed = z
    .object({
      subject: z.string().max(300),
      description: z.string().max(10000).optional(),
      category,
      priority: z.nativeEnum(Priority),
      channel: z.nativeEnum(Channel).optional(),
      contactId: z.string().optional(),
      callId: z.string().optional(),
    })
    .safeParse({
      subject: String(fd.get("subject") ?? ""),
      description: opt(fd.get("description")),
      category: opt(fd.get("category")),
      priority: opt(fd.get("priority")),
      channel: opt(fd.get("channel")),
      contactId: opt(fd.get("contactId")),
      callId: opt(fd.get("callId")),
    });
  if (!parsed.success) return { error: "INVALID" };
  const r = await createTicket({ userId: uid, ...parsed.data });
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  redirect(`/tickets/${r.data.id}`);
}

export async function updateTicketAction(fd: FormData) {
  const uid = await userId();
  const ticketId = String(fd.get("ticketId"));
  const assignee = fd.get("assigneeId");
  await updateTicket({
    ticketId,
    userId: uid,
    status: z.nativeEnum(TicketStatus).optional().parse(opt(fd.get("status"))),
    priority: z.nativeEnum(Priority).optional().parse(opt(fd.get("priority"))),
    category: fd.has("category") ? (category.parse(opt(fd.get("category"))) ?? null) : undefined,
    assigneeId: assignee === null ? undefined : assignee === "" ? null : String(assignee),
  });
  revalidatePath(`/tickets/${ticketId}`);
}

export async function addCommentAction(fd: FormData) {
  const uid = await userId();
  const ticketId = String(fd.get("ticketId"));
  await addComment({ ticketId, userId: uid, text: String(fd.get("text") ?? "") });
  revalidatePath(`/tickets/${ticketId}`);
}

export async function escalateAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const uid = await userId();
  const ticketId = String(fd.get("ticketId"));
  const s = (k: string) => String(fd.get(k) ?? "");
  const r = await escalateTicket({
    ticketId,
    userId: uid,
    toUserId: s("toUserId"),
    what: s("what"),
    impact: s("impact"),
    tried: s("tried"),
    needed: s("needed"),
    deadline: s("deadline"),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath(`/tickets/${ticketId}`);
  return { ok: true };
}

export async function logEmailAction(input: { ticketId: string; template: string; subject: string; to: string }) {
  const uid = await userId();
  await logEmailPrepared({ ...input, userId: uid });
  revalidatePath(`/tickets/${input.ticketId}`);
}

export async function createKbAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const uid = await userId();
  const s = (k: string) => String(fd.get(k) ?? "");
  const r = await createKbArticle({
    userId: uid,
    title: s("title"),
    problem: s("problem"),
    cause: s("cause"),
    solution: s("solution"),
    tags: s("tags").split(","),
    locale: z.nativeEnum(Locale).catch("de").parse(s("locale")),
    ticketId: opt(fd.get("ticketId")) ?? null,
  });
  if (!r.ok) return { error: r.error };
  redirect(`/kb/${r.data.id}`);
}
