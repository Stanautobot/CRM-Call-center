import type { CampaignEntryStatus, CampaignStatus, Consent } from "@prisma/client";
import { marketingCallAllowed } from "@/modules/contacts/consent";
import { TZ } from "@/lib/format";

/** Wochentag (1 = Mo … 7 = So) und Minuten seit Mitternacht in Europe/Berlin. */
export function berlinClock(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1;
  return { weekday, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

export type CampaignRules = {
  status: CampaignStatus;
  callWindowStart: string;
  callWindowEnd: string;
  callDays: number[];
  maxAttempts: number;
  startsAt?: Date | null;
  endsAt?: Date | null;
};

export function inCallWindow(c: CampaignRules, now: Date): boolean {
  if (c.status !== "ACTIVE") return false;
  if (c.startsAt && now < c.startsAt) return false;
  if (c.endsAt && now > c.endsAt) return false;
  const { weekday, minutes } = berlinClock(now);
  return c.callDays.includes(weekday) && minutes >= toMin(c.callWindowStart) && minutes < toMin(c.callWindowEnd);
}

/** Endgültige Ausschlussgründe — Eintrag wird auf EXCLUDED gesetzt. */
export type HardExclusion = "DO_NOT_CALL" | "NO_CONSENT" | "NO_PHONE" | "DELETED";
/** Vorübergehend nicht wählbar. */
export type Wait = "STATUS" | "MAX_ATTEMPTS" | "NOT_YET" | "LOCKED";

export const LOCK_TTL_MS = 15 * 60_000;

export type EntryInput = {
  status: CampaignEntryStatus;
  attempts: number;
  nextAttemptAt: Date | null;
  lockedById: string | null;
  lockedAt: Date | null;
  contact: {
    deletedAt: Date | null;
    isB2C: boolean;
    consents: Pick<Consent, "type" | "status" | "grantedAt">[];
    phones: { e164: string; isPrimary: boolean }[];
  };
};

/**
 * Prüft einen Kampagnen-Eintrag. Reihenfolge: harte Ausschlüsse (Recht!) vor allem anderen.
 * Rückgabe: { ok: true, e164 } oder Grund.
 */
export function checkEntry(
  e: EntryInput,
  dnc: Set<string>,
  campaign: Pick<CampaignRules, "maxAttempts">,
  now: Date,
  agentId?: string,
): { ok: true; e164: string } | { ok: false; exclude?: HardExclusion; wait?: Wait } {
  if (e.contact.deletedAt) return { ok: false, exclude: "DELETED" };
  const phones = [...e.contact.phones].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  if (phones.length === 0) return { ok: false, exclude: "NO_PHONE" };
  // Sperrliste: steht irgendeine Nummer des Kontakts darauf, wird der Kontakt nicht angerufen.
  if (phones.some((p) => dnc.has(p.e164))) return { ok: false, exclude: "DO_NOT_CALL" };
  if (!marketingCallAllowed(e.contact)) return { ok: false, exclude: "NO_CONSENT" };

  if (e.status !== "PENDING" && e.status !== "CALLBACK") return { ok: false, wait: "STATUS" };
  if (e.status === "PENDING" && e.attempts >= campaign.maxAttempts) return { ok: false, wait: "MAX_ATTEMPTS" };
  if (e.nextAttemptAt && e.nextAttemptAt > now) return { ok: false, wait: "NOT_YET" };
  const lockFresh = e.lockedAt && now.getTime() - e.lockedAt.getTime() < LOCK_TTL_MS;
  if (e.lockedById && lockFresh && e.lockedById !== agentId) return { ok: false, wait: "LOCKED" };
  return { ok: true, e164: phones[0].e164 };
}
