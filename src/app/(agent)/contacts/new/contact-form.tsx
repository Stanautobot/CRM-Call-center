"use client";

import { useActionState } from "react";
import Link from "next/link";
import { createContactAction } from "@/modules/contacts/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Labels = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  language: string;
  source: string;
  notes: string;
  save: string;
  openExisting: string;
  errors: Record<string, string>;
  sources: Record<string, string>;
};

export function ContactForm({ labels, defaults }: { labels: Labels; defaults: { phone?: string; source?: string } }) {
  const [state, action, pending] = useActionState(createContactAction, undefined);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="firstName">{labels.firstName}</Label>
        <Input id="firstName" name="firstName" autoFocus />
      </div>
      <div className="space-y-1">
        <Label htmlFor="lastName">{labels.lastName}</Label>
        <Input id="lastName" name="lastName" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="phone">{labels.phone}</Label>
        <Input id="phone" name="phone" inputMode="tel" defaultValue={defaults.phone} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="email">{labels.email}</Label>
        <Input id="email" name="email" type="email" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="locale">{labels.language}</Label>
        <select id="locale" name="locale" className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm">
          <option value="de">Deutsch</option>
          <option value="ru">Русский</option>
          <option value="en">English</option>
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="source">{labels.source}</Label>
        <select
          id="source"
          name="source"
          defaultValue={defaults.source ?? "MANUAL"}
          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
        >
          {Object.entries(labels.sources).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="notes">{labels.notes}</Label>
        <textarea id="notes" name="notes" rows={3} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-red-600 sm:col-span-2">
          {labels.errors[state.error]}{" "}
          {state.existingId && (
            <Link href={`/contacts/${state.existingId}`} className="underline">
              {labels.openExisting}
            </Link>
          )}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {labels.save}
        </Button>
      </div>
    </form>
  );
}
