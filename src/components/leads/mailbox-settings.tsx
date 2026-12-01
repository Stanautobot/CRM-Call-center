"use client";

import { useState, useTransition } from "react";
import { setMailFromAction } from "@/modules/messages/sender-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Row = { id: string; name: string; role: string; mailFrom: string | null };
type L = { title: string; hint: string; address: string; save: string; saved: string; companyFallback: string; errors: { INVALID: string; DOMAIN: string } };

/** Administrator: eigenes Postfach je Operator (Absender- und Antwortadresse seiner E-Mails aus dem CRM). */
export function MailboxSettings({ rows, labels, company, domains }: { rows: Row[]; labels: L; company: string | null; domains: string | null }) {
  return (
    <section className="mt-8 rounded-lg border border-stone-200 bg-white p-4" data-testid="mailboxes">
      <h2 className="text-lg font-semibold">✉️ {labels.title}</h2>
      <p className="mt-1 text-xs text-stone-500">{labels.hint.replace("{domains}", domains ?? "—").replace("{company}", company ?? "—")}</p>
      <div className="mt-3 divide-y">
        {rows.map((r) => (
          <MailboxRow key={r.id} row={r} labels={labels} company={company} />
        ))}
      </div>
    </section>
  );
}

function MailboxRow({ row, labels, company }: { row: Row; labels: L; company: string | null }) {
  const [value, setValue] = useState(row.mailFrom ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2 py-2 text-sm"
      data-mailbox={row.name}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await setMailFromAction(row.id, value);
          setMsg(r.ok ? { ok: true, text: labels.saved } : { ok: false, text: labels.errors[r.error] });
        });
      }}
    >
      <span className="w-44 shrink-0 font-medium">{row.name}</span>
      <Input
        type="email"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setMsg(null);
        }}
        placeholder={company ? `${labels.companyFallback}: ${company}` : labels.address}
        aria-label={`${labels.address} ${row.name}`}
        className="w-72"
      />
      <Button type="submit" variant="outline" disabled={pending || value.trim() === (row.mailFrom ?? "")}>
        {labels.save}
      </Button>
      {msg && (
        <span role="status" className={msg.ok ? "text-xs text-green-700" : "text-xs text-red-600"}>
          {msg.text}
        </span>
      )}
    </form>
  );
}
