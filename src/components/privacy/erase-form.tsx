"use client";

import { useActionState, useState } from "react";
import { eraseContactAction } from "@/modules/privacy/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Labels = { erase: string; eraseHint: string; keepDnc: string; confirm: string; submit: string };

export function EraseForm({ contactId, labels }: { contactId: string; labels: Labels }) {
  const [state, action, pending] = useActionState(eraseContactAction, undefined);
  // kontrolliert, damit React das Feld nach einem Fehlversuch nicht leert
  const [confirm, setConfirm] = useState("");
  const [keepDnc, setKeepDnc] = useState(true);
  return (
    <details className="rounded-md border border-red-200 p-2">
      <summary className="cursor-pointer text-sm font-medium text-red-700">{labels.erase}</summary>
      <form action={action} className="mt-2 space-y-2 text-sm">
        <input type="hidden" name="contactId" value={contactId} />
        <p className="text-xs text-stone-600">{labels.eraseHint}</p>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="keepDnc" checked={keepDnc} onChange={(e) => setKeepDnc(e.target.checked)} className="mt-1" />
          {labels.keepDnc}
        </label>
        <label className="block">
          <span className="text-xs text-stone-500">{labels.confirm}</span>
          <Input name="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" aria-label={labels.confirm} />
        </label>
        {state?.error && (
          <p role="alert" className="text-xs text-red-600">
            {labels.confirm}
          </p>
        )}
        <Button type="submit" variant="destructive" disabled={pending}>
          {labels.submit}
        </Button>
      </form>
    </details>
  );
}
