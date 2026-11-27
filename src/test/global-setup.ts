import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://crm:crm@localhost:5432/crm_test?schema=public";
  if (!/_test\b/.test(url)) throw new Error(`Test-DB muss "_test" im Namen haben: ${url}`);
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
}
