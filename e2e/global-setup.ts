import { execSync } from "node:child_process";
import { E2E_DB } from "../playwright.config";
import { startSmtpSink } from "./smtp-sink";

export default function setup() {
  const env = { ...process.env, DATABASE_URL: E2E_DB };
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx prisma db seed", { env, stdio: "pipe" });
  // E-Mails des Servers landen in einem lokalen Test-Postfach (echter SMTP-Versand, aber nichts verlässt die Maschine)
  return startSmtpSink();
}
