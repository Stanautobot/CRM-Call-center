# Hinweise für die Weiterentwicklung

## Wo neue Funktionen hingehören (Vorgabe des Auftraggebers, 2026-11-29)

- **Neue Funktionen und Änderungen am Arbeitsablauf nur im Bereich „Leads“** des Operator-Arbeitsplatzes:
  `src/app/(agent)/agent/**` (Startseite mit Kacheln, Reiter „Leads“, Statistik) und die dazugehörigen Komponenten
  `src/components/leads/**` (Lead-Tabelle, Kundenkarte, Angebot, Dialoge) sowie die Fachlogik in `src/modules/**`.
- **Nicht erweitern** (alte Architektur, wird später entfernt oder angepasst): Kontakte (`/contacts`), Kampagnen-Modus (`/dialer`),
  Kampagnen, Trichter (`/deals`), Tickets/Wissen, Supervisor-Dashboard und Verwaltung (`/admin`) — dort nur das Nötigste,
  damit nichts kaputtgeht (z. B. Typ- oder Statusanpassungen). Keine neuen Seiten oder Menüpunkte dort.
- Rollenabhängige Funktionen (z. B. Zahlung bestätigen = nur Administrator) ebenfalls in „Leads“ einblenden, nicht als eigene Admin-Seite.

## Sonstiges

- Kommunikation mit dem Auftraggeber auf Russisch; Oberfläche DE/RU/EN (`src/i18n`, Schlüssel in allen drei Sprachen).
- Entscheidungen in `docs/decisions.md` festhalten; nach jeder Änderung Tests (Vitest + Playwright), Commit, Push.
