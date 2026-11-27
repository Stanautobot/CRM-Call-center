/**
 * Prüft beim Start die Konfiguration. In Produktion bricht der Start bei unsicheren Werten ab,
 * statt still mit Demo-Einstellungen zu laufen.
 */
export function checkEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  const problems: string[] = [];
  const prod = env.NODE_ENV === "production";
  if (!env.DATABASE_URL) problems.push("DATABASE_URL fehlt");
  const secret = env.AUTH_SECRET ?? "";
  if (!secret) problems.push("AUTH_SECRET fehlt");
  else if (prod && (secret.length < 32 || /replace|change|secret|demo/i.test(secret)))
    problems.push("AUTH_SECRET ist zu kurz oder ein Platzhalter (mind. 32 Zeichen, z. B. `openssl rand -base64 32`)");
  if (prod && /:(crm|change-me|postgres|password)@/.test(env.DATABASE_URL ?? "")) problems.push("Datenbank-Passwort ist ein Standard-/Platzhalterwert");
  return problems;
}
