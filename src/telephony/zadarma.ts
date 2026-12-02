import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Zadarma API (https://zadarma.com/en/support/api/) — Signatur wie im offiziellen PHP-Client (github.com/zadarma/user-api-v1):
 *   Parameter nach Schlüssel sortieren → http_build_query (RFC 1738, Leerzeichen = „+“) → format=json gehört dazu
 *   Signatur = base64( HMAC-SHA1( methode + query + md5(query), SECRET ) )  (hex-Ausgabe von hash_hmac, wie in PHP)
 *   Header: „Authorization: KEY:SIGNATUR“
 * Testmodus: ZADARMA_SANDBOX=1 → https://api-sandbox.zadarma.com (wie $isSandbox im PHP-Client).
 * Schlüssel nur in Umgebungsvariablen (ZADARMA_API_KEY, ZADARMA_API_SECRET), nie in der Datenbank.
 */
export const ZADARMA_PROD = "https://api.zadarma.com";
export const ZADARMA_SANDBOX = "https://api-sandbox.zadarma.com";

export type ZadarmaConfig = { key: string; secret: string; sandbox: boolean; baseUrl: string };

export function zadarmaConfig(env: NodeJS.ProcessEnv = process.env): ZadarmaConfig | null {
  const key = env.ZADARMA_API_KEY?.trim();
  const secret = env.ZADARMA_API_SECRET?.trim();
  if (!key || !secret) return null;
  const sandbox = env.ZADARMA_SANDBOX === "1" || env.ZADARMA_SANDBOX === "true";
  return { key, secret, sandbox, baseUrl: sandbox ? ZADARMA_SANDBOX : ZADARMA_PROD };
}

/** PHP urlencode (RFC 1738): alles außer A–Z a–z 0–9 - _ . kodiert, Leerzeichen als „+“. */
export function phpUrlencode(s: string) {
  return encodeURIComponent(s)
    .replace(/[!'()*~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");
}

/** http_build_query nach ksort */
export function buildQuery(params: Record<string, string | number>) {
  return Object.keys(params)
    .sort()
    .map((k) => `${phpUrlencode(k)}=${phpUrlencode(String(params[k]))}`)
    .join("&");
}

/** PHP: base64_encode(hash_hmac('sha1', s, secret)) — hash_hmac liefert Hex-Text, der dann base64-kodiert wird. */
export function zadarmaHmac(s: string, secret: string) {
  return Buffer.from(createHmac("sha1", secret).update(s).digest("hex")).toString("base64");
}

export function signRequest(method: string, params: Record<string, string | number>, cfg: Pick<ZadarmaConfig, "key" | "secret">) {
  const query = buildQuery(params);
  const md5 = createHash("md5").update(query).digest("hex");
  return { query, authorization: `${cfg.key}:${zadarmaHmac(method + query + md5, cfg.secret)}` };
}

export type ZadarmaResult<T> = ({ ok: true } & T) | { ok: false; error: string; status?: number };

/** Aufruf einer API-Methode, z. B. "/v1/info/balance/". */
export async function zadarmaCall<T extends object>(
  cfg: ZadarmaConfig,
  method: string,
  params: Record<string, string | number> = {},
  httpMethod: "GET" | "POST" = "GET",
  fetchImpl: typeof fetch = fetch,
): Promise<ZadarmaResult<T>> {
  const p = { ...params, format: "json" };
  const { query, authorization } = signRequest(method, p, cfg);
  const url = cfg.baseUrl + method + (httpMethod === "GET" ? `?${query}` : "");
  try {
    const res = await fetchImpl(url, {
      method: httpMethod,
      headers: { Authorization: authorization, ...(httpMethod === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: httpMethod === "POST" ? query : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let json: { status?: string; message?: string } & Record<string, unknown>;
    try {
      json = JSON.parse(text);
    } catch {
      return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 200)}`, status: res.status };
    }
    if (json.status !== "success") return { ok: false, error: String(json.message ?? `HTTP ${res.status}`), status: res.status };
    return { ok: true, ...(json as unknown as T) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export const zadarmaBalance = (cfg: ZadarmaConfig, f?: typeof fetch) => zadarmaCall<{ balance: number; currency: string }>(cfg, "/v1/info/balance/", {}, "GET", f);
export const zadarmaSips = (cfg: ZadarmaConfig, f?: typeof fetch) => zadarmaCall<{ sips: { id: string; display_name: string; lines: number }[] }>(cfg, "/v1/sip/", {}, "GET", f);

export type ZadarmaStat = { id: string; sip: string; callstart: string; from: string | number; to: string | number; disposition?: string; billseconds: number; description?: string };
/** Gesamtstatistik (max. 1 Monat, max. 1000 Zeilen, 3 Anfragen/Minute). start/end: "YYYY-MM-DD HH:MM:SS". */
export const zadarmaStatistics = (cfg: ZadarmaConfig, start: string, end: string, f?: typeof fetch) =>
  zadarmaCall<{ start: string; end: string; stats: ZadarmaStat[] }>(cfg, "/v1/statistics/", { start, end }, "GET", f);

/**
 * Webhook-Signatur prüfen (Header „Signature“). Felder je Ereignis laut Dokumentation:
 * NOTIFY_START/NOTIFY_END: caller_id + called_did + call_start · NOTIFY_OUT_START/NOTIFY_OUT_END: internal + destination + call_start · NOTIFY_RECORD: pbx_call_id + call_id_with_rec
 */
export function verifyZadarmaWebhook(body: Record<string, string>, signature: string | null, secret: string) {
  if (!signature) return false;
  const e = body.event;
  const s =
    e === "NOTIFY_START" || e === "NOTIFY_END"
      ? (body.caller_id ?? "") + (body.called_did ?? "") + (body.call_start ?? "")
      : e === "NOTIFY_OUT_START" || e === "NOTIFY_OUT_END"
        ? (body.internal ?? "") + (body.destination ?? "") + (body.call_start ?? "")
        : e === "NOTIFY_RECORD"
          ? (body.pbx_call_id ?? "") + (body.call_id_with_rec ?? "")
          : null;
  if (s === null) return false;
  const a = Buffer.from(zadarmaHmac(s, secret));
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Rückruf / Click-to-Call (GET /v1/request/callback/): Zadarma ruft zuerst „from“ an (Durchwahl des Operators → Zoiper klingelt),
 * nach Annahme wird „to“ (Kunde) gewählt. sip = Durchwahl, deren Rufnummer/Aufnahme/Statistik gilt.
 * predicted: zuerst wird der Kunde angerufen und erst bei Annahme mit dem Operator verbunden.
 */
export const zadarmaCallback = (cfg: ZadarmaConfig, from: string, to: string, opt: { sip?: string; predicted?: boolean } = {}, f?: typeof fetch) =>
  zadarmaCall<{ from: string | number; to: string | number; time: number }>(
    cfg,
    "/v1/request/callback/",
    { from, to, ...(opt.sip ? { sip: opt.sip } : {}), ...(opt.predicted ? { predicted: "predicted" } : {}) },
    "GET",
    f,
  );

/** Durchwahlen der virtuellen Telefonanlage (GET /v1/pbx/internal/). */
export const zadarmaPbxExtensions = (cfg: ZadarmaConfig, f?: typeof fetch) => zadarmaCall<{ pbx_id: number; numbers: (number | string)[] }>(cfg, "/v1/pbx/internal/", {}, "GET", f);
