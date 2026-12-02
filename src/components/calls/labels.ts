import type { Dictionary } from "@/i18n/de";
import type { CallButtonLabels } from "./call-button";

export function callButtonLabels(t: Dictionary): CallButtonLabels {
  return { dial: t.call.dial, noConsentConfirm: t.call.noConsentConfirm, zadarmaRinging: t.call.zadarmaRinging, zadarmaSandbox: t.call.zadarmaSandbox, copied: t.account.dial.copied, errors: t.errors };
}

/** Labels für das Status-Dropdown . */
export function leadStatusLabels(t: Dictionary) {
  return { status: t.home.status, callbackAt: t.home.callbackAt, ok: t.home.ok, confirmDnc: t.home.confirmDnc, pickResult: t.dialer.pickResult, changeTermin: t.home.changeTermin, groups: t.home.statusGroups, names: t.leadStatus };
}
