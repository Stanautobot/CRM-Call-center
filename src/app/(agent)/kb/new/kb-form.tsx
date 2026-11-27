"use client";

import { useActionState } from "react";
import { createKbAction } from "@/modules/tickets/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Labels = {
  articleTitle: string;
  problem: string;
  cause: string;
  solution: string;
  tags: string;
  language: string;
  save: string;
  invalid: string;
};
type Defaults = { ticketId?: string; title?: string; problem?: string; solution?: string; tags?: string; locale?: string };

export function KbForm({ labels, defaults }: { labels: Labels; defaults: Defaults }) {
  const [state, action, pending] = useActionState(createKbAction, undefined);
  const area = "w-full rounded-md border border-slate-300 p-2 text-sm";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="ticketId" value={defaults.ticketId ?? ""} />
      <div className="space-y-1">
        <Label htmlFor="kb-title">{labels.articleTitle}</Label>
        <Input id="kb-title" name="title" required defaultValue={defaults.title} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="kb-problem">{labels.problem}</Label>
        <textarea id="kb-problem" name="problem" required rows={3} className={area} defaultValue={defaults.problem} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="kb-cause">{labels.cause}</Label>
        <textarea id="kb-cause" name="cause" rows={2} className={area} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="kb-solution">{labels.solution}</Label>
        <textarea id="kb-solution" name="solution" required rows={5} className={area} defaultValue={defaults.solution} />
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <div className="space-y-1">
          <Label htmlFor="kb-tags">{labels.tags}</Label>
          <Input id="kb-tags" name="tags" defaultValue={defaults.tags} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="kb-locale">{labels.language}</Label>
          <select id="kb-locale" name="locale" defaultValue={defaults.locale ?? "de"} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
            <option value="de">Deutsch</option>
            <option value="ru">Русский</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>
      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {labels.invalid}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {labels.save}
      </Button>
    </form>
  );
}
