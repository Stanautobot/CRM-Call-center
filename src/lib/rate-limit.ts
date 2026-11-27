/**
 * Einfache Begrenzung fehlgeschlagener Logins (im Speicher, pro E-Mail und pro IP).
 * Reicht für eine App-Instanz; bei mehreren Instanzen in die Datenbank verlagern.
 */
const WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 5;
const fails = new Map<string, number[]>();

function recent(key: string, now: number) {
  const list = (fails.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  fails.set(key, list);
  return list;
}

export function isBlocked(keys: string[], now = Date.now()) {
  return keys.some((k) => recent(k, now).length >= MAX_FAILS);
}

export function recordFailure(keys: string[], now = Date.now()) {
  for (const k of keys) recent(k, now).push(now);
}

export function resetFailures(keys: string[]) {
  for (const k of keys) fails.delete(k);
}
