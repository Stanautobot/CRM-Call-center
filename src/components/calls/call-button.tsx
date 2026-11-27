"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startCallAction } from "@/modules/calls/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type CallButtonLabels = { dial: string; noConsentConfirm: string; copied: string; errors: Record<string, string> };

/** Click-to-Call: legt Anruf im CRM an (Server prüft Sperrliste) und öffnet dann tel:-Link → Zoiper. */
export function CallButton({
  e164,
  display,
  contactId,
  campaignId,
  blocked,
  noConsent,
  labels,
  className,
}: {
  e164: string;
  display: string;
  contactId?: string | null;
  campaignId?: string | null;
  blocked?: boolean;
  noConsent?: boolean;
  labels: CallButtonLabels;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function onClick() {
    if (noConsent && !window.confirm(labels.noConsentConfirm)) return;
    setError(null);
    start(async () => {
      const res = await startCallAction({ number: e164, direction: "OUTBOUND", contactId, campaignId });
      if (!res.ok) {
        setError(labels.errors[res.error] ?? res.error);
        return;
      }
      if (res.data.copyText) {
        // Notlösung, falls das Softphone die Nummer aus dem Link nicht übernimmt: Strg+V in Zoiper
        try {
          await navigator.clipboard.writeText(res.data.copyText);
          setInfo(labels.copied.replace("{number}", res.data.copyText));
          setTimeout(() => setInfo(null), 4000);
        } catch {
          /* Zwischenablage nicht erlaubt — kein Problem */
        }
      }
      if (res.data.dialLink) {
        const a = document.createElement("a");
        a.href = res.data.dialLink;
        a.click();
      }
      router.refresh();
    });
  }

  return (
    <span className={cn("inline-flex flex-col", className)}>
      <span className="inline-flex items-center gap-2">
        <span className={cn("font-mono text-sm", blocked && "text-slate-400 line-through")}>{display}</span>
        <Button
          type="button"
          variant="outline"
          className="h-7 px-2 text-xs"
          onClick={onClick}
          disabled={pending || blocked}
          data-testid={`dial-${e164}`}
          aria-label={`${labels.dial} ${display}`}
        >
          📞 {labels.dial}
        </Button>
      </span>
      {error && (
        <span role="alert" className="text-xs text-red-600">
          {error}
        </span>
      )}
      {info && (
        <span role="status" className="text-xs text-green-700" data-testid="dial-copied">
          📋 {info}
        </span>
      )}
    </span>
  );
}
