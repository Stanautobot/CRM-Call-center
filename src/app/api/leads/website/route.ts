import { timingSafeEqual } from "node:crypto";
import { createInboundLead } from "@/modules/leads/pool";

export const dynamic = "force-dynamic";

/**
 * Webformular → neuer Lead (Reiter „Leads from WS“, nicht zugewiesen).
 *   POST /api/leads/website  Authorization: Bearer $LEAD_WEBHOOK_SECRET
 *   JSON oder Formular: name | firstName + lastName, email, phone, message, product, locale (de/ru/en), consent (true/ja)
 * Mindestens Telefon oder E-Mail. Bekannter Kontakt → kein Duplikat, Nachricht als Kommentar.
 * Ohne gesetztes LEAD_WEBHOOK_SECRET (mind. 16 Zeichen) ist der Endpunkt deaktiviert.
 * Der Aufruf gehört auf den Server der Webseite (Secret nicht im Browser ausliefern).
 */
export async function POST(req: Request) {
  const secret = process.env.LEAD_WEBHOOK_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: Record<string, unknown> = {};
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) body = (await req.json()) as Record<string, unknown>;
    else body = Object.fromEntries((await req.formData()).entries()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }
  const s = (k: string) => (typeof body[k] === "string" || typeof body[k] === "number" ? String(body[k]).slice(0, 4000) : null);
  const r = await createInboundLead(
    "WEBSITE",
    { name: s("name"), firstName: s("firstName"), lastName: s("lastName"), email: s("email"), phone: s("phone"), message: s("message"), product: s("product"), locale: s("locale"), consent: s("consent") ?? (body.consent === true ? "true" : null) },
    { sourceRef: s("page") ?? "Webformular", proof: `Webformular ${new Date().toISOString()}${req.headers.get("x-forwarded-for") ? ` · IP ${req.headers.get("x-forwarded-for")}` : ""}` },
  );
  if (!r.ok) return Response.json({ error: "phone or email required" }, { status: 422 });
  return Response.json({ ok: true, customerNo: r.customerNo, existing: r.existing }, { status: r.existing ? 200 : 201 });
}
