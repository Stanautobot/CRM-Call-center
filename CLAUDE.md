# Hinweise für die Weiterentwicklung

## Wo neue Funktionen hingehören (Vorgabe des Auftraggebers, 2026-11-29)

- **Neue Funktionen und Änderungen am Arbeitsablauf nur im Bereich „Leads“** des Operator-Arbeitsplatzes:
  `src/app/(agent)/agent/**` (Startseite = Dashboard des Operators, Reiter „Leads“) und die dazugehörigen Komponenten
  `src/components/leads/**` (Lead-Tabelle, Kundenkarte, Angebot, Dialoge) sowie die Fachlogik in `src/modules/**`.
- **Entfernt** (2026-11-29, alles läuft in „Leads“): Kontakte, Kampagnen-Modus, Tickets, Wissen, Trichter, Anrufjournal, Reiter „Statistik“ (Kennzahlen stehen auf der Startseite).
  Nicht wieder einführen; was davon gebraucht wird (neuer Lead, Kundenkarte, DSGVO), gehört in „Leads“.
- **Nicht erweitern** (alte Architektur, wird später entfernt oder angepasst): Kampagnen, Lead-Import, Supervisor-Dashboard und
  Verwaltung (`/admin`) — dort nur das Nötigste, damit nichts kaputtgeht. Keine neuen Seiten oder Menüpunkte dort.
- Rollenabhängige Funktionen (z. B. Zahlung bestätigen = nur Administrator) im Arbeitsplatz umsetzen: in „Leads“ einblenden oder als eigener Reiter des Arbeitsplatzes nur für diese Rolle (Team-Dashboard, Rechnungen) — nicht in der alten Verwaltung (`/admin`).

## Sonstiges

- Kommunikation mit dem Auftraggeber auf Russisch; Oberfläche DE/RU/EN (`src/i18n`, Schlüssel in allen drei Sprachen).
- Entscheidungen in `docs/decisions.md` festhalten; nach jeder Änderung Tests (Vitest + Playwright), Commit, Push.
