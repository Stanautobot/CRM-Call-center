import { prisma } from "@/lib/db";
import { recycleRegulars } from "./regulars";

/** Gemeinsame Daten für die Agenten-Seiten (Kopf, Bereich der Leads). */
export async function agentContext(user: { id: string; role: string }) {
  // Stammkunden (30 Tage nach „Bestellung“) zurück in „Neue Leads“ — auch ohne Cron (z. B. Testumgebung)
  await recycleRegulars();
  const me = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  // Agenten sehen ihre eigenen Leads, Supervisor/Admin alle
  const scope = user.role === "AGENT" ? { ownerId: user.id } : {};
  return { me, scope, showOwner: user.role !== "AGENT" };
}
