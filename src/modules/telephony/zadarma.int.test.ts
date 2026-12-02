import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, makeContact } from "@/test/db";
import { zadarmaCheck, zadarmaRecentCalls } from "./zadarma";

const cfg = { key: "K", secret: "S", sandbox: true, baseUrl: "https://api-sandbox.zadarma.com" };
const api = (body: Record<string, unknown>) => (async () => new Response(JSON.stringify({ status: "success", ...body }))) as unknown as typeof fetch;

describe("Zadarma im CRM (nur lesen)", () => {
  beforeEach(resetDb);

  it("Anrufe der letzten Tage werden Leads über die Nummer zugeordnet (Zadarma liefert Nummern ohne „+“)", async () => {
    const c = await makeContact("+4935140001234", { firstName: "Anna", lastName: "Kunde" });
    const r = await zadarmaRecentCalls(7, cfg, new Date("2026-12-02T10:00:00Z"), api({
      stats: [
        { id: "1", sip: "523374", callstart: "2026-12-01 10:00:00", from: 523374, to: 4935140001234, disposition: "answered", billseconds: 75 },
        { id: "2", sip: "523374", callstart: "2026-12-01 11:00:00", from: 523374, to: 4930999999, billseconds: 0 },
      ],
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.calls[0]).toMatchObject({ disposition: "answered", seconds: 75, lead: { id: c.id, name: "Anna Kunde" } });
    expect(r.calls[1]).toMatchObject({ lead: null, disposition: "" }); // Zadarma liefert nicht immer einen Status
  });

  it("Verbindung prüfen: Guthaben und SIP-Nummern; ohne Schlüssel ehrlich „nicht eingerichtet“", async () => {
    expect(await zadarmaCheck(null)).toEqual({ ok: false, error: "NOT_CONFIGURED" });
    const f = (async (url: string) =>
      new Response(
        JSON.stringify(
          url.includes("/v1/sip/")
            ? { status: "success", sips: [{ id: "523374", display_name: "SIP", lines: 3 }] }
            : url.includes("/v1/pbx/internal/")
              ? { status: "success", pbx_id: 1, numbers: [100, 101] }
              : { status: "success", balance: 15.39, currency: "EUR" },
        ),
      )) as unknown as typeof fetch;
    expect(await zadarmaCheck(cfg, f)).toEqual({ ok: true, sandbox: true, balance: 15.39, currency: "EUR", sips: [{ id: "523374", name: "SIP" }], extensions: ["100", "101"] });
  });
});
