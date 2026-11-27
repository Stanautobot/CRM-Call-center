export const TZ = "Europe/Berlin";

export function dateTimeFormatter(locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: TZ });
}

export function timeFormatter(locale: string) {
  return new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: TZ });
}

/** 125 → "2:05", 3725 → "1:02:05" */
export function formatDuration(sec: number | null | undefined): string {
  if (sec == null) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? h + ":" : ""}${mm}:${String(s).padStart(2, "0")}`;
}
