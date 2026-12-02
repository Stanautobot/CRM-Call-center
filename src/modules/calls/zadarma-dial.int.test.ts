import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb, makeAgent, makeContact } from "@/test/db";
import { dial } from "./service";
import { setOperatorExtension } from "@/modules/telephony/zadarma";

describe("„Anrufen“ über Zadarma (Rückruf: zuerst Operator, dann Kunde)", () => {
  let agentId: string;
  let contactId: string;
  const seen: URL[] = [];
  const ok = (async (url: string) => (seen.push(new URL(url)), new Response(JSON.stringify({ status: "success", from: 100, to: 4935140001234, time: 1 })))) as unknown as typeof fetch;

  beforeEach(async () => {
    await resetDb();
    seen.length = 0;
    agentId = (await makeAgent("Jonas", "100")).id;
    contactId = (await makeContact("+4935140001234", { lastName: "Kunde" })).id;
    process.env.ZADARMA_API_KEY = "K";
    process.env.ZADARMA_API_SECRET = "S";
    process.env.ZADARMA_SANDBOX = "1";
  });
  afterEach(() => {
    delete process.env.ZADARMA_API_KEY;
    delete process.env.ZADARMA_API_SECRET;
    delete process.env.ZADARMA_SANDBOX;
  });

  it("mit Durchwahl: Zadarma-API wird aufgerufen, kein Zoiper-Link, Historie vermerkt Zadarma", async () => {
    const r = await dial({ agentId, number: "0351 40001234", fetchImpl: ok });
    expect(r).toMatchObject({ ok: true, data: { dialLink: null, zadarma: { sandbox: true }, contactId } });
    expect(seen[0].origin + seen[0].pathname).toBe("https://api-sandbox.zadarma.com/v1/request/callback/");
    expect(Object.fromEntries(seen[0].searchParams)).toMatchObject({ from: "100", to: "4935140001234", sip: "100", format: "json" });
    const a = await prisma.activity.findFirstOrThrow({ where: { contactId, type: "CALL_STARTED" } });
    expect(a.data).toMatchObject({ via: "zadarma", extension: "100", sandbox: true });
  });

  it("Fehler von Zadarma: ehrlich gemeldet, kein Eintrag „Anruf gestartet“", async () => {
    const bad = (async () => new Response(JSON.stringify({ status: "error", message: "Wrong parameter from" }))) as unknown as typeof fetch;
    expect(await dial({ agentId, number: "0351 40001234", fetchImpl: bad })).toEqual({ ok: false, error: "ZADARMA", detail: "Wrong parameter from" });
    expect(await prisma.activity.count({ where: { type: "CALL_STARTED" } })).toBe(0);
  });

  it("ohne Durchwahl: wie bisher Zoiper-Link, Zadarma wird nicht aufgerufen", async () => {
    await setOperatorExtension(agentId, agentId, "");
    const r = await dial({ agentId, number: "0351 40001234", fetchImpl: ok });
    expect(r.ok && r.data.dialLink).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  it("Durchwahl setzen: nur Ziffern, nicht doppelt", async () => {
    const other = await makeAgent("Anna", "101");
    expect(await setOperatorExtension(agentId, other.id, "100")).toEqual({ ok: false, error: "TAKEN" });
    expect(await setOperatorExtension(agentId, other.id, "1a")).toEqual({ ok: false, error: "INVALID" });
    expect(await setOperatorExtension(agentId, other.id, "102")).toEqual({ ok: true });
  });
});
