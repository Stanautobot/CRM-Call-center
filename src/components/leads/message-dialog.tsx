"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/de";
import { confirmHandoffAction, draftMessageAction, prepareHandoffAction, sendMessageAction } from "@/modules/leads/status-actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export type MessageKind = "RECHNUNG" | "EMAIL" | "MAHNUNG" | "SMS" | "WHATSAPP" | "TRACKING" | "TRACKING_SMS" | "TRACKING_WHATSAPP";
type Draft = NonNullable<Awaited<ReturnType<typeof draftMessageAction>>>;
type Labels = Dictionary["dialog"] & { orderStatus: Dictionary["orderStatus"] };

const CHANNEL_NAME: Record<MessageKind, string> = { RECHNUNG: "E-Mail", EMAIL: "E-Mail", MAHNUNG: "E-Mail", SMS: "SMS", WHATSAPP: "WhatsApp", TRACKING: "E-Mail", TRACKING_SMS: "SMS", TRACKING_WHATSAPP: "WhatsApp" };

function openLink(href: string) {
  const a = document.createElement("a");
  a.href = href;
  if (href.startsWith("http")) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  a.click();
}

/**
 * Nachricht an einen Lead. Ist ein Versanddienst angebunden → „Senden“.
 * Sonst: ehrlicher Hinweis + Übergabe an das Programm des Agenten; als „gesendet“ gilt es erst nach Bestätigung.
 */
export function MessageDialog({
  contactId,
  kind,
  invoiceId,
  labels,
  onClose,
}: {
  contactId: string;
  kind: MessageKind;
  invoiceId?: string | null;
  labels: Labels;
  onClose: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [pending, start] = useTransition();
  const [handoffId, setHandoffId] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function load(order?: string | null) {
    start(async () => {
      const d = await draftMessageAction(contactId, kind, order, invoiceId ?? null);
      if (!d) return setResult({ ok: false, text: labels.errors.NOT_FOUND });
      setDraft(d);
      setSubject(d.subject ?? "");
      setBody(d.body);
      setOrderId(d.orderId);
    });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(), []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const err = (e: string, detail?: string) => (labels.errors[e as keyof typeof labels.errors] ?? e).replace("{detail}", detail ?? "");
  const hasSubject = kind === "EMAIL" || kind === "MAHNUNG" || kind === "RECHNUNG" || kind === "TRACKING";
  // E-Mail geht nur direkt aus dem CRM (Postfach des Operators) — keine Übergabe an ein E-Mail-Programm
  const isEmail = hasSubject;
  const input = () => ({ contactId, kind, subject: hasSubject ? subject : null, body, orderId, invoiceId: invoiceId ?? null, confirmedWithoutConsent: consent });

  function send() {
    start(async () => {
      const r = await sendMessageAction(input());
      setResult(r.ok ? { ok: true, text: draft?.simulated ? labels.simulatedOk : labels.sentOk } : { ok: false, text: err(r.error, "detail" in r ? r.detail : undefined) });
      router.refresh();
    });
  }
  function handoff() {
    start(async () => {
      const r = await prepareHandoffAction(input());
      if (!r.ok) return setResult({ ok: false, text: err(r.error) });
      openLink(r.link);
      setHandoffId(r.activityId);
      router.refresh();
    });
  }
  function confirm(sent: boolean) {
    if (!handoffId) return;
    if (!sent) return setResult({ ok: true, text: labels.preparedOnly });
    start(async () => {
      const r = await confirmHandoffAction(handoffId);
      setResult(r.ok ? { ok: true, text: labels.confirmedOk } : { ok: false, text: err(r.error) });
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-stone-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={labels.title[kind]} className="mt-10 w-full max-w-xl rounded-lg bg-white p-5 shadow-xl" data-testid="message-dialog">
        <div className="mb-3 flex items-center justify-between">
          <h2 className={`text-lg font-semibold ${kind === "MAHNUNG" ? "text-red-700" : ""}`}>{labels.title[kind]}</h2>
          <button type="button" onClick={onClose} aria-label={labels.close} className="text-xl text-stone-400 hover:text-stone-700">
            ×
          </button>
        </div>
        {!draft && !result && <p className="text-sm text-stone-500">…</p>}
        {draft && (
          <div className="space-y-3 text-sm">
            {draft.simulated && (
              <p role="note" className="rounded-md border border-orange-300 bg-orange-50 p-2 text-orange-900" data-testid="mail-demo">
                🧪 {labels.mailDemo}
              </p>
            )}
            {!draft.configured && (
              <p role="note" className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900" data-testid="not-configured">
                ⚠ {isEmail ? labels.emailNotConfigured : labels.notConfigured.replace("{channel}", CHANNEL_NAME[kind])}
              </p>
            )}
            <p>
              <span className="text-stone-500">{labels.to}: </span>
              <span className="font-mono">{draft.to ?? "—"}</span>
            </p>
            {kind === "MAHNUNG" && draft.orders.length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="msg-order">{labels.order}</Label>
                <select
                  id="msg-order"
                  value={orderId ?? ""}
                  onChange={(e) => load(e.target.value)}
                  className="h-9 w-full rounded-md border border-stone-300 bg-white px-2"
                >
                  {draft.orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.number} · {labels.orderStatus[o.status as keyof typeof labels.orderStatus]}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {hasSubject && (
              <div className="space-y-1">
                <Label htmlFor="msg-subject">{labels.subject}</Label>
                <Input id="msg-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="msg-body">{labels.message}</Label>
              <textarea id="msg-body" value={body} onChange={(e) => setBody(e.target.value)} rows={8} className="w-full rounded-md border border-stone-300 p-2" />
            </div>
            {draft.needsConsentConfirm && (
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
                {labels.consent}
              </label>
            )}
            {!handoffId && !result?.ok && (
              <div className="flex flex-wrap gap-2">
                {draft.configured || isEmail ? (
                  <Button
                    type="button"
                    onClick={send}
                    disabled={pending || !draft.to || !draft.configured}
                    variant={kind === "MAHNUNG" ? "destructive" : "default"}
                    data-testid="message-send"
                  >
                    {labels.send}
                  </Button>
                ) : (
                  <Button type="button" onClick={handoff} disabled={pending || !draft.to} variant="outline">
                    {labels.openIn[kind]}
                  </Button>
                )}
                <Button type="button" variant="ghost" onClick={onClose}>
                  {labels.close}
                </Button>
              </div>
            )}
            {handoffId && !result && (
              <div className="rounded-md border border-stone-200 p-2" data-testid="confirm-sent">
                <p className="mb-2">{labels.sentQuestion}</p>
                <div className="flex gap-2">
                  <Button type="button" onClick={() => confirm(true)} disabled={pending}>
                    {labels.yesSent}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => confirm(false)} disabled={pending}>
                    {labels.notSent}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        {result && (
          <div className="mt-3 space-y-2">
            <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-green-700" : "text-red-600"}`} data-testid="message-result">
              {result.text}
            </p>
            {result.ok && (
              <Button type="button" variant="outline" onClick={onClose}>
                {labels.close}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
