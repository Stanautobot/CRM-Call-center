import type { Role } from "@prisma/client";

/** Welche Rollen dürfen welchen Bereich öffnen. Reihenfolge: spezifischster Pfad zuerst. */
const RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin", roles: ["ADMIN"] },
  { prefix: "/supervisor", roles: ["SUPERVISOR", "ADMIN"] },
  { prefix: "/campaigns", roles: ["SUPERVISOR", "ADMIN"] },
  { prefix: "/import", roles: ["SUPERVISOR", "ADMIN"] },
  { prefix: "/dialer", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/deals", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/account", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/invoices", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/agent", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/contacts", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/calls", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/tickets", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
  { prefix: "/kb", roles: ["AGENT", "SUPERVISOR", "ADMIN"] },
];

// /api/internal/* prüft selbst ein Secret (Cron), daher ohne Login erreichbar
export const PUBLIC_PATHS = ["/login", "/api/auth", "/api/internal"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** true = Zugriff erlaubt. Pfade ohne Regel sind für alle angemeldeten Benutzer offen. */
export function canAccess(role: Role | undefined | null, pathname: string): boolean {
  if (!role) return false;
  const rule = RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
  return rule ? rule.roles.includes(role) : true;
}

/** Startseite nach dem Login je Rolle. */
export function homeFor(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "SUPERVISOR":
      return "/supervisor";
    default:
      return "/agent";
  }
}
