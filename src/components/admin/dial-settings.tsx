"use client";

import { useActionState, useState } from "react";
import type { DialScheme } from "@prisma/client";
import { setDialSchemeAction } from "@/modules/users/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Labels = Record<DialScheme, string> & {
  intro: string;
  scheme: string;
  save: string;
  saved: string;
  testTitle: string;
  testHint: string;
  testNumber: string;
  open: string;
  invalid: string;
};

const PREFIX: Record<DialScheme, string> = { TEL: "tel:", SIP: "sip:", CALLTO: "callto:" };

export function DialSettings({ current, labels }: { current: DialScheme; labels: Labels }) {
  const [state, action, pending] = useActionState(setDialSchemeAction, undefined);
  const [scheme, setScheme] = useState<DialScheme>(current);
  const [number, setNumber] = useState("");
  const [error, setError] = useState(false);

  function test() {
    // einfache Normalisierung für den Test: 0… → +49…
    const digits = number.replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^0/, "+49");
    if (!/^\+[1-9]\d{6,14}$/.test(digits)) return setError(true);
    setError(false);
    const a = document.createElement("a");
    a.href = `${PREFIX[scheme]}${digits}`;
    a.click();
  }

  return (
    <div className="space-y-4 text-sm">
      <p className="text-slate-600">{labels.intro}</p>
      <form action={action} className="space-y-2">
        <fieldset className="space-y-1">
          <legend className="font-medium text-slate-700">{labels.scheme}</legend>
          {(["TEL", "SIP", "CALLTO"] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="dialScheme" value={s} checked={scheme === s} onChange={() => setScheme(s)} />
              <span className="font-mono">{labels[s]}</span>
            </label>
          ))}
        </fieldset>
        <Button type="submit" disabled={pending}>
          {labels.save}
        </Button>
        {state?.ok && (
          <span role="status" className="ml-3 text-green-700">
            {labels.saved}
          </span>
        )}
      </form>
      <div className="rounded-md border border-slate-200 p-3">
        <p className="mb-1 font-medium">{labels.testTitle}</p>
        <p className="mb-2 text-xs text-slate-500">{labels.testHint}</p>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="dial-test">{labels.testNumber}</Label>
            <Input id="dial-test" value={number} onChange={(e) => setNumber(e.target.value)} inputMode="tel" className="w-56" />
          </div>
          <Button type="button" variant="outline" onClick={test}>
            {labels.open} ({PREFIX[scheme]})
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {labels.invalid}
          </p>
        )}
      </div>
    </div>
  );
}
