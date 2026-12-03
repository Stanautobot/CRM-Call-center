-- „Rückruf“ (CALLBACK) und „Termin“ (MEETING_SCHEDULED) zusammengelegt: es gibt nur noch „Termin“ mit Datum und Uhrzeit.
-- Der Enum-Wert CALLBACK bleibt (Kundenhistorie), wird aber nicht mehr vergeben. Offene Rückruf-Aufgaben bleiben bestehen.
UPDATE "Contact" SET "leadStatus" = 'MEETING_SCHEDULED' WHERE "leadStatus" = 'CALLBACK';
