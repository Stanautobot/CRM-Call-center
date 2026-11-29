import { timingSafeEqual } from "node:crypto";
import { applyRetention } from "@/modules/privacy/service";
import { recycleRegulars } from "@/modules/leads/regulars";

export const dynamic = "force-dynamic";

/**
 * Aufbewahrungsfristen anwenden. Wird täglich vom Cron-Container aufgerufen:
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://app:3000/api/internal/retention
 * Ohne gesetztes CRON_SECRET ist der Endpunkt deaktiviert.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ok = secret.length >= 16 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("unauthorized", { status: 401 });
  const result = await applyRetention();
  const regulars = await recycleRegulars(); // Stammkunden nach 30 Tagen zurück in „Neue Leads“
  return Response.json({ ...result, regulars });
}
