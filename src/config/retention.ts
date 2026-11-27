/**
 * Aufbewahrungsfristen (Monate). Vorschlagswerte — mit Datenschutzbeauftragtem abstimmen!
 * Überschreibbar per Umgebungsvariable.
 */
const num = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d);

export function retentionConfig(env: NodeJS.ProcessEnv = process.env) {
  return {
    /** Anrufe: Nummer + Notiz werden danach anonymisiert (Statistik bleibt) */
    callsMonths: num(env.RETENTION_CALLS_MONTHS, 24),
    /** Audit-Log */
    auditMonths: num(env.RETENTION_AUDIT_MONTHS, 24),
    /** Statusverlauf der Agenten */
    statusLogMonths: num(env.RETENTION_STATUSLOG_MONTHS, 12),
    /** Kontakte ohne jede Aktivität (Anruf, Ticket, Deal, Aufgabe, Änderung) werden gelöscht */
    inactiveContactMonths: num(env.RETENTION_INACTIVE_CONTACT_MONTHS, 24),
  };
}
