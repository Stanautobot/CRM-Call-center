import type { Channel, Prisma, Priority, TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { slaDueAt } from "@/config/sla";
import { CLOSED_STATUSES } from "./sla";

type Tx = Prisma.TransactionClient;
export type TicketError = "NOT_FOUND" | "INVALID" | "CLOSED";
export type Result<T> = { ok: true; data: T } | { ok: false; error: TicketError };

async function event(tx: Tx, ticketId: string, userId: string | null, type: string, data?: Prisma.InputJsonValue) {
  await tx.ticketEvent.create({ data: { ticketId, userId, type, data } });
}

export async function createTicket(input: {
  userId: string;
  subject: string;
  description?: string | null;
  category?: string | null;
  priority: Priority;
  channel?: Channel;
  contactId?: string | null;
  assigneeId?: string | null;
  callId?: string | null;
  now?: Date;
}): Promise<Result<{ id: string; number: number }>> {
  const subject = input.subject.trim();
  if (!subject) return { ok: false, error: "INVALID" };
  const now = input.now ?? new Date();

  let contactId = input.contactId ?? null;
  if (input.callId) {
    const call = await prisma.call.findUnique({ where: { id: input.callId } });
    if (!call) return { ok: false, error: "NOT_FOUND" };
    contactId ??= call.contactId;
  }

  const ticket = await prisma.$transaction(async (tx) => {
    const t = await tx.ticket.create({
      data: {
        subject,
        description: input.description?.trim() || null,
        category: input.category || null,
        priority: input.priority,
        channel: input.channel ?? "PHONE",
        status: "OPEN",
        slaDueAt: slaDueAt(input.priority, now),
        createdAt: now,
        contactId,
        assigneeId: input.assigneeId ?? input.userId,
      },
    });
    if (input.callId) await tx.call.update({ where: { id: input.callId }, data: { ticketId: t.id } });
    await event(tx, t.id, input.userId, "created", { priority: input.priority, callId: input.callId ?? null });
    return t;
  });
  await audit({ userId: input.userId, action: "create", entityType: "Ticket", entityId: ticket.id });
  return { ok: true, data: { id: ticket.id, number: ticket.number } };
}

/** Änderungen an einem Ticket; jede Änderung landet im Verlauf (TicketEvent). */
export async function updateTicket(input: {
  ticketId: string;
  userId: string;
  status?: TicketStatus;
  priority?: Priority;
  assigneeId?: string | null;
  category?: string | null;
}): Promise<Result<{ id: string }>> {
  const t = await prisma.ticket.findUnique({ where: { id: input.ticketId } });
  if (!t) return { ok: false, error: "NOT_FOUND" };
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const data: Prisma.TicketUpdateInput = {};
    if (input.status && input.status !== t.status) {
      data.status = input.status;
      if (CLOSED_STATUSES.includes(input.status) && !t.resolvedAt) data.resolvedAt = now;
      if (!CLOSED_STATUSES.includes(input.status)) data.resolvedAt = null; // wieder geöffnet
      await event(tx, t.id, input.userId, "status_changed", { from: t.status, to: input.status });
    }
    if (input.priority && input.priority !== t.priority) {
      data.priority = input.priority;
      // SLA neu ab Erstellung berechnen (Annahme, s. docs/decisions.md)
      data.slaDueAt = slaDueAt(input.priority, t.createdAt);
      await event(tx, t.id, input.userId, "priority_changed", { from: t.priority, to: input.priority });
    }
    if (input.assigneeId !== undefined && input.assigneeId !== t.assigneeId) {
      data.assignee = input.assigneeId ? { connect: { id: input.assigneeId } } : { disconnect: true };
      await event(tx, t.id, input.userId, "assigned", { from: t.assigneeId, to: input.assigneeId });
    }
    if (input.category !== undefined && input.category !== t.category) {
      data.category = input.category;
      await event(tx, t.id, input.userId, "category_changed", { from: t.category, to: input.category });
    }
    if (Object.keys(data).length) await tx.ticket.update({ where: { id: t.id }, data });
  });
  return { ok: true, data: { id: t.id } };
}

export async function addComment(input: { ticketId: string; userId: string; text: string }): Promise<Result<{ id: string }>> {
  const text = input.text.trim();
  if (!text) return { ok: false, error: "INVALID" };
  const t = await prisma.ticket.findUnique({ where: { id: input.ticketId } });
  if (!t) return { ok: false, error: "NOT_FOUND" };
  await prisma.$transaction((tx) => event(tx, t.id, input.userId, "comment", { text }));
  return { ok: true, data: { id: t.id } };
}

export type Escalation = { what: string; impact: string; tried: string; needed: string; deadline: string; toUserId: string };

/** Eskalation nach Vorlage: was ist passiert, Auswirkung, was versucht, was gebraucht wird, bis wann. */
export async function escalateTicket(input: { ticketId: string; userId: string } & Escalation): Promise<Result<{ id: string }>> {
  const fields = [input.what, input.impact, input.tried, input.needed, input.deadline].map((s) => s.trim());
  if (fields.some((f) => !f) || !input.toUserId) return { ok: false, error: "INVALID" };
  const t = await prisma.ticket.findUnique({ where: { id: input.ticketId } });
  if (!t) return { ok: false, error: "NOT_FOUND" };
  if (CLOSED_STATUSES.includes(t.status)) return { ok: false, error: "CLOSED" };
  const [what, impact, tried, needed, deadline] = fields;

  await prisma.$transaction(async (tx) => {
    await tx.ticket.update({ where: { id: t.id }, data: { status: "ESCALATED", assigneeId: input.toUserId } });
    await event(tx, t.id, input.userId, "escalated", { what, impact, tried, needed, deadline, from: t.assigneeId, to: input.toUserId });
  });
  await audit({ userId: input.userId, action: "escalate", entityType: "Ticket", entityId: t.id });
  return { ok: true, data: { id: t.id } };
}

export async function logEmailPrepared(input: { ticketId: string; userId: string; template: string; subject: string; to: string }) {
  const t = await prisma.ticket.findUnique({ where: { id: input.ticketId } });
  if (!t) return { ok: false as const, error: "NOT_FOUND" as const };
  await prisma.$transaction((tx) =>
    event(tx, t.id, input.userId, "email_prepared", { template: input.template, subject: input.subject, to: input.to }),
  );
  return { ok: true as const, data: { id: t.id } };
}

/** Wissensartikel aus gelöstem Ticket. */
export async function createKbArticle(input: {
  userId: string;
  title: string;
  problem: string;
  cause?: string | null;
  solution: string;
  tags: string[];
  locale?: "de" | "ru" | "en";
  ticketId?: string | null;
}): Promise<Result<{ id: string }>> {
  if (!input.title.trim() || !input.problem.trim() || !input.solution.trim()) return { ok: false, error: "INVALID" };
  const a = await prisma.$transaction(async (tx) => {
    const article = await tx.kbArticle.create({
      data: {
        title: input.title.trim(),
        problem: input.problem.trim(),
        cause: input.cause?.trim() || null,
        solution: input.solution.trim(),
        tags: [...new Set(input.tags.map((x) => x.trim().toLowerCase()).filter(Boolean))],
        locale: input.locale ?? "de",
        authorId: input.userId,
        tickets: input.ticketId ? { connect: { id: input.ticketId } } : undefined,
      },
    });
    if (input.ticketId) await event(tx, input.ticketId, input.userId, "kb_created", { articleId: article.id, title: article.title });
    return article;
  });
  return { ok: true, data: { id: a.id } };
}

export function searchKb(q: string) {
  const words = q.trim().split(/\s+/).filter(Boolean);
  return prisma.kbArticle.findMany({
    where: words.length
      ? {
          AND: words.map((w) => ({
            OR: [
              { title: { contains: w, mode: "insensitive" as const } },
              { problem: { contains: w, mode: "insensitive" as const } },
              { solution: { contains: w, mode: "insensitive" as const } },
              { tags: { has: w.toLowerCase() } },
            ],
          })),
        }
      : {},
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
}
