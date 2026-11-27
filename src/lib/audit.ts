import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

/** DSGVO-Audit-Log: wer hat wann was angesehen/geändert. Fehler im Log blockieren nie die Aktion. */
export async function audit(entry: {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  meta?: Prisma.InputJsonValue;
  ip?: string | null;
}) {
  try {
    await prisma.auditLog.create({ data: { ...entry, userId: entry.userId ?? null } });
  } catch (e) {
    console.error("audit log failed", e);
  }
}
