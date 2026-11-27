import { beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { resetDb } from "@/test/db";
import { changeOwnPassword, createUser, generatePassword, resetPassword, setActive } from "./service";

describe("Benutzerverwaltung (DB)", () => {
  beforeEach(resetDb);

  it("Startpasswort: 14 Zeichen, ohne verwechselbare Zeichen", () => {
    const p = generatePassword();
    expect(p).toHaveLength(14);
    expect(p).not.toMatch(/[0O1lI]/);
  });

  it("anlegen, Dubletten ablehnen, Passwort funktioniert", async () => {
    const r = await createUser(null, { name: "Neue Agentin", email: " Neu@Firma.de ", role: "AGENT", extension: "110" });
    if (!r.ok) throw new Error(r.error);
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "neu@firma.de" } });
    expect(await bcrypt.compare(r.password, u.passwordHash)).toBe(true);
    expect(await createUser(null, { name: "X", email: "neu@firma.de", role: "AGENT" })).toEqual({ ok: false, error: "EMAIL_EXISTS" });
    expect(await createUser(null, { name: "X", email: "x@firma.de", role: "AGENT", extension: "110" })).toEqual({ ok: false, error: "EXTENSION_EXISTS" });
    expect(await createUser(null, { name: "X", email: "kaputt", role: "AGENT" })).toEqual({ ok: false, error: "INVALID" });
  });

  it("Passwort zurücksetzen, selbst ändern, deaktivieren (nicht sich selbst)", async () => {
    const admin = await createUser(null, { name: "Admin", email: "a@f.de", role: "ADMIN" });
    const agent = await createUser(null, { name: "Agent", email: "b@f.de", role: "AGENT" });
    if (!admin.ok || !agent.ok) throw new Error();
    const pw = await resetPassword(admin.id, agent.id);
    expect(await changeOwnPassword(agent.id, "falsch", "neuesPasswort123")).toEqual({ ok: false, error: "WRONG_PASSWORD" });
    expect(await changeOwnPassword(agent.id, pw, "kurz")).toEqual({ ok: false, error: "TOO_SHORT" });
    expect(await changeOwnPassword(agent.id, pw, "neuesPasswort123")).toEqual({ ok: true });
    expect(await setActive(admin.id, admin.id, false)).toEqual({ ok: false, error: "SELF" });
    await setActive(admin.id, agent.id, false);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).toMatchObject({ active: false, status: "OFFLINE" });
  });
});
