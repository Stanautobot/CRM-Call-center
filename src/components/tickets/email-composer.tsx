"use client";

import { useState } from "react";
import { logEmailAction } from "@/modules/tickets/actions";
import { mailtoLink } from "@/modules/tickets/templates";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

type Rendered = Record<string, { subject: string; body: string }>;

export function EmailComposer({
  ticketId,
  to,
  rendered,
  labels,
}: {
  ticketId: string;
  to: string | null;
  rendered: Rendered;
  labels: { template: string; to: string; subject: string; body: string; open: string; noEmail: string; hint: string; templates: Record<string, string> };
}) {
  const keys = Object.keys(rendered);
  const [key, setKey] = useState(keys[0]);
  const [subject, setSubject] = useState(rendered[keys[0]].subject);
  const [body, setBody] = useState(rendered[keys[0]].body);

  function pick(k: string) {
    setKey(k);
    setSubject(rendered[k].subject);
    setBody(rendered[k].body);
  }

  async function open() {
    if (!to) return;
    const a = document.createElement("a");
    a.href = mailtoLink(to, subject, body);
    a.click();
    await logEmailAction({ ticketId, template: key, subject, to });
  }

  return (
    <div className="space-y-3 text-sm">
      {!to && <p className="text-amber-700">{labels.noEmail}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="tpl">{labels.template}</Label>
          <select id="tpl" value={key} onChange={(e) => pick(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2">
            {keys.map((k) => (
              <option key={k} value={k}>
                {labels.templates[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label>{labels.to}</Label>
          <p className="h-9 py-2 font-mono text-xs">{to ?? "—"}</p>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="mail-subject">{labels.subject}</Label>
        <Input id="mail-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="mail-body">{labels.body}</Label>
        <textarea
          id="mail-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={8}
          className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
        />
      </div>
      <p className="text-xs text-slate-500">{labels.hint}</p>
      <Button type="button" variant="outline" disabled={!to} onClick={open}>
        ✉ {labels.open}
      </Button>
    </div>
  );
}
