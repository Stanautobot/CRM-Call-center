/** Läuft einmal beim Serverstart (Next.js). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("./lib/env");
  const problems = checkEnv();
  if (problems.length) {
    const msg = `Konfiguration unsicher/unvollständig:\n - ${problems.join("\n - ")}`;
    if (process.env.NODE_ENV === "production" && process.env.SKIP_ENV_CHECK !== "1") {
      console.error(msg);
      process.exit(1);
    }
    console.warn(msg);
  }
}
