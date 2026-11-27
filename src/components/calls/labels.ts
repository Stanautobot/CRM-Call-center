import type { Dictionary } from "@/i18n/de";
import type { CallButtonLabels } from "./call-button";
import type { ActiveCallLabels } from "./active-call-panel";
import type { InboundLabels } from "./inbound-lookup";

export function callButtonLabels(t: Dictionary): CallButtonLabels {
  return { dial: t.call.dial, noConsentConfirm: t.call.noConsentConfirm, copied: t.account.dial.copied, errors: t.errors };
}

export function activeCallLabels(t: Dictionary): ActiveCallLabels {
  return { ...t.call, fromCall: t.tickets.fromCall, disposition: t.disposition, errors: t.errors };
}

export function inboundLabels(t: Dictionary): InboundLabels {
  return { ...t.inbound, dnc: t.contacts.dnc, errors: t.errors };
}
