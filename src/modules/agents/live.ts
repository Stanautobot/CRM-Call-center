import { prisma } from "@/lib/db";
import { contactName } from "@/modules/contacts/search";

export type LiveAgent = {
  id: string;
  name: string;
  extension: string | null;
  status: "AVAILABLE" | "ON_CALL" | "WRAP_UP" | "PAUSE" | "OFFLINE";
  statusSince: string;
  call: { direction: "INBOUND" | "OUTBOUND"; contact: string | null; e164: string } | null;
};

/** Aktueller Stand aller Agenten (für Live-Anzeige). */
export async function liveAgents(): Promise<LiveAgent[]> {
  const agents = await prisma.user.findMany({
    where: { role: "AGENT", active: true },
    orderBy: { name: "asc" },
    include: { calls: { where: { state: "IN_PROGRESS" }, include: { contact: true }, take: 1 } },
  });
  return agents.map((a) => ({
    id: a.id,
    name: a.name,
    extension: a.extension,
    status: a.status,
    statusSince: a.statusSince.toISOString(),
    call: a.calls[0]
      ? { direction: a.calls[0].direction, contact: a.calls[0].contact ? contactName(a.calls[0].contact) : null, e164: a.calls[0].e164 }
      : null,
  }));
}
