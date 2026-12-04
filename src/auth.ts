import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authConfig } from "./auth.config";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { isBlocked, recordFailure, resetFailures } from "@/lib/rate-limit";
import { isDemoPassword } from "@/lib/demo-password";

const schema = z.object({ email: z.string().email(), password: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = schema.safeParse(raw);
        if (!parsed.success) throw new CredentialsSignin();
        const email = parsed.data.email.toLowerCase();
        const ip = request?.headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
        const keys = { email, ip };
        if (isBlocked(keys)) {
          await audit({ action: "login_blocked", entityType: "User", meta: { email }, ip });
          throw new CredentialsSignin();
        }
        // Öffentlich bekanntes Demo-Passwort nur lokal/in Tests (ALLOW_DEMO_PASSWORD=1) — nie auf einem Server mit echten Daten
        if (isDemoPassword(parsed.data.password)) {
          recordFailure(keys);
          await audit({ action: "login_demo_password_blocked", entityType: "User", meta: { email }, ip });
          throw new CredentialsSignin();
        }
        const user = await prisma.user.findUnique({ where: { email } });
        const ok = user?.active && (await bcrypt.compare(parsed.data.password, user.passwordHash));
        if (!user || !ok) {
          recordFailure(keys);
          await audit({ userId: user?.id, action: "login_failed", entityType: "User", meta: { email }, ip });
          throw new CredentialsSignin();
        }
        resetFailures(keys);
        await audit({ userId: user.id, action: "login", entityType: "User", entityId: user.id, ip });
        return { id: user.id, name: user.name, email: user.email, role: user.role };
      },
    }),
  ],
});
