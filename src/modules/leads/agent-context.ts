import { prisma } from "@/lib/db";

/** Gemeinsame Daten für die Agenten-Seiten (Kopf, Bereich der Leads). */
export async function agentContext(user: { id: string; role: string }) {
  const [me, activeCalls, openTickets] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.call.findFirst({ where: { agentId: user.id, state: "IN_PROGRESS" }, orderBy: { startedAt: "desc" }, select: { contactId: true, startedAt: true } }),
    prisma.ticket.count({ where: { assigneeId: user.id, status: { notIn: ["RESOLVED", "CLOSED"] } } }),
  ]);
  // Agenten sehen ihre eigenen Leads, Supervisor/Admin alle
  const scope = user.role === "AGENT" ? { ownerId: user.id } : {};
  const activeCall = activeCalls;
  return { me, hasActiveCall: !!activeCall, activeCallContactId: activeCall?.contactId ?? null, activeCallStartedAt: activeCall?.startedAt.toISOString() ?? null, openTickets, scope, showOwner: user.role !== "AGENT" };
}
