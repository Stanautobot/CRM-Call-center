import type { CampaignEntryStatus, Disposition } from "@prisma/client";

export type EntryUpdate = {
  status: CampaignEntryStatus;
  attempts: number;
  nextAttemptAt: Date | null;
  excludedReason?: string | null;
};

const DONE: Disposition[] = ["SUCCESS", "NOT_INTERESTED", "CONNECTED", "RESOLVED", "ESCALATED"];
const RETRY: Disposition[] = ["NO_ANSWER", "BUSY", "VOICEMAIL"];

/** Wie sich ein Anrufergebnis auf den Kampagnen-Eintrag auswirkt. */
export function entryAfterCall(
  d: Disposition,
  prev: { attempts: number },
  campaign: { maxAttempts: number; retryIntervalMin: number },
  now: Date,
  callbackAt?: Date | null,
): EntryUpdate {
  if (d === "DO_NOT_CALL") return { status: "EXCLUDED", attempts: prev.attempts + 1, nextAttemptAt: null, excludedReason: "DO_NOT_CALL" };
  if (d === "CALLBACK") {
    // Vereinbarter Rückruf zählt nicht gegen das Versuchslimit
    return { status: "CALLBACK", attempts: prev.attempts, nextAttemptAt: callbackAt ?? new Date(now.getTime() + 24 * 3600_000) };
  }
  const attempts = prev.attempts + 1;
  if (DONE.includes(d)) return { status: "DONE", attempts, nextAttemptAt: null };
  if (d === "WRONG_NUMBER") return { status: "FAILED", attempts, nextAttemptAt: null };
  if (RETRY.includes(d)) {
    if (attempts >= campaign.maxAttempts) return { status: "FAILED", attempts, nextAttemptAt: null };
    return { status: "PENDING", attempts, nextAttemptAt: new Date(now.getTime() + campaign.retryIntervalMin * 60_000) };
  }
  return { status: "DONE", attempts, nextAttemptAt: null };
}
