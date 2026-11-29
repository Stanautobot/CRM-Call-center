import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { contactName, searchContacts } from "@/modules/contacts/search";

/** Schnellsuche für das Feld „Nummer des Anrufers“. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (q.trim().length < 3) return NextResponse.json([]);
  const contacts = await searchContacts(q, 8);
  const numbers = contacts.flatMap((c) => c.phones.map((p) => p.e164));
  const dnc = new Set((await prisma.doNotCall.findMany({ where: { e164: { in: numbers } } })).map((d) => d.e164));
  return NextResponse.json(
    contacts.map((c) => ({
      id: c.id,
      customerNo: c.customerNo,
      name: contactName(c),
      company: c.company?.name ?? null,
      phones: c.phones.map((p) => ({ e164: p.e164, dnc: dnc.has(p.e164) })),
    })),
  );
}
