import { defineConfig } from "vitest/config";
import path from "node:path";

// Integrationstests (*.int.test.ts) laufen gegen eine eigene Test-Datenbank, nie gegen die Entwicklungsdaten.
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://crm:crm@localhost:5432/crm_test?schema=public";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "prisma/**/*.test.ts"],
    environment: "node",
    env: { DATABASE_URL: TEST_DB },
    globalSetup: ["src/test/global-setup.ts"],
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
