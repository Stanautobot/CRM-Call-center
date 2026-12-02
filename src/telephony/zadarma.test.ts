import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { buildQuery, phpUrlencode, signRequest, verifyZadarmaWebhook, zadarmaCall, zadarmaConfig, zadarmaHmac } from "./zadarma";

const cfg = { key: "KEY", secret: "SECRET", sandbox: true, baseUrl: "https://api-sandbox.zadarma.com" };

describe("Zadarma API", () => {
  it("Konfiguration aus Umgebungsvariablen; Testmodus = Sandbox-Adresse", () => {
    expect(zadarmaConfig({} as NodeJS.ProcessEnv)).toBeNull();
    expect(zadarmaConfig({ ZADARMA_API_KEY: "k", ZADARMA_API_SECRET: "s", ZADARMA_SANDBOX: "1" } as unknown as NodeJS.ProcessEnv)?.baseUrl).toBe("https://api-sandbox.zadarma.com");
    expect(zadarmaConfig({ ZADARMA_API_KEY: "k", ZADARMA_API_SECRET: "s" } as unknown as NodeJS.ProcessEnv)?.baseUrl).toBe("https://api.zadarma.com");
  });

  it("Query wie PHP http_build_query (ksort, RFC 1738)", () => {
    expect(phpUrlencode("a b~*'")).toBe("a+b%7E%2A%27");
    expect(buildQuery({ to: "2026-01-02 10:00:00", format: "json", from: 49 })).toBe("format=json&from=49&to=2026-01-02+10%3A00%3A00");
  });

  it("Signatur = base64(hex(HMAC-SHA1(methode + query + md5(query))))", () => {
    const { query, authorization } = signRequest("/v1/info/balance/", { format: "json" }, cfg);
    const md5 = createHash("md5").update(query).digest("hex");
    const hex = createHmac("sha1", "SECRET").update("/v1/info/balance/" + query + md5).digest("hex");
    expect(authorization).toBe("KEY:" + Buffer.from(hex).toString("base64"));
  });

  it("Aufruf: GET mit signierter Query, Fehler der API ehrlich weitergegeben", async () => {
    let seen: { url: string; auth: string } | null = null;
    const ok = (async (url: string, init: RequestInit) => {
      seen = { url, auth: (init.headers as Record<string, string>).Authorization };
      return new Response(JSON.stringify({ status: "success", balance: 15.39, currency: "EUR" }));
    }) as unknown as typeof fetch;
    const r = await zadarmaCall<{ balance: number }>(cfg, "/v1/info/balance/", {}, "GET", ok);
    expect(r).toMatchObject({ ok: true, balance: 15.39 });
    expect(seen!.url).toBe("https://api-sandbox.zadarma.com/v1/info/balance/?format=json");
    expect(seen!.auth).toBe(signRequest("/v1/info/balance/", { format: "json" }, cfg).authorization);
    const bad = (async () => new Response(JSON.stringify({ status: "error", message: "Not authorized" }), { status: 401 })) as unknown as typeof fetch;
    expect(await zadarmaCall(cfg, "/v1/sip/", {}, "GET", bad)).toEqual({ ok: false, error: "Not authorized", status: 401 });
  });

  it("Webhook-Signatur je Ereignis", () => {
    const body = { event: "NOTIFY_OUT_END", internal: "100", destination: "4935112345", call_start: "2026-12-02 10:00:00" };
    const sig = zadarmaHmac("100" + "4935112345" + "2026-12-02 10:00:00", "SECRET");
    expect(verifyZadarmaWebhook(body, sig, "SECRET")).toBe(true);
    expect(verifyZadarmaWebhook({ ...body, destination: "1" }, sig, "SECRET")).toBe(false);
    expect(verifyZadarmaWebhook(body, null, "SECRET")).toBe(false);
  });
});
