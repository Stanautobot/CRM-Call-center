import { TZ } from "@/lib/format";

/** Offset von Europe/Berlin zu UTC in ms für einen Zeitpunkt (Sommer-/Winterzeit). */
function tzOffsetMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return asUtc - utcMs;
}

/** "2026-11-30" (Berliner Datum) → UTC-Zeitpunkt von 00:00 Berliner Zeit. */
export function berlinMidnight(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - tzOffsetMs(guess);
  return new Date(guess - tzOffsetMs(first));
}

/** Heutiges Datum in Berlin als "YYYY-MM-DD". */
export function berlinToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(now);
}

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type PeriodKey = "today" | "7d" | "30d" | "custom";
export type Period = { key: PeriodKey; fromDate: string; toDate: string; from: Date; to: Date };

/** Zeitraum aus URL-Parametern. `to` ist exklusiv (Mitternacht nach dem letzten Tag). */
export function resolvePeriod(p: { period?: string; from?: string; to?: string }, now: Date = new Date()): Period {
  const today = berlinToday(now);
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  let key = (p.period as PeriodKey) ?? "7d";
  let fromDate: string;
  let toDate: string;
  if (key === "custom" && p.from && iso.test(p.from)) {
    fromDate = p.from;
    toDate = p.to && iso.test(p.to) && p.to >= p.from ? p.to : today;
  } else {
    if (!["today", "7d", "30d"].includes(key)) key = "7d";
    toDate = today;
    fromDate = key === "today" ? today : addDays(today, key === "7d" ? -6 : -29);
  }
  return { key, fromDate, toDate, from: berlinMidnight(fromDate), to: berlinMidnight(addDays(toDate, 1)) };
}
