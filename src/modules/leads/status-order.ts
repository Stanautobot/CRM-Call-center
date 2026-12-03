import type { LeadStatus } from "@prisma/client";

/**
 * Reihenfolge der Lead-Status (ohne Datenbank, auch im Browser nutzbar).
 * „Termin“ (MEETING_SCHEDULED) ist der einzige Status für einen Rückruf: Datum und Uhrzeit werden beim Setzen gewählt.
 * Der frühere Status „Rückruf“ (CALLBACK) wird nicht mehr vergeben (Bestand per Migration auf „Termin“ umgestellt).
 */
export const CALLBACK_STATUS = "MEETING_SCHEDULED" as const satisfies LeadStatus;

/** Verkaufsablauf: von „Neu“ bis „Bestellung“ (zuletzt, grün). */
export const FLOW_STATUSES: LeadStatus[] = ["NEW", "NO_ANSWER", "MEETING_SCHEDULED", "INTERESTED", "EMAIL_SENT", "OFFER_SENT", "INVOICE_SENT", "WON"];
/** Abgeschlossen ohne Verkauf — getrennt hinter dem Ablauf. */
export const CLOSED_STATUSES: LeadStatus[] = ["NOT_INTERESTED", "WRONG_NUMBER", "DO_NOT_CALL"];

/** Startseite: Kacheln, „Bestellung“ (WON) zuletzt und grün. */
export const LEAD_BUCKETS: LeadStatus[] = FLOW_STATUSES;

/** Auswahl im Dropdown (manuell setzbar). NEW ist nur Ausgangszustand. */
export const MANUAL_STATUSES: LeadStatus[] = [...FLOW_STATUSES.filter((s) => s !== "NEW"), ...CLOSED_STATUSES];

/** Anzeige-Reihenfolge aller Status (Filter, Statistik): Ablauf bis „Bestellung“, danach die negativen. */
export const STATUS_ORDER: LeadStatus[] = [...FLOW_STATUSES, ...CLOSED_STATUSES];
