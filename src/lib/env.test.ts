import { describe, it, expect } from "vitest";
import { checkEnv } from "./env";

const good = { NODE_ENV: "production", DATABASE_URL: "postgresql://crm:Xk29fj3kLm@db:5432/crm", AUTH_SECRET: "a".repeat(20) + "Qw8Zr7Lp0Nb5Vc3" } as NodeJS.ProcessEnv;

describe("checkEnv", () => {
  it("gültige Produktionskonfiguration", () => expect(checkEnv(good)).toEqual([]));
  it("Platzhalter-Secret und Standardpasswort werden in Produktion abgelehnt", () => {
    const p = checkEnv({ ...good, AUTH_SECRET: "replace-with-random-string", DATABASE_URL: "postgresql://crm:crm@db:5432/crm" });
    expect(p).toHaveLength(2);
  });
  it("Entwicklung: kurze Werte erlaubt, fehlende nicht", () => {
    expect(checkEnv({ NODE_ENV: "development", DATABASE_URL: "x", AUTH_SECRET: "dev" } as NodeJS.ProcessEnv)).toEqual([]);
    expect(checkEnv({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toHaveLength(2);
  });
});
