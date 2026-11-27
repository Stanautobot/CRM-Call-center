import { prisma } from "@/lib/db";

/** Leert alle Tabellen der Test-DB (nur wenn DB-Name auf _test endet). */
export async function resetDb() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/_test\b/.test(url)) throw new Error("resetDb nur gegen Test-Datenbank");
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

export async function makeAgent(name = "Test Agent", extension = "101") {
  return prisma.user.create({
    data: { name, email: `${name.replace(/\s/g, "").toLowerCase()}@test.local`, passwordHash: "x", role: "AGENT", status: "AVAILABLE", extension },
  });
}

export async function makeContact(e164: string, data: { firstName?: string; lastName?: string; consent?: boolean } = {}) {
  return prisma.contact.create({
    data: {
      firstName: data.firstName ?? "Max",
      lastName: data.lastName ?? "Mustermann",
      phones: { create: [{ e164, isPrimary: true }] },
      consents: data.consent ? { create: [{ type: "CALLS", status: "GRANTED", source: "Test" }] } : undefined,
    },
    include: { phones: true },
  });
}
