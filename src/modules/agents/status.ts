import type { AgentStatus, Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * Einzige Stelle, die den Agentenstatus ändert:
 * - schließt den offenen Verlaufseintrag und öffnet einen neuen,
 * - beim Verlassen der Nachbearbeitung wird deren Dauer am letzten Anruf gespeichert (für AHT).
 */
export async function changeStatus(tx: Tx, userId: string, status: AgentStatus, now: Date) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { status: true } });

  if (user.status === "WRAP_UP" && status !== "WRAP_UP") {
    const last = await tx.call.findFirst({
      where: { agentId: userId, state: "COMPLETED", wrapUpSec: null, endedAt: { not: null } },
      orderBy: { endedAt: "desc" },
    });
    if (last?.endedAt) {
      await tx.call.update({ where: { id: last.id }, data: { wrapUpSec: Math.max(0, Math.round((now.getTime() - last.endedAt.getTime()) / 1000)) } });
    }
  }

  await tx.agentStatusLog.updateMany({ where: { userId, endedAt: null }, data: { endedAt: now } });
  await tx.agentStatusLog.create({ data: { userId, status, startedAt: now } });
  await tx.user.update({ where: { id: userId }, data: { status, statusSince: now } });
}
