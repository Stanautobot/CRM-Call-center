import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";
import { canAccess, homeFor, isPublicPath } from "@/lib/rbac";

// Edge-kompatibler Teil (ohne Datenbank) — wird auch in der Middleware verwendet.
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 10 }, // 10 h = eine Schicht
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = (user as { role: Role }).role;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id as string;
      session.user.role = token.role as Role;
      return session;
    },
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      if (isPublicPath(pathname)) {
        if (pathname === "/login" && auth?.user) {
          return Response.redirect(new URL(homeFor(auth.user.role), request.nextUrl));
        }
        return true;
      }
      if (!auth?.user) return false; // → Weiterleitung zu /login
      if (pathname === "/") return Response.redirect(new URL(homeFor(auth.user.role), request.nextUrl));
      if (!canAccess(auth.user.role, pathname)) {
        return Response.redirect(new URL(`${homeFor(auth.user.role)}?forbidden=1`, request.nextUrl));
      }
      return true;
    },
  },
} satisfies NextAuthConfig;
