"use client";

import { useActionState } from "react";
import type { Priority } from "@prisma/client";
import { createTicketAction } from "@/modules/tickets/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Labels = {
  subject: string;
  description: string;
  category: string;
  channel: string;
  triageHint: string;
  create: string;
  invalid: string;
  priorityHelp: Record<Priority, string>;
  categories: Record<string, string>;
  channels: Record<string, string>;
};

export function TicketForm({
  labels,
  defaults,
}: {
  labels: Labels;
  defaults: { contactId?: string; callId?: string; channel?: string; subject?: string };
}) {
  const [state, action, pending] = useActionState(createTicketAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="contactId" value={defaults.contactId ?? ""} />
      <input type="hidden" name="callId" value={defaults.callId ?? ""} />
      <div className="space-y-1">
        <Label htmlFor="subject">{labels.subject}</Label>
        <Input id="subject" name="subject" required maxLength={300} defaultValue={defaults.subject} autoFocus />
      </div>
      <div className="space-y-1">
        <Label htmlFor="description">{labels.description}</Label>
        <textarea id="description" name="description" rows={4} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium text-slate-700">{labels.triageHint}</legend>
        {(Object.keys(labels.priorityHelp) as Priority[]).map((p) => (
          <label key={p} className="flex items-center gap-2 text-sm">
            <input type="radio" name="priority" value={p} defaultChecked={p === "P3"} required />
            {labels.priorityHelp[p]}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="category">{labels.category}</Label>
          <select id="category" name="category" className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" defaultValue="GENERAL">
            {Object.entries(labels.categories).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="channel">{labels.channel}</Label>
          <select
            id="channel"
            name="channel"
            className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
            defaultValue={defaults.channel ?? "PHONE"}
          >
            {Object.entries(labels.channels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {labels.invalid}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {labels.create}
      </Button>
    </form>
  );
}
