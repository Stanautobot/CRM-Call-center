"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import type { DialNumberFormat, DialScheme } from "@prisma/client";
import { setDialPrefsAction } from "@/modules/users/actions";
import { dialVariants, type DialPrefs } from "@/telephony/dial";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/cn";

type Labels = Record<DialScheme | DialNumberFormat, string> & {
  intro: string;
  scheme: string;
  format: string;
  sipDomain: string;
  sipDomainHint: string;
  copyOnDial: string;
  save: string;
  saved: string;
  testTitle: string;
  testHint: string;
  testNumber: string;
  open: string;
  use: string;
  current: string;
  invalid: string;
};

/** einfache Normalisierung im Browser: 0351… → +49351…, 0049… → +49… */
function toE164(input: string) {
  const s = input.replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^0/, "+49");
  return /^\+[1-9]\d{6,14}$/.test(s) ? s : null;
}

export function DialSettings({ current, copyOnDial, labels }: { current: DialPrefs; copyOnDial: boolean; labels: Labels }) {
  const [state, action, pending] = useActionState(setDialPrefsAction, undefined);
  const [prefs, setPrefs] = useState<DialPrefs>(current);
  const [copy, setCopy] = useState(copyOnDial);
  const [number, setNumber] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const e164 = toE164(number);
  const variants = useMemo(() => (e164 ? dialVariants(e164, prefs.sipDomain) : []), [e164, prefs.sipDomain]);
  const same = (v: DialPrefs) => v.scheme === prefs.scheme && v.format === prefs.format && (v.scheme !== "SIP" || (v.sipDomain ?? null) === (prefs.sipDomain || null));

  function open(link: string) {
    const a = document.createElement("a");
    a.href = link;
    a.click();
  }
  function use(v: DialPrefs) {
    setPrefs((p) => ({ ...p, scheme: v.scheme, format: v.format, sipDomain: v.scheme === "SIP" ? v.sipDomain ?? "" : p.sipDomain }));
    setTimeout(() => formRef.current?.requestSubmit(), 0); // direkt speichern
  }

  const select = "h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";
  return (
    <div className="space-y-4 text-sm">
      <p className="text-slate-600">{labels.intro}</p>
      <form ref={formRef} action={action} className="space-y-3" data-testid="dial-form">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-medium text-slate-700">{labels.scheme}</span>
            <select name="dialScheme" value={prefs.scheme} onChange={(e) => setPrefs({ ...prefs, scheme: e.target.value as DialScheme })} className={select}>
              {(["SIP", "TEL", "CALLTO"] as const).map((s) => (
                <option key={s} value={s}>
                  {labels[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700">{labels.format}</span>
            <select name="dialFormat" value={prefs.format} onChange={(e) => setPrefs({ ...prefs, format: e.target.value as DialNumberFormat })} className={select}>
              {(["NATIONAL", "INTL00", "E164"] as const).map((f) => (
                <option key={f} value={f}>
                  {labels[f]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="space-y-1">
          <Label htmlFor="sipDomain">{labels.sipDomain}</Label>
          <Input
            id="sipDomain"
            name="sipDomain"
            value={prefs.sipDomain ?? ""}
            onChange={(e) => setPrefs({ ...prefs, sipDomain: e.target.value })}
            placeholder="z. B. sip.anbieter.de"
            autoComplete="off"
          />
          <p className="text-xs text-slate-500">{labels.sipDomainHint}</p>
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="copyOnDial" checked={copy} onChange={(e) => setCopy(e.target.checked)} className="mt-1" />
          {labels.copyOnDial}
        </label>
        <Button type="submit" disabled={pending}>
          {labels.save}
        </Button>
        {state?.ok && (
          <span role="status" className="ml-3 text-green-700">
            {labels.saved}
          </span>
        )}
        {state?.error && (
          <span role="alert" className="ml-3 text-red-600">
            {labels.sipDomain}?
          </span>
        )}
      </form>

      <div className="rounded-md border border-slate-200 p-3">
        <p className="mb-1 font-medium">{labels.testTitle}</p>
        <p className="mb-2 text-xs text-slate-500">{labels.testHint}</p>
        <div className="mb-3 space-y-1">
          <Label htmlFor="dial-test">{labels.testNumber}</Label>
          <Input id="dial-test" value={number} onChange={(e) => setNumber(e.target.value)} inputMode="tel" className="w-56" />
          {number && !e164 && (
            <p role="alert" className="text-xs text-red-600">
              {labels.invalid}
            </p>
          )}
        </div>
        {variants.length > 0 && (
          <ul className="divide-y rounded border border-slate-200" data-testid="dial-variants">
            {variants.map((v) => (
              <li key={v.link} className={cn("flex flex-wrap items-center gap-2 px-2 py-1.5", same(v) && "bg-green-50")}>
                <code className="flex-1 break-all text-xs">{v.link}</code>
                {same(v) && <span className="text-xs text-green-700">✓ {labels.current}</span>}
                <Button type="button" variant="outline" className="h-7 px-2 text-xs" onClick={() => open(v.link)}>
                  {labels.open}
                </Button>
                <Button type="button" variant="ghost" className="h-7 px-2 text-xs underline" onClick={() => use(v)} aria-label={`${labels.use}: ${v.link}`}>
                  {labels.use}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
