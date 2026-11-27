import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { fmt, getDictionary } from "@/i18n";
import { formatPhone } from "@/lib/phone";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CallButton } from "@/components/calls/call-button";
import { callButtonLabels } from "@/components/calls/labels";
import { contactName, searchContacts } from "@/modules/contacts/search";
import { marketingCallAllowed } from "@/modules/contacts/consent";

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; erased?: string }> }) {
  const user = await requireRole("AGENT", "SUPERVISOR", "ADMIN");
  const { t } = await getDictionary();
  const sp = await searchParams;
  const q = sp.q ?? "";
  const found = await searchContacts(q, 50);
  const contacts = await prisma.contact.findMany({
    where: { id: { in: found.map((c) => c.id) } },
    include: { consents: true },
  });
  const consentById = new Map(contacts.map((c) => [c.id, marketingCallAllowed(c)]));
  const dnc = new Set(
    (await prisma.doNotCall.findMany({ where: { e164: { in: found.flatMap((c) => c.phones.map((p) => p.e164)) } } })).map((d) => d.e164),
  );

  return (
    <AppShell user={user}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t.contacts.title}</h1>
        <Link href="/contacts/new" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
          + {t.contacts.new}
        </Link>
      </div>
      {sp.erased === "1" && (
        <p role="status" className="mb-4 rounded-md bg-green-50 px-4 py-2 text-sm text-green-800" data-testid="erased">
          {t.privacy.done}
        </p>
      )}
      <form className="mb-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={t.contacts.search} aria-label={t.contacts.search} autoFocus />
        <Button type="submit">{t.contacts.searchButton}</Button>
      </form>
      <p className="mb-2 text-sm text-slate-500">{fmt(t.contacts.results, { count: found.length })}</p>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-2">{t.contacts.name}</th>
              <th className="px-4 py-2">{t.contacts.phone}</th>
              <th className="px-4 py-2">{t.contacts.source}</th>
              <th className="px-4 py-2">{t.contacts.consent}</th>
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="contacts-table">
            {found.map((c) => {
              const phone = c.phones[0];
              const consent = consentById.get(c.id) ?? false;
              return (
                <tr key={c.id}>
                  <td className="px-4 py-2">
                    <Link href={`/contacts/${c.id}`} className="font-medium hover:underline">
                      {contactName(c)}
                    </Link>
                    {c.company && <span className="block text-xs text-slate-500">{c.company.name}</span>}
                  </td>
                  <td className="px-4 py-2">
                    {phone ? (
                      <CallButton
                        e164={phone.e164}
                        display={formatPhone(phone.e164)}
                        contactId={c.id}
                        blocked={dnc.has(phone.e164)}
                        noConsent={!consent}
                        labels={callButtonLabels(t)}
                      />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2">{t.source[c.source]}</td>
                  <td className="px-4 py-2">
                    {phone && dnc.has(phone.e164) ? (
                      <Badge className="bg-red-100 text-red-800">{t.contacts.dnc}</Badge>
                    ) : consent ? (
                      <Badge className="bg-green-100 text-green-800">✓</Badge>
                    ) : (
                      <Badge className="bg-amber-100 text-amber-800">{t.contacts.noConsent}</Badge>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
