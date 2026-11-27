"use client";

import { useActionState } from "react";
import { escalateAction } from "@/modules/tickets/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Labels = {
  what: string;
  impact: string;
  tried: string;
  needed: string;
  deadline: string;
  to: string;
  submit: string;
  allRequired: string;
};

export function EscalationForm({
  ticketId,
  users,
  defaultTo,
  labels,
}: {
  ticketId: string;
  users: { id: string; name: string; role: string }[];
  defaultTo?: string;
  labels: Labels;
}) {
  const [state, action, pending] = useActionState(escalateAction, undefined);
  const fields = ["what", "impact", "tried", "needed"] as const;
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="ticketId" value={ticketId} />
      {fields.map((f) => (
        <div key={f} className="space-y-1">
          <Label htmlFor={`esc-${f}`}>{labels[f]}</Label>
          <textarea id={`esc-${f}`} name={f} rows={2} required className="w-full rounded-md border border-slate-300 p-2" />
        </div>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="esc-deadline">{labels.deadline}</Label>
          <Input id="esc-deadline" name="deadline" required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="esc-to">{labels.to}</Label>
          <select id="esc-to" name="toUserId" defaultValue={defaultTo} required className="h-9 w-full rounded-md border border-slate-300 bg-white px-2">
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>
        </div>
      </div>
      {state?.error && (
        <p role="alert" className="text-red-600">
          {labels.allRequired}
        </p>
      )}
      <Button type="submit" variant="destructive" disabled={pending}>
        {labels.submit}
      </Button>
    </form>
  );
}
