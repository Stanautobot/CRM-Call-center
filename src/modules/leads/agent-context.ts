import { prisma } from "@/lib/db";

/** Gemeinsame Daten für die Agenten-Seiten (Kopf, Bereich der Leads). */
export async function agentContext(user: { id: string; role: string }) {
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  // Agenten sehen ihre eigenen Leads, Supervisor/Admin alle
  const scope = user.role === "AGENT" ? { ownerId: user.id } : {};
  return { me, scope, showOwner: user.role !== "AGENT" };
}
