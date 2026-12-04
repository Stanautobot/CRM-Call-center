import { defineConfig } from "@playwright/test";

// E2E läuft gegen eigene Datenbank + eigenen Port, damit Entwicklungsdaten unberührt bleiben.
export const E2E_DB = process.env.E2E_DATABASE_URL ?? "postgresql://crm:crm@localhost:5432/crm_e2e?schema=public";
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off", locale: "de-DE", timezoneId: "Europe/Berlin" },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: { DATABASE_URL: E2E_DB, AUTH_TRUST_HOST: "true", SKIP_ENV_CHECK: "1", ALLOW_DEMO_PASSWORD: "1", SMTP_HOST: "127.0.0.1", SMTP_PORT: "2525", SMTP_FROM: "crm@e2e.local" }, // Test-DB nutzt Standardpasswort
  },
});
