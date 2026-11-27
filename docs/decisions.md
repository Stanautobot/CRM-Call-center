# Entscheidungen und Annahmen

Format: Datum — Entscheidung — Begründung. Neue Einträge unten anhängen.

## Discovery (2026-11-27)

| Thema | Antwort / Entscheidung |
|---|---|
| Agenten | 5 jetzt, ~15 in einem Jahr, 1 Supervisor. Architektur ohne Lastoptimierung ausreichend; ein VPS genügt. |
| Zielgruppe | **B2C**. Werbeanrufe nur mit vorheriger ausdrücklicher Einwilligung (UWG §7 Abs. 2 Nr. 1). Kontakte ohne Einwilligung `CALLS/GRANTED` werden in Kampagnen **nie** ausgegeben (Prüfung serverseitig, Phase 4). Feld `Contact.isB2C` bleibt, falls später B2B dazukommt. |
| Kanäle | Telefon + E-Mail + WhatsApp + Webformular. Im Datenmodell: `Ticket.channel` und `ContactSource`. Anbindung der Kanäle nach den Kernphasen (eigene Phase, Anbieter klären: WhatsApp Business API über EU-Anbieter, E-Mail via IMAP/SMTP). |
| Lead-Quellen | Excel, Website, Partner. Import akzeptiert `.xlsx` **und** `.csv` (Phase 4). Herkunft je Kontakt in `source` + `sourceRef`, Einwilligung mit Quelle/Nachweis in `Consent`. |
| Hosting | Noch offen („später besprechen"). Bis dahin lokal mit Docker Compose. Vorgabe bleibt: EU/Deutschland (DSGVO). |
| UI-Sprachen | Deutsch (Standard), Russisch, Englisch. Umschaltung per Cookie, eigene kleine Wörterbücher in `src/i18n/` (Test prüft, dass alle Sprachen dieselben Schlüssel haben). |

## Technik (Phase 1)

- **Stack:** Next.js 15 (App Router) + TypeScript, PostgreSQL 16 + Prisma 6, Auth.js v5 (E-Mail/Passwort, JWT-Session 10 h), Tailwind 4, Vitest, Playwright.
- **UI-Komponenten:** shadcn/ui-CLI war aus der Build-Umgebung nicht erreichbar → minimale eigene Komponenten im gleichen Stil in `src/components/ui/`. Können später 1:1 durch shadcn ersetzt werden (`npx shadcn@latest add button …`).
- **Rollen:** `AGENT` → /agent, `SUPERVISOR` → /agent + /supervisor, `ADMIN` → alles. Regeln an einer Stelle (`src/lib/rbac.ts`), geprüft in Middleware **und** serverseitig je Seite.
- **Telefonnummern:** immer E.164 (`+493511234567`), Standardland DE, eigene Tabelle `Phone` mit eindeutigem Index → eine Nummer gehört genau einem Kontakt.
- **SLA:** in `src/config/sla.ts`, nicht im Code verstreut. P1 4 h, P2 1 AT, P3 3 AT, P4 5 AT. Feiertage noch nicht berücksichtigt (Annahme; später z. B. sächsische Feiertage ergänzen).
- **Anruf-Idempotenz:** `Call.externalId` eindeutig → doppelter Import eines Fonial-Journals erzeugt keine Duplikate.
- **Audit-Log:** Login und fehlgeschlagene Logins werden bereits protokolliert; Lese-/Änderungszugriffe auf Kontakte folgen in Phase 2.
- **Kontakte löschen:** Soft-Delete (`deletedAt`) + spätere endgültige Löschung (DSGVO-Löschfristen in Phase 7).
- **Demo-Daten:** 5 Agenten (statt 3 — entspricht der realen Teamgröße), 1 Supervisor, 1 Admin, 50 B2C-Kontakte (70 % mit Einwilligung, 3 auf Sperrliste), 1 aktive Kampagne mit 30 Kontakten, 80 Anrufe, 20 Tickets über alle Kanäle, 10 Rückrufe, 12 Deals, 2 KB-Artikel. Passwort aller Demo-Benutzer: `demo1234`.

## Phase 2 — Kontakte und Anrufe (2026-11-27)

- **Ablauf ausgehend:** Klick „Anrufen“ → Server prüft Sperrliste, legt `Call` (IN_PROGRESS) an, Agent → `ON_CALL` → Browser öffnet `tel:`-Link → Zoiper wählt. Ergebnis-Button schließt den Anruf (Agent → `WRAP_UP`), „Bereit“ → `AVAILABLE`. Damit 2 Klicks: Anrufen + Ergebnis.
- **Reihenfolge:** erst Datensatz, dann `tel:`-Link — so ist jeder Wählversuch im CRM protokolliert, und die Sperrliste kann nicht über die Oberfläche umgangen werden.
- **Ein laufender Anruf je Agent.** Status kann während eines Anrufs nicht manuell geändert werden.
- **Anrufpanel** liegt im gemeinsamen Seitenrahmen → sichtbar auf jeder Seite (z. B. in der Kontaktkarte während des Gesprächs).
- **Ergebnisse:** `DO_NOT_CALL` → Nummer auf Sperrliste; `CALLBACK` → Aufgabe (Standard +24 h, wenn kein Termin gewählt); „nicht erreicht“ (keine Antwort, besetzt, Mailbox, falsche Nummer) → Dauer 0.
- **Dauer** wird in Stufe 0 vom Klick bis zum Ergebnis gemessen (inkl. Klingeln). Exakte Gesprächsdauer kommt mit dem Fonial-Journal (Phase 6).
- **Ohne Einwilligung (B2C):** manueller Anruf bleibt möglich (Servicegespräch, Kundenwunsch), aber mit Warnhinweis + Bestätigung. In Kampagnen (Phase 4) werden solche Kontakte gar nicht ausgegeben.
- **Suche:** vollständige Nummer in jedem Format → exakter Treffer; Teilnummer (`0351 400`) → Teiltreffer; sonst Name/E-Mail/Firma, mehrere Wörter = UND.
- **Eingehend:** Agent tippt die von Zoiper angezeigte Nummer ein (Sofortsuche nach 3 Zeichen). Unbekannt → neuer Kontakt mit vorausgefüllter Nummer oder Anruf ohne Kontakt.
- **Datenschutz:** Agenten sehen im Journal nur eigene Anrufe; Supervisor/Admin alle. Öffnen einer Kontaktkarte und Anlegen eines Kontakts werden im Audit-Log protokolliert.
- **Supervisor-Übersicht** aktualisiert sich alle 10 s (Übergangslösung bis SSE).
- **Tests:** Integrationstests gegen eigene DB `crm_test`, E2E gegen `crm_e2e` (Port 3100) → Entwicklungsdaten bleiben unberührt.

## Phase 3 — Tickets / Support (2026-11-27)

- **Kategorien** (Standard, keine Vorgabe erhalten): Abrechnung, Technik, Vertrag, Lieferung, Allgemein — in `src/config/tickets.ts`, gespeichert als Schlüssel (`BILLING` …), Anzeige übersetzt.
- **SLA-Ampel:** „bald fällig“ ab 20 % Restzeit des SLA-Fensters, mindestens 1 h vorher; „überfällig“ nach Ablauf; gelöste/geschlossene Tickets nie überfällig. Schwellen in `src/config/tickets.ts`.
- **Prioritätsänderung** berechnet die SLA-Frist neu **ab Ticket-Erstellung** (nicht ab Änderung) — sonst ließe sich eine Frist durch Herab- und Heraufstufen verlängern.
- **Status „Wartet auf Kunde“ hält die SLA-Uhr (noch) nicht an** — Annahme; falls gewünscht, später als Pausenzeit ergänzen.
- **Eskalation:** Pflichtfelder Was passiert / Auswirkung / Was versucht / Was benötigt / Bis wann + Empfänger (Standard: Supervisor). Ticket → `ESCALATED`, Zuständigkeit wechselt, alle Angaben im Verlauf.
- **Verlauf:** jede Änderung (Status, Priorität, Zuständigkeit, Kategorie, Kommentar, Eskalation, E-Mail, KB-Artikel) als `TicketEvent`.
- **E-Mail-Vorlagen** (Eingangsbestätigung, Rückfrage, Lösung, Weiterleitung) in DE/RU/EN, Sprache = Sprache des Kontakts. **Noch kein eigener Mailversand:** Text wird bearbeitbar angezeigt und per `mailto:` im E-Mail-Programm des Agenten geöffnet; im Verlauf wird „E-Mail vorbereitet“ vermerkt. Echter Versand + Empfang (SMTP/IMAP, EU-Anbieter) kommt mit der Kanal-Anbindung.
- **Wissensartikel aus Ticket:** Button nur bei gelösten/geschlossenen Tickets; Vorbelegung: Titel = Betreff, Problem = Betreff + Beschreibung, Lösung = letzter Kommentar, Tag = Kategorie.
- **Zugriff:** alle Rollen sehen und bearbeiten Tickets (gemeinsame Support-Warteschlange). Öffnen eines Tickets wird im Audit-Log protokolliert.
- **Ticket aus Anruf:** Link im Anrufpanel; Kontakt und Anruf werden automatisch verknüpft, das Panel bleibt offen, bis das Ergebnis gewählt ist.

## Testzugang (offen)

- Öffentlicher Test-Link aus der Entwicklungsumgebung (Tunnel) ist dort nicht erlaubt. Optionen: lokal starten, Test-Server in DE (z. B. Hetzner) oder Tunnel nach ausdrücklicher Freigabe. Entscheidung steht aus.

## Offen / noch benötigt

- Echte Ticket-Kategorien und 2–3 typische Kundenantworten (sonst bleiben die Standardvorlagen).
- Beispiel-Excel/CSV mit Leads (gern anonymisiert) — für Phase 4.
- Fonial: CSV-Export des Anrufjournals + Info, ob Tarif Webhooks/API bietet — für Phase 6.
- Hosting-Entscheidung — spätestens vor Phase 7.
