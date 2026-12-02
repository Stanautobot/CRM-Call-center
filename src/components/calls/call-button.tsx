"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dialAction } from "@/modules/calls/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { PhoneIcon } from "@/components/leads/icons";

export type CallButtonLabels = { dial: string; noConsentConfirm: string; zadarmaRinging: string; zadarmaSandbox: string; copied: string; errors: Record<string, string> };

/** Click-to-Call: Server prüft Sperrliste/Einwilligung und vermerkt „Anruf gestartet“; danach übernimmt Zoiper (tel:/sip:-Link). */
export function CallButton({
  e164,
  display,
  contactId,
  campaignId,
  blocked,
  noConsent,
  labels,
  className,
  compact,
}: {
  e164: string;
  display: string;
  contactId?: string | null;
  campaignId?: string | null;
  blocked?: boolean;
  noConsent?: boolean;
  labels: CallButtonLabels;
  className?: string;
  /** nur Icon (Lead-Tabelle) */
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function onClick() {
    // keine Rückfrage mehr (Vorgabe des Auftraggebers: Kunden haben eingewilligt); ohne gespeicherte Einwilligung vermerkt der Server das in der Historie
    setError(null);
    const request = dialAction({ number: e164, contactId, campaignId });
    // Zwischenablage NOCH IM KLICK anstoßen (Safari & Co. erlauben das Kopieren nur direkt nach dem Klick, nicht nach der Server-Antwort).
    // Inhalt kommt aus der Antwort (gewähltes Nummernformat); ohne Nummer (Zadarma/Fehler) wird nichts kopiert.
    const copied = copyFromPromise(request.then((r) => (r.ok && !r.data.zadarma ? r.data.copyText : null)));
    start(async () => {
      const res = await request;
      if (!res.ok) {
        setError((labels.errors[res.error] ?? res.error) + ("detail" in res && res.detail ? ` — ${res.detail}` : ""));
        return;
      }
      if (res.data.zadarma) {
        // Zadarma verbindet: zuerst klingelt Zoiper des Operators, nach Annahme wird der Kunde gewählt
        setInfo(res.data.zadarma.sandbox ? labels.zadarmaSandbox : labels.zadarmaRinging);
        setTimeout(() => setInfo(null), 6000);
        router.refresh();
        return;
      }
      if (res.data.copyText && (await copied)) {
        // Falls Zoiper die Nummer aus dem Link nicht übernimmt: in Zoiper einfügen (Strg+V / ⌘+V)
        setInfo(`📋 ${labels.copied.replace("{number}", res.data.copyText)}`);
        setTimeout(() => setInfo(null), 8000);
      }
      if (res.data.dialLink) {
        const a = document.createElement("a");
        a.href = res.data.dialLink;
        a.click();
      }
      router.refresh();
    });
  }

  if (compact) {
    return (
      <span className={cn("relative inline-flex", className)}>
        <button
          type="button"
          onClick={onClick}
          disabled={pending || blocked}
          data-testid={`dial-${e164}`}
          aria-label={`${labels.dial} ${display}`}
          title={`${labels.dial} ${display}`}
          className="inline-flex h-8 w-7 items-center justify-center rounded-md text-stone-700 hover:bg-stone-100 disabled:opacity-30"
        >
          <PhoneIcon />
        </button>
        {(error || info) && (
          <span
            role={error ? "alert" : "status"}
            data-testid={info ? "dial-copied" : undefined}
            className={cn("absolute right-0 top-9 z-10 w-56 rounded border bg-white p-1.5 text-xs shadow", error ? "text-red-600" : "text-green-700")}
          >
            {error ?? info}
          </span>
        )}
      </span>
    );
  }

  return (
    <span className={cn("inline-flex flex-col", className)}>
      <span className="inline-flex items-center gap-2">
        <span className={cn("font-mono text-sm", blocked && "text-stone-400 line-through")}>{display}</span>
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
          {info}
        </span>
      )}
    </span>
  );
}

/** Text in die Zwischenablage — synchron im Klick gestartet, Inhalt folgt (ClipboardItem mit Promise); Rückfall: writeText. */
function copyFromPromise(text: Promise<string | null>): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const blob = text.then((t) => {
        if (!t) throw new Error("nichts zu kopieren");
        return new Blob([t], { type: "text/plain" });
      });
      return navigator.clipboard
        .write([new ClipboardItem({ "text/plain": blob })])
        .then(() => true)
        .catch(async () => {
          const t = await text;
          if (!t) return false;
          return navigator.clipboard.writeText(t).then(
            () => true,
            () => false,
          );
        });
    }
  } catch {
    /* ältere Browser */
  }
  return text.then((t) =>
    t
      ? navigator.clipboard.writeText(t).then(
          () => true,
          () => false,
        )
      : false,
  );
}
