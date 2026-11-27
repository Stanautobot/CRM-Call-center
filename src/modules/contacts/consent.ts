import type { Consent, ConsentType } from "@prisma/client";

/** Gilt die letzte Einwilligung dieses Typs als erteilt? */
export function hasConsent(consents: Pick<Consent, "type" | "status" | "grantedAt">[], type: ConsentType = "CALLS") {
  const latest = consents.filter((c) => c.type === type).sort((a, b) => b.grantedAt.getTime() - a.grantedAt.getTime())[0];
  return latest?.status === "GRANTED";
}

/** Werbeanruf erlaubt? B2C nur mit Einwilligung (UWG §7), B2B (mutmaßliche Einwilligung) erlaubt. */
export function marketingCallAllowed(contact: { isB2C: boolean; consents: Pick<Consent, "type" | "status" | "grantedAt">[] }) {
  return contact.isB2C ? hasConsent(contact.consents, "CALLS") : true;
}
