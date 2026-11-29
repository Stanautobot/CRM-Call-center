import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";

/** Administrator weist einen Lead einem anderen Operator zu (offene Rückrufe gehen mit). */
export async function reassignLead(adminId: string, contactId: string, ownerId: string, now: Date = new Date()) {
  const [c, owner] = await Promise.all([
    prisma.contact.findFirst({ where: { id: contactId, deletedAt: null }, include: { owner: { select: { id: true, name: true } } } }),
    prisma.user.findFirst({ where: { id: ownerId, active: true }, select: { id: true, name: true } }),
  ]);
  if (!c) return { ok: false as const, error: "NOT_FOUND" as const };
  if (!owner) return { ok: false as const, error: "INVALID" as const };
  if (c.ownerId === owner.id) return { ok: true as const };
  await prisma.$transaction(async (tx) => {
    await tx.contact.update({ where: { id: c.id }, data: { ownerId: owner.id, lastActionAt: now } });
    await tx.task.updateMany({ where: { contactId: c.id, status: "OPEN" }, data: { assigneeId: owner.id } });
    await tx.activity.create({ data: { contactId: c.id, userId: adminId, type: "OWNER_CHANGE", data: { from: c.owner?.name ?? null, to: owner.name }, createdAt: now } });
  });
  await audit({ userId: adminId, action: "reassign", entityType: "Contact", entityId: c.id, meta: { from: c.ownerId, to: owner.id } });
  return { ok: true as const };
}
