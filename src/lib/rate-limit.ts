/**
 * Begrenzung fehlgeschlagener Logins (im Speicher):
 * - pro E-Mail: 5 Fehlversuche in 15 min
 * - pro IP: 20 Fehlversuche in 15 min (ein ganzes Call-Center sitzt oft hinter einer IP)
 * Unbekannte IP wird nicht gezählt, sonst könnte ein Nutzer alle aussperren.
 * Reicht für eine App-Instanz; bei mehreren Instanzen in die Datenbank verlagern.
 */
const WINDOW_MS = 15 * 60_000;
const LIMITS = { email: 5, ip: 20 } as const;
const fails = new Map<string, number[]>();

export type LoginKey = { email: string; ip?: string | null };

function keys(k: LoginKey) {
  const out: { key: string; max: number }[] = [{ key: `email:${k.email}`, max: LIMITS.email }];
  if (k.ip && k.ip !== "unknown") out.push({ key: `ip:${k.ip}`, max: LIMITS.ip });
  return out;
}

function recent(key: string, now: number) {
  const list = (fails.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  fails.set(key, list);
  return list;
}

export function isBlocked(k: LoginKey, now = Date.now()) {
  return keys(k).some(({ key, max }) => recent(key, now).length >= max);
}

export function recordFailure(k: LoginKey, now = Date.now()) {
  for (const { key } of keys(k)) recent(key, now).push(now);
}

export function resetFailures(k: LoginKey) {
  fails.delete(`email:${k.email}`);
}
