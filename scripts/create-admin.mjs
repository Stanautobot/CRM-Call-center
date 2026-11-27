// Ersten Administrator anlegen (Produktion, ohne Demo-Daten):
//   docker compose -f docker-compose.prod.yml exec app node scripts/create-admin.mjs admin@firma.de "Vorname Nachname"
// Das Startpasswort wird einmalig ausgegeben; danach unter „Mein Konto“ ändern.
import { randomInt } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const [email, ...nameParts] = process.argv.slice(2);
const name = nameParts.join(" ").trim();
if (!email || !name || !email.includes("@")) {
  console.error('Aufruf: node scripts/create-admin.mjs <email> "<Name>"');
  process.exit(1);
}
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const password = Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
const prisma = new PrismaClient();
try {
  const exists = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (exists) {
    console.error(`Benutzer ${email} existiert bereits.`);
    process.exit(1);
  }
  const u = await prisma.user.create({
    data: { email: email.toLowerCase(), name, role: "ADMIN", passwordHash: await bcrypt.hash(password, 12), languages: ["de"] },
  });
  await prisma.auditLog.create({ data: { action: "create", entityType: "User", entityId: u.id, meta: { role: "ADMIN", via: "create-admin" } } });
  console.log(`Administrator angelegt: ${email}\nStartpasswort (nur jetzt sichtbar): ${password}`);
} finally {
  await prisma.$disconnect();
}
