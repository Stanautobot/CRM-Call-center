import { prisma } from "@/lib/db";

/** Gemeinsame Daten für die Agenten-Seiten (Kopf, Bereich der Leads). */
export async function agentContext(user: { id: string; role: string }) {
  const [me, activeCalls, openTickets] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
    prisma.call.count({ where: { agentId: user.id, state: "IN_PROGRESS" } }),
    prisma.ticket.count({ where: { assigneeId: user.id, status: { notIn: ["RESOLVED", "CLOSED"] } } }),
  ]);
  // Agenten sehen ihre eigenen Leads, Supervisor/Admin alle
  const scope = user.role === "AGENT" ? { ownerId: user.id } : {};
  return { me, hasActiveCall: activeCalls > 0, openTickets, scope, showOwner: user.role !== "AGENT" };
}
