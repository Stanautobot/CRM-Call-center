import type { Dictionary } from "@/i18n/de";
import type { CallButtonLabels } from "./call-button";
import type { InboundLabels } from "./inbound-lookup";

export function callButtonLabels(t: Dictionary): CallButtonLabels {
  return { dial: t.call.dial, noConsentConfirm: t.call.noConsentConfirm, copied: t.account.dial.copied, errors: t.errors };
}

/** Labels für das Status-Dropdown (Lead-Status = Ergebnis eines laufenden Anrufs). */
export function leadStatusLabels(t: Dictionary) {
  return { status: t.home.status, callbackAt: t.home.callbackAt, ok: t.home.ok, confirmDnc: t.home.confirmDnc, callResult: t.home.callResult, inCall: t.home.inCall, names: t.leadStatus };
}

export function inboundLabels(t: Dictionary): InboundLabels {
  return { ...t.inbound, dnc: t.contacts.dnc, errors: t.errors };
}
