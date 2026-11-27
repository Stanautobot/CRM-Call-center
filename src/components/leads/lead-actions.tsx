"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { contactLeadAction } from "@/modules/leads/status-actions";
import { CallButton, type CallButtonLabels } from "@/components/calls/call-button";
import { ChatIcon, MailIcon, SmsIcon } from "./icons";

type Labels = { email: string; sms: string; whatsapp: string; noConsentMessage: string; noEmail: string; blocked: string; call: CallButtonLabels };
type Channel = "EMAIL" | "SMS" | "WHATSAPP";

function open(href: string, newTab = false) {
  const a = document.createElement("a");
  a.href = href;
  if (newTab) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  a.click();
}

/** Anrufen / E-Mail / SMS / WhatsApp für eine Zeile der Lead-Tabelle. */
export function LeadActions({
  contactId,
  e164,
  display,
  hasEmail,
  blocked,
  noConsent,
  labels,
}: {
  contactId: string;
  e164: string | null;
  display: string;
  hasEmail: boolean;
  blocked: boolean;
  noConsent: boolean;
  labels: Labels;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function go(channel: Channel) {
    let confirmed = false;
    if (noConsent) {
      if (!window.confirm(labels.noConsentMessage)) return;
      confirmed = true;
    }
    setMsg(null);
    start(async () => {
      const r = await contactLeadAction({ contactId, channel, confirmed });
      if (!r.ok) {
        setMsg(r.error === "DO_NOT_CALL" ? labels.blocked : r.error === "INVALID" ? labels.noEmail : r.error);
        return;
      }
      if (channel === "EMAIL") open(`mailto:${encodeURIComponent(r.target)}`);
      if (channel === "SMS") open(`sms:${r.target}`);
      if (channel === "WHATSAPP") open(`https://wa.me/${r.target.replace(/\D/g, "")}`, true);
      router.refresh();
    });
  }

  const btn = "inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-slate-100 disabled:opacity-30";
  return (
    <span className="relative inline-flex items-center gap-0.5" data-testid="lead-actions">
      {e164 && <CallButton compact e164={e164} display={display} contactId={contactId} blocked={blocked} noConsent={noConsent} labels={labels.call} />}
      <button type="button" className={`${btn} text-slate-700`} disabled={pending || !hasEmail} onClick={() => go("EMAIL")} aria-label={labels.email} title={hasEmail ? labels.email : labels.noEmail}>
        <MailIcon />
      </button>
      <button type="button" className={`${btn} text-sky-700`} disabled={pending || !e164 || blocked} onClick={() => go("SMS")} aria-label={labels.sms} title={blocked ? labels.blocked : labels.sms}>
        <SmsIcon />
      </button>
      <button type="button" className={`${btn} text-green-600`} disabled={pending || !e164 || blocked} onClick={() => go("WHATSAPP")} aria-label={labels.whatsapp} title={blocked ? labels.blocked : labels.whatsapp}>
        <ChatIcon />
      </button>
      {msg && (
        <span role="alert" className="absolute right-0 top-9 z-10 w-48 rounded border bg-white p-1.5 text-xs text-red-600 shadow">
          {msg}
        </span>
      )}
    </span>
  );
}
