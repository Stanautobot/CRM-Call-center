import type { AgentStatus, Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * Einzige Stelle, die den Agentenstatus ändert:
 * schließt den offenen Verlaufseintrag und öffnet einen neuen.
 */
export async function changeStatus(tx: Tx, userId: string, status: AgentStatus, now: Date) {
  await tx.agentStatusLog.updateMany({ where: { userId, endedAt: null }, data: { endedAt: now } });
  await tx.agentStatusLog.create({ data: { userId, status, startedAt: now } });
  await tx.user.update({ where: { id: userId }, data: { status, statusSince: now } });
}
