import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { audit } from "@/lib/audit";
import { zadarmaBalance, zadarmaConfig, zadarmaPbxExtensions, zadarmaSips, zadarmaStatistics, type ZadarmaConfig } from "@/telephony/zadarma";

/** Datum für die Statistik: "YYYY-MM-DD HH:MM:SS" in Berliner Zeit. */
function zdDate(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour === "24" ? "00" : p.hour}:${p.minute}:${p.second}`;
}

export function zadarmaMode(env: NodeJS.ProcessEnv = process.env) {
  const c = zadarmaConfig(env);
  return c ? (c.sandbox ? ("SANDBOX" as const) : ("LIVE" as const)) : ("OFF" as const);
}

/** Verbindung prüfen: Kontostand und SIP-Nummern (nur lesen). */
export async function zadarmaCheck(cfg: ZadarmaConfig | null = zadarmaConfig(), f?: typeof fetch) {
  if (!cfg) return { ok: false as const, error: "NOT_CONFIGURED" };
  const [b, s, x] = await Promise.all([zadarmaBalance(cfg, f), zadarmaSips(cfg, f), zadarmaPbxExtensions(cfg, f)]);
  if (!b.ok) return { ok: false as const, error: b.error };
  return {
    ok: true as const,
    sandbox: cfg.sandbox,
    balance: b.balance,
    currency: b.currency,
    sips: s.ok ? s.sips.map((v) => ({ id: v.id, name: v.display_name })) : [],
    extensions: x.ok ? (x.numbers ?? []).map(String) : [],
  };
}

/** Anrufe der letzten Tage aus Zadarma, mit zugeordnetem Lead (über die Telefonnummer). Nur lesen — nichts wird gespeichert. */
export async function zadarmaRecentCalls(days = 7, cfg: ZadarmaConfig | null = zadarmaConfig(), now = new Date(), f?: typeof fetch) {
  if (!cfg) return { ok: false as const, error: "NOT_CONFIGURED" };
  const r = await zadarmaStatistics(cfg, zdDate(new Date(now.getTime() - days * 86_400_000)), zdDate(now), f);
  if (!r.ok) return { ok: false as const, error: r.error };
  const stats = (r.stats ?? []).slice(0, 500);
  const num = (v: string | number) => normalizePhone(String(v));
  const numbers = [...new Set(stats.flatMap((s) => [num(s.to), num(s.from)]).filter((x): x is string => !!x))];
  const phones = await prisma.phone.findMany({
    where: { e164: { in: numbers }, contact: { deletedAt: null } },
    select: { e164: true, contact: { select: { id: true, customerNo: true, firstName: true, lastName: true, owner: { select: { name: true } } } } },
  });
  const byNumber = new Map(phones.map((p) => [p.e164, p.contact]));
  return {
    ok: true as const,
    calls: stats.map((s) => {
      const c = byNumber.get(num(s.to) ?? "") ?? byNumber.get(num(s.from) ?? "") ?? null;
      return {
        id: String(s.id),
        at: s.callstart,
        sip: s.sip,
        from: String(s.from),
        to: String(s.to),
        disposition: s.disposition ?? "",
        seconds: Number(s.billseconds) || 0,
        lead: c ? { id: c.id, customerNo: c.customerNo, name: [c.firstName, c.lastName].filter(Boolean).join(" "), owner: c.owner?.name ?? null } : null,
      };
    }),
  };
}

/** Administrator: Durchwahl der Zadarma-Telefonanlage je Operator (100, 101 …) — damit „Anrufen“ über Zadarma läuft. Leer = Zoiper-Link wie bisher. */
export async function setOperatorExtension(adminId: string, userId: string, extension: string) {
  const ext = extension.trim();
  if (ext && !/^[0-9]{2,8}$/.test(ext)) return { ok: false as const, error: "INVALID" as const };
  if (ext && (await prisma.user.findFirst({ where: { extension: ext, NOT: { id: userId } } }))) return { ok: false as const, error: "TAKEN" as const };
  await prisma.user.update({ where: { id: userId }, data: { extension: ext || null } });
  await audit({ userId: adminId, action: "set_extension", entityType: "User", entityId: userId, meta: { extension: ext || null } });
  return { ok: true as const };
}

export async function listOperatorExtensions() {
  return prisma.user.findMany({ where: { active: true, role: { in: ["AGENT", "SUPERVISOR", "ADMIN"] } }, select: { id: true, name: true, extension: true }, orderBy: [{ role: "asc" }, { name: "asc" }] });
}
