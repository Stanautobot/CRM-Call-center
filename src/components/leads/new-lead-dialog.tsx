"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createLeadAction } from "@/modules/leads/status-actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export type NewLeadLabels = {
  button: string;
  title: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  language: string;
  save: string;
  cancel: string;
  openExisting: string;
  errors: Record<string, string>;
};

const leadUrl = (r: { id: string; customerNo: number }) => `/agent/leads?q=${r.customerNo}&open=${r.id}`;

/** Neuer Lead im Bereich „Leads“ (auch für unbekannte Anrufer: Nummer vorausgefüllt). Danach öffnet sich seine Karte. */
export function NewLeadDialog({ labels, phone, source, onClose }: { labels: NewLeadLabels; phone?: string; source?: "MANUAL" | "INBOUND_CALL"; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<{ id: string; customerNo: number } | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  function submit(fd: FormData) {
    setError(null);
    setExisting(null);
    start(async () => {
      const r = await createLeadAction({
        firstName: String(fd.get("firstName") ?? ""),
        lastName: String(fd.get("lastName") ?? ""),
        phone: String(fd.get("phone") ?? ""),
        email: String(fd.get("email") ?? ""),
        locale: String(fd.get("locale") ?? "de") as "de" | "ru" | "en",
        source: source ?? "MANUAL",
      });
      if (r.ok) {
        onClose();
        router.push(leadUrl(r));
        return;
      }
      setError((labels.errors[r.error] ?? r.error).replace("{no}", r.existing ? String(r.existing.customerNo) : ""));
      if (r.existing) setExisting(r.existing);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={labels.title} className="mt-12 w-full max-w-lg rounded-lg bg-white p-5 shadow-xl" data-testid="new-lead-dialog">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{labels.title}</h2>
          <button type="button" onClick={onClose} aria-label={labels.cancel} className="text-xl text-slate-400 hover:text-slate-700">
            ×
          </button>
        </div>
        <form action={submit} className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="nl-first">{labels.firstName}</Label>
            <Input id="nl-first" name="firstName" autoFocus />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nl-last">{labels.lastName}</Label>
            <Input id="nl-last" name="lastName" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nl-phone">{labels.phone}</Label>
            <Input id="nl-phone" name="phone" inputMode="tel" defaultValue={phone} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nl-email">{labels.email}</Label>
            <Input id="nl-email" name="email" type="email" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nl-locale">{labels.language}</Label>
            <select id="nl-locale" name="locale" defaultValue="de" className="h-9 w-full rounded-md border border-slate-300 bg-white px-2">
              <option value="de">Deutsch</option>
              <option value="ru">Русский</option>
              <option value="en">English</option>
            </select>
          </div>
          {error && (
            <p role="alert" className="text-red-600 sm:col-span-2">
              {error}{" "}
              {existing && (
                <button type="button" className="underline" onClick={() => (onClose(), router.push(leadUrl(existing)))}>
                  {labels.openExisting}
                </button>
              )}
            </p>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending} data-testid="new-lead-save">
              {labels.save}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              {labels.cancel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Knopf „+ Neuer Lead“ für den Reiter „Leads“. */
export function NewLeadButton({ labels }: { labels: NewLeadLabels }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} data-testid="new-lead">
        + {labels.button}
      </Button>
      {open && <NewLeadDialog labels={labels} onClose={() => setOpen(false)} />}
    </>
  );
}
