import { describe, expect, it } from "vitest";
import { isDemoPassword } from "./demo-password";

describe("Demo-Passwort", () => {
  it("auf Servern gesperrt, nur mit ALLOW_DEMO_PASSWORD=1 erlaubt", () => {
    expect(isDemoPassword("demo1234", {} as NodeJS.ProcessEnv)).toBe(true);
    expect(isDemoPassword("demo1234", { DEMO_SEED: "1" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(isDemoPassword("demo1234", { ALLOW_DEMO_PASSWORD: "1" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(isDemoPassword("Ein-eigenes-Passwort-2026", {} as NodeJS.ProcessEnv)).toBe(false);
  });
});
