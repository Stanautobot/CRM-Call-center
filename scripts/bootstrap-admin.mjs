// Administrator aus Umgebungsvariablen sichern (läuft bei jedem Vercel-Build, siehe package.json „vercel-build“):
//   ADMIN_BOOTSTRAP_EMAIL     z. B. inhaber@firma.de
//   ADMIN_BOOTSTRAP_PASSWORD  mind. 12 Zeichen, nicht das Demo-Passwort
// – Benutzer fehlt → wird als Administrator angelegt.
// – Benutzer existiert und hat noch das Demo-Passwort → bekommt dieses Passwort und die Rolle Administrator.
// – Sonst wird nichts geändert (ein später unter „Mein Konto“ geändertes Passwort bleibt).
// Ohne die beiden Variablen: nichts zu tun. Nach dem ersten Anmelden ADMIN_BOOTSTRAP_PASSWORD in Vercel wieder löschen.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const email = (process.env.ADMIN_BOOTSTRAP_EMAIL ?? "").trim().toLowerCase();
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
if (!email && !password) process.exit(0);
if (!email.includes("@") || password.length < 12 || password === "demo1234") {
  console.error("ADMIN_BOOTSTRAP: E-Mail und ein Passwort mit mindestens 12 Zeichen angeben — übersprungen.");
  process.exit(0);
}
const prisma = new PrismaClient();
try {
  const u = await prisma.user.findUnique({ where: { email } });
  if (!u) {
    const created = await prisma.user.create({
      data: { email, name: "Administrator", role: "ADMIN", passwordHash: await bcrypt.hash(password, 12), languages: ["de", "ru"] },
    });
    await prisma.auditLog.create({ data: { action: "create", entityType: "User", entityId: created.id, meta: { role: "ADMIN", via: "bootstrap-admin" } } });
    console.log(`ADMIN_BOOTSTRAP: Administrator ${email} angelegt.`);
  } else if (await bcrypt.compare("demo1234", u.passwordHash)) {
    await prisma.user.update({ where: { id: u.id }, data: { role: "ADMIN", active: true, passwordHash: await bcrypt.hash(password, 12) } });
    await prisma.auditLog.create({ data: { action: "password_reset", entityType: "User", entityId: u.id, meta: { via: "bootstrap-admin" } } });
    console.log(`ADMIN_BOOTSTRAP: Demo-Passwort von ${email} ersetzt.`);
  } else {
    console.log(`ADMIN_BOOTSTRAP: ${email} hat bereits ein eigenes Passwort — nichts geändert.`);
  }
} finally {
  await prisma.$disconnect();
}
