/** Passwort der Demo-Benutzer (Seed). Steht öffentlich in README/Dokumentation. */
export const DEMO_PASSWORD = "demo1234";

/**
 * Anmeldung mit dem Demo-Passwort ist nur erlaubt, wenn ALLOW_DEMO_PASSWORD=1 (lokale Entwicklung, Tests).
 * Auf Servern (Vercel, VPS) nie setzen — sonst kann jeder mit admin@demo.local / demo1234 hinein.
 */
export function isDemoPassword(password: string, env: NodeJS.ProcessEnv = process.env) {
  return password === DEMO_PASSWORD && env.ALLOW_DEMO_PASSWORD !== "1";
}
