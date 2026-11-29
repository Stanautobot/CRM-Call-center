-- Neue Regel: offene Rückruf-Erinnerungen gibt es nur für Leads im Status „Rückruf“.
-- Ältere Erinnerungen von Leads mit anderem Status gelten als erledigt.
UPDATE "Task" t SET status = 'DONE', "doneAt" = NOW()
FROM "Contact" c
WHERE t."contactId" = c.id AND t.type = 'CALLBACK' AND t.status = 'OPEN' AND c."leadStatus" <> 'CALLBACK';
