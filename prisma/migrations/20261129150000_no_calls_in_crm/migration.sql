-- Anrufe werden nicht mehr im CRM erfasst: Klick auf „Anrufen“ öffnet nur Zoiper und vermerkt das im Kundenverlauf.
ALTER TYPE "ActivityType" ADD VALUE IF NOT EXISTS 'CALL_STARTED';

-- Bisherige (Demo-)Anrufe löschen; Tabelle bleibt für den späteren Import aus dem Fonial-Journal.
DELETE FROM "Call";

-- Niemand ist mehr „im Gespräch“ oder „in Nachbearbeitung“ — diese Status setzt das CRM nicht mehr.
UPDATE "User" SET status = 'AVAILABLE' WHERE status IN ('ON_CALL', 'WRAP_UP');
