import type { AgentStatus, CallDirection, Disposition, Priority, TicketStatus } from "@prisma/client";

/*
 * Kennzahlen — Definitionen (auch in docs/decisions.md):
 *
 * Eingehend
 *  - verpasst   = eingehender Anruf ohne Agent oder mit Ergebnis „nicht erreicht“ (kommt i. d. R. aus dem Fonial-Journal)
 *  - bearbeitet = alle anderen eingehenden Anrufe
 *  - AHT        = Ø (Gesprächszeit + Nachbearbeitung) der bearbeiteten Anrufe
 *  - FCR        = Anteil bearbeiteter Anrufe, nach denen dieselbe Nummer innerhalb von 7 Tagen NICHT erneut anruft
 * Ausgehend
 *  - erreicht        = Ergebnis nicht in {keine Antwort, besetzt, Mailbox, falsche Nummer}
 *  - Erreichbarkeit  = erreicht / Wählversuche
 *  - Konversion      = Erfolg / erreicht
 *  - Anrufe pro Std. = ausgehende Anrufe / Produktivstunden (Status verfügbar, im Gespräch, Nachbearbeitung)
 * Tickets
 *  - SLA eingehalten = im Zeitraum gelöste Tickets mit resolvedAt ≤ slaDueAt
 */

export const NOT_REACHED: Disposition[] = ["NO_ANSWER", "BUSY", "VOICEMAIL", "WRONG_NUMBER"];
export const PRODUCTIVE: AgentStatus[] = ["AVAILABLE", "ON_CALL", "WRAP_UP"];
export const FCR_WINDOW_MS = 7 * 24 * 3600_000;

export type CallRow = {
  direction: CallDirection;
  agentId: string | null;
  e164: string;
  startedAt: Date;
  durationSec: number | null;
  wrapUpSec: number | null;
  disposition: Disposition | null;
};

export type StatusRow = { userId: string; status: AgentStatus; startedAt: Date; endedAt: Date | null };

export type TicketRow = {
  status: TicketStatus;
  priority: Priority;
  category: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
  slaDueAt: Date | null;
};

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function isMissedInbound(c: CallRow) {
  return c.direction === "INBOUND" && (!c.agentId || c.disposition === "NO_ANSWER");
}

/** @param laterInbound eingehende Anrufe bis 7 Tage nach Periodenende (für FCR) */
export function inboundMetrics(calls: CallRow[], laterInbound: CallRow[] = []) {
  const inbound = calls.filter((c) => c.direction === "INBOUND" && c.disposition !== null);
  const missed = inbound.filter(isMissedInbound);
  const handled = inbound.filter((c) => !isMissedInbound(c));
  const all = [...inbound, ...laterInbound];
  const resolvedFirstTime = handled.filter(
    (c) =>
      !all.some(
        (o) => o !== c && o.e164 === c.e164 && o.startedAt > c.startedAt && o.startedAt.getTime() - c.startedAt.getTime() <= FCR_WINDOW_MS,
      ),
  );
  return {
    total: inbound.length,
    handled: handled.length,
    missed: missed.length,
    missedRate: ratio(missed.length, inbound.length),
    ahtSec: avg(handled.map((c) => (c.durationSec ?? 0) + (c.wrapUpSec ?? 0))),
    fcrRate: ratio(resolvedFirstTime.length, handled.length),
  };
}

export function outboundMetrics(calls: CallRow[], productiveSec: number) {
  const out = calls.filter((c) => c.direction === "OUTBOUND" && c.disposition !== null);
  const reached = out.filter((c) => !NOT_REACHED.includes(c.disposition!));
  const success = out.filter((c) => c.disposition === "SUCCESS");
  return {
    attempts: out.length,
    reached: reached.length,
    contactRate: ratio(reached.length, out.length),
    success: success.length,
    conversionRate: ratio(success.length, reached.length),
    callsPerHour: productiveSec > 0 ? out.length / (productiveSec / 3600) : null,
    ahtSec: avg(reached.map((c) => (c.durationSec ?? 0) + (c.wrapUpSec ?? 0))),
  };
}

/** Produktivzeit je Agent (Sekunden) im Zeitraum [from, to) — offene Einträge laufen bis `now`. */
export function productiveSeconds(logs: StatusRow[], from: Date, to: Date, now: Date): Map<string, number> {
  const res = new Map<string, number>();
  for (const l of logs) {
    if (!PRODUCTIVE.includes(l.status)) continue;
    const s = Math.max(l.startedAt.getTime(), from.getTime());
    const e = Math.min((l.endedAt ?? now).getTime(), to.getTime(), now.getTime());
    if (e > s) res.set(l.userId, (res.get(l.userId) ?? 0) + (e - s) / 1000);
  }
  return res;
}

export function agentTable(
  agents: { id: string; name: string }[],
  calls: CallRow[],
  productive: Map<string, number>,
) {
  return agents.map((a) => {
    const mine = calls.filter((c) => c.agentId === a.id);
    const prod = productive.get(a.id) ?? 0;
    const inbound = inboundMetrics(mine);
    const outbound = outboundMetrics(mine, prod);
    return {
      id: a.id,
      name: a.name,
      inboundHandled: inbound.handled,
      outboundAttempts: outbound.attempts,
      reached: outbound.reached,
      success: outbound.success,
      conversionRate: outbound.conversionRate,
      callsPerHour: outbound.callsPerHour,
      ahtSec: avg(
        mine.filter((c) => c.disposition && !NOT_REACHED.includes(c.disposition) && !isMissedInbound(c)).map((c) => (c.durationSec ?? 0) + (c.wrapUpSec ?? 0)),
      ),
      productiveSec: prod,
    };
  });
}

const CLOSED: TicketStatus[] = ["RESOLVED", "CLOSED"];

/** @param tickets alle Tickets, die offen sind ODER im Zeitraum erstellt/gelöst wurden */
export function ticketMetrics(tickets: TicketRow[], from: Date, to: Date, now: Date) {
  const open = tickets.filter((t) => !CLOSED.includes(t.status));
  const inP = (d: Date | null) => !!d && d >= from && d < to;
  const created = tickets.filter((t) => inP(t.createdAt));
  const resolved = tickets.filter((t) => CLOSED.includes(t.status) && inP(t.resolvedAt));
  const withSla = resolved.filter((t) => t.slaDueAt);
  const cats = new Map<string, number>();
  for (const t of created) cats.set(t.category ?? "—", (cats.get(t.category ?? "—") ?? 0) + 1);
  return {
    openByPriority: (["P1", "P2", "P3", "P4"] as Priority[]).map((p) => ({ priority: p, count: open.filter((t) => t.priority === p).length })),
    open: open.length,
    overdue: open.filter((t) => t.slaDueAt && t.slaDueAt < now).length,
    created: created.length,
    resolved: resolved.length,
    slaMetRate: ratio(withSla.filter((t) => t.resolvedAt! <= t.slaDueAt!).length, withSla.length),
    avgResolutionSec: avg(resolved.map((t) => (t.resolvedAt!.getTime() - t.createdAt.getTime()) / 1000)),
    topCategories: [...cats.entries()]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
      .slice(0, 5),
  };
}
