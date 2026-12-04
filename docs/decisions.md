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

- **Ablauf ausgehend:** Klick „Anrufen“ → Server prüft Sperrliste, legt `Call` (IN_PROGRESS) an, Agent → `ON_CALL` → Browser öffnet `tel:`-Link → Zoiper wählt. Ergebnis = Lead-Status (seit 2026-11-29, siehe unten): Statuswahl schließt den Anruf, Agent → `AVAILABLE`. Damit 2 Klicks: Anrufen + Status.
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

## Phase 4 — Kampagnen / Outbound (2026-11-27)

- **Warteschlange** (`src/modules/campaigns/queue.ts`) ist die einzige Stelle, die Kampagnenkontakte ausgibt. Bei jeder Ausgabe werden Sperrliste und Einwilligung **frisch** geprüft (auch wenn sich seit dem Import etwas geändert hat). Zusätzlich lehnt `startCall` einen Kampagnenanruf ohne Einwilligung ab (zweite Sicherung auf dem Server).
- **Ausschluss mit Grund:** ungeeignete Einträge werden auf `EXCLUDED` gesetzt (`DO_NOT_CALL`, `NO_CONSENT`, `NO_PHONE`, `DELETED`) — für den Supervisor sichtbar. Steht *irgendeine* Nummer eines Kontakts auf der Sperrliste, wird der Kontakt nicht angerufen.
- **B2C ohne Einwilligung = nie in Kampagnen**, auch nicht als vereinbarter Rückruf (der Rückruf läuft dann als normaler Anruf über die Aufgabe, mit Warnhinweis).
- **Reihenfolge:** fällige Rückrufe → fällige Wiedervorlagen → neue Kontakte (in Importreihenfolge).
- **Reservierung:** ein Kontakt ist max. 15 min für einen Agenten reserviert (atomar, zwei Agenten bekommen nie denselben Kontakt). Neuladen der Seite setzt am selben Kontakt fort.
- **Ergebnisse:** nicht erreicht/besetzt/Mailbox → +1 Versuch, Wiedervorlage nach Intervall, nach Max. Versuchen `FAILED`; Rückruf → Termin, zählt nicht gegen das Limit; Erfolg/kein Interesse/Gespräch → `DONE`; falsche Nummer → `FAILED`; nicht mehr anrufen → Sperrliste + `EXCLUDED`.
- **Zeitfenster** in Europe/Berlin (Sommer-/Winterzeit korrekt), Ende exklusiv. Standard Mo–Fr 09:00–20:00. Hinweis: gesetzlich gibt es keine feste Uhrzeitgrenze, aber diese Zeiten gelten als üblich/zumutbar. **Demo-Kampagne** ist rund um die Uhr offen, damit jederzeit getestet werden kann.
- **Trichter:** Erfolg im Kampagnenanruf → Deal „Gewonnen“ (neu oder bestehend), kein Interesse → offener Deal „Verloren“. Kanban mit Verschieben per Auswahlfeld (funktioniert auch auf Touch/ohne Drag & Drop).
- **Lead-Import:** `.xlsx` (erstes Blatt) und `.csv` (`;`/`,`/Tab automatisch, UTF-8 mit/ohne BOM). Spalten werden über bekannte Überschriften (DE/EN/RU) automatisch zugeordnet und sind in der Vorschau änderbar. Ohne Beispieldatei — bitte mit echter Datei prüfen.
  - Zeilen ohne gültige Nummer und Duplikate innerhalb der Datei werden **nicht** importiert (Fehlerbericht, CSV-Download).
  - Nummer schon im CRM → kein neuer Kontakt; wird aber zur gewählten Kampagne hinzugefügt; eine neue Einwilligung aus der Datei wird als zusätzlicher Nachweis angehängt.
  - **Einwilligung nur mit Datum** (sonst kein Nachweis) → Hinweis im Bericht, Kontakt wird ohne Einwilligung angelegt und in Kampagnen nicht angerufen.
  - Wiederholter Import derselben Datei erzeugt keine Duplikate.
- **Telefonnummern:** deutsche Nummern brauchen mind. 7 Ziffern ohne Landesvorwahl (z. B. `12345` wird abgelehnt). Fehlende führende 0 aus Excel (`1701112223`) wird korrekt erkannt.

## Phase 5 — Berichte (2026-11-27)

- **Definitionen** (auch im Code `src/modules/reports/metrics.ts` und als Hilfetext auf dem Dashboard):
  - *Verpasst* = eingehender Anruf ohne Agent oder mit „keine Antwort“. In Stufe 0 gibt es kaum verpasste Anrufe im CRM — vollständig erst mit dem Fonial-Journal (Phase 6).
  - *AHT* = Ø (Gesprächszeit + Nachbearbeitung). Nachbearbeitung = Zeit von „Ergebnis gewählt“ bis zum nächsten Statuswechsel (meist „Bereit“).
  - *FCR* = Anteil bearbeiteter eingehender Anrufe, nach denen dieselbe Nummer **7 Tage** lang nicht erneut anruft (auch über das Periodenende hinaus geprüft).
  - *Erreichbarkeit* = erreicht / Wählversuche; nicht erreicht = keine Antwort, besetzt, Mailbox, falsche Nummer.
  - *Konversion* = Erfolge / erreichte Kontakte.
  - *Anrufe/Std.* = Wählversuche / Produktivstunden; produktiv = verfügbar, im Gespräch, Nachbearbeitung (Pause und offline zählen nicht).
  - *SLA eingehalten* = im Zeitraum gelöste Tickets mit Lösung ≤ SLA-Frist.
- **Statusverlauf** (`AgentStatusLog`) wird bei jedem Statuswechsel geschrieben (eine zentrale Funktion). **Abmelden setzt den Agenten auf „offline“**, damit die Produktivzeit nicht weiterläuft.
- **Zeitraum** in Berliner Kalendertagen (Sommer-/Winterzeit korrekt); „7 Tage“ = heute + 6 Tage zurück.
- **Live-Status** per Server-Sent Events (`/api/live/agents`): Server prüft alle 2 s die Datenbank und sendet nur bei Änderungen. Reicht für 15 Agenten und eine App-Instanz; bei mehreren Instanzen später Postgres LISTEN/NOTIFY.
- **CSV-Export** für deutsches Excel (Semikolon, Dezimalkomma, UTF-8 mit BOM). Exporte werden im Audit-Log protokolliert; der Einzelnachweis „Anrufe“ enthält personenbezogene Daten.
- **Prüfung:** Integrationstest spielt einen Arbeitstag durch (2 Agenten, Pausen, Rückruf derselben Nummer) und vergleicht mit von Hand berechneten Werten; E2E vergleicht Dashboard-Zahlen mit der Datenbank.
- Navigation: Menüpunkt „Supervisor“ heißt jetzt „Dashboard“.

## Phase 7 — Produktion (Zwischenstand, 2026-11-27)

- **Link-Art je Agent** (`tel:` / `sip:` / `callto:`, Standard `tel:`): Skype/Teams belegen häufig `tel:`; mit `sip:` landet der Klick in der Regel bei Zoiper. Einstellbar unter „Mein Konto“ inkl. Test.
- **Login-Begrenzung:** 5 Fehlversuche je E-Mail, 20 je IP in 15 min; unbekannte IP wird nicht gezählt (sonst könnte ein Nutzer das ganze Team aussperren — Call-Center sitzen oft hinter einer IP).
- **Deaktivierte Benutzer** verlieren sofort den Zugriff; ihre Sitzung wird beendet.
- **Docker-Image** auf Debian slim (Prisma braucht OpenSSL; Debian ist für Prisma unproblematischer als Alpine). Lokal gebaut und getestet: Migrationen beim Start, HTTPS über Caddy inkl. HSTS und SSE, Admin-Anlage per Skript, Backup und Wiederherstellung, Löschfristen-Endpunkt mit Secret.
- **Löschung (Art. 17):** Kontakt, Nummern, Einwilligungen, Aufgaben, Deals, Kampagneneinträge werden gelöscht; Anrufe/Tickets anonymisiert. Nummern bleiben standardmäßig auf der Sperrliste (Art. 17 Abs. 3) — **juristisch prüfen lassen**.
- **Aufbewahrungsfristen (Vorschlag):** Anrufe 24 Monate (danach anonymisiert), Audit-Log 24, Statusverlauf 12, inaktive Kontakte 24 Monate — **mit Datenschutzbeauftragtem abstimmen**.

## Startseite Agent nach Entwurf (2026-11-27)

- **Lead-Status** (`Contact.leadStatus`) ist neu und ergänzt — ersetzt nicht — Anrufergebnisse, Kampagnen-Einträge und Deals. Er wird gesetzt
  - automatisch beim Anrufabschluss (nicht erreicht/besetzt/Mailbox → „Nicht erreicht“, Rückruf → „Rückruf“, kein Interesse, falsche Nummer, nicht anrufen, Erfolg → „Gewonnen“, Gespräch → „In Bearbeitung“; Support-Ergebnisse ändern ihn nicht),
  - manuell im Dropdown (Verlauf im Audit-Log, Aktion `lead_status`). „Nicht anrufen“ setzt **alle** Nummern des Kontakts auf die Sperrliste, „Rückruf“ legt eine Aufgabe beim Betreuer an.
  - Bestandsdaten: Migration leitet den Status aus dem letzten Anruf bzw. Deal (Angebot/Gewonnen) und der Sperrliste ab.
- **„Meine Leads“** = Kontakte mit Betreuer = angemeldeter Agent. Supervisor/Admin sehen alle (mit Spalte „Betreuer“).
- **Kacheln** wie im Entwurf: Neue Leads, Nicht erreicht, Rückruf, Angebot gesendet, E-Mail gesendet. Weitere Status (Interessiert, Termin, Gewonnen …) über Reiter „Leads“.
- **Kontaktaktionen:** Anrufen (bestehender Ablauf inkl. Sperrliste/Einwilligung), E-Mail (`mailto:`; setzt „E-Mail gesendet“, wenn der Lead noch neu/in Bearbeitung/nicht erreicht war), SMS (`sms:`), WhatsApp (`wa.me`). SMS/WhatsApp werden **nicht** aus dem CRM versendet, sondern im Programm des Agenten geöffnet — Versand/Empfang im CRM braucht einen Anbieter (später). Gesperrte Nummern: Anrufen/SMS/WhatsApp deaktiviert. B2C ohne Einwilligung: Rückfrage (UWG §7 gilt auch für E-Mail/SMS/Messenger). Jede Aktion wird protokolliert und setzt „letzter Kontakt“.
- **Datenschutz-Hinweis WhatsApp:** Beim Öffnen von `wa.me` geht die Nummer an WhatsApp/Meta. Vor dem Livegang mit dem Datenschutzbeauftragten klären, ob/wie WhatsApp genutzt werden darf.
- Eingangsfeld „Nummer des Anrufers“ und Rückruf-Termine bleiben auf der Startseite (Eingang aufklappbar, Termin unter dem Status).

## Lead-Tabelle v2: Produkt, Rabatt, Kommentar, Kundenkarte, Nachrichten (2026-11-28)

- **Produktkatalog** (`Product`): vom Admin gepflegt (Verwaltung → Produktkatalog). Feld `externalId` für die spätere Synchronisation mit dem Shop der Website — **Schnittstelle des Shops ist noch nicht bekannt**, daher keine Synchronisation implementiert. Inaktive Produkte sind nicht wählbar.
- **Neue Lead-Felder am Kontakt:** Produkt, Rabatt (1–5 %, Liste in `src/config/messages.ts`), Kurzkommentar (max. 500 Zeichen), Adresse (Straße, PLZ, Ort, Land), WhatsApp-Nummer, **„Letzte Aktion“** (`lastActionAt`).
- **„Letzte Aktion“** wird bei jedem Anruf, jeder Nachricht (auch „vorbereitet“), jedem Status-, Produkt-, Rabatt- und Kommentarwechsel gesetzt. „Letzter Kontakt“ dagegen nur bei tatsächlichem Kontakt (Anruf, versendete/bestätigte Nachricht).
- **Kundenhistorie** (`Activity`): E-Mail, Mahnung, SMS, WhatsApp, Statuswechsel (manuell / durch Anruf / durch E-Mail), Kommentar, Produkt- und Rabattwechsel — je mit Zeit und Bearbeiter. Anrufe kommen weiterhin aus `Call` und werden in der Karte zusammengeführt (keine Doppelung).
- **Bestellungen** (`Order`): Nummer, Datum, Produkt (Name zum Bestellzeitpunkt), Betrag, Rabatt, Status, Zahlungsart. Derzeit Demo-Daten; Import aus dem Shop folgt, sobald die Quelle bekannt ist.
- **Nachrichten — keine vorgetäuschten Erfolge:** Schnittstelle `MessagingProvider` (wie `TelephonyProvider`).
  - E-Mail: echter Versand per SMTP, sobald `SMTP_HOST`/`SMTP_FROM` gesetzt sind → Historie „versendet“ bzw. „Versand fehlgeschlagen“.
  - SMS/WhatsApp: noch **kein Anbieter** → Dialog sagt das deutlich. Möglich ist nur die Übergabe an das Programm des Agenten (`sms:`, `wa.me`, `mailto:`). Das wird als **„vorbereitet“** protokolliert und erst nach Bestätigung durch den Agenten als **„manuell versendet (vom Agenten bestätigt)“** — nie als „versendet“.
  - Neue Anbieter (z. B. SMS über Fonial, WhatsApp Business API) = neue Klasse in `src/messaging/`, Eintrag in `src/messaging/index.ts`.
- **Mahnung** = Zahlungserinnerung zu einer Bestellung (rotes Briefsymbol), Vorlage mit Bestellnummer/-datum/-betrag in der Sprache des Kunden. Als Vertragsabwicklung braucht sie **keine Werbe-Einwilligung**; E-Mail/SMS/WhatsApp mit Werbezweck schon (Rückfrage). SMS/WhatsApp nie an gesperrte Nummern. Vorlagentexte sind Entwürfe → mit Buchhaltung/Jurist abstimmen (Fristen, Bankverbindung, ggf. Mahngebühren).
- **Kundenkarte** klappt direkt unter der Zeile auf (eine zur Zeit, zweiter Klick schließt), Seite/Filter/Sortierung bleiben erhalten; Öffnen wird im Audit-Log protokolliert.
- **Tabelle:** 50 je Seite, Gesamtzahl, Suche nach Name/Telefon/E-Mail, Filter Produkt/Rabatt (inkl. „ohne“), Sortierung nach Name, Produkt, Rabatt, Status, letzter Aktion — alles über URL-Parameter (Zurück-Knopf und Links funktionieren).
- **DSGVO:** Auskunft enthält Adresse, Produkt, Rabatt, Kommentar, Bestellungen, Kundenhistorie. Löschung entfernt die Kundenhistorie; **Bestellungen bleiben ohne Personenbezug** (Aufbewahrungspflichten HGB/AO) — juristisch bestätigen lassen.

## Rechnungen (2026-11-28)

- **Symbol „Rechnung“** steht in der Lead-Tabelle vor E-Mail. Ablauf: Grundlage wählen (Bestellung oder Produkt des Leads; Rabatt des Leads wird abgezogen) → Leistung/Betrag prüfen → „Rechnung erstellen“ → Nummer → Drucken/PDF und/oder per E-Mail senden.
- **Rechnungsnummer** = TTMMJJJJ (Kalendertag Europe/Berlin) + laufende Nummer des Tages, mind. zweistellig: `2711202601`, `2711202602` …; ab der 100. Rechnung am Tag dreistellig. Vergabe atomar in der Datenbank (`InvoiceCounter`, gleiche Transaktion wie die Rechnung) → keine Doppelungen, keine Lücken durch Fehler.
- **Unveränderlich:** Empfänger, Beträge und Firmen-/Bankdaten werden als Momentaufnahme gespeichert. Korrekturen später über Storno-/Gutschrift (noch nicht umgesetzt).
- **Beträge:** eingegebener Betrag ist brutto; Netto/USt. werden daraus berechnet (USt.-Satz `INVOICE_VAT_RATE`, Standard 19 %).
- **Firmen- und Bankdaten** aus Umgebungsvariablen (`INVOICE_*`, siehe `.env.example`). Voreingestellt sind die Vorgabewerte „Autobot Unternehemen“, IBAN `123456789123456`, SWIFT `XXXBSCD233` — **das sind Platzhalter**: Die IBAN hat keine gültige Prüfziffer (deutsche IBAN: 22 Zeichen, beginnt mit DE), der BIC hat 10 statt 8/11 Zeichen; der Firmenname enthält evtl. einen Tippfehler („Unternehmen“).
- **Pflichtangaben § 14 UStG:** Anschrift, Steuernummer oder USt-IdNr., gültige IBAN/BIC werden geprüft. Fehlt etwas, warnen Dialog und Druckansicht deutlich („Pflichtangaben fehlen“). Erstellen bleibt möglich (z. B. zum Testen), Versand sollte erst nach Ergänzung erfolgen. Kleinunternehmer (§ 19 UStG) o. Ä. sind noch nicht abgebildet.
- **Versand** über dieselbe Nachrichten-Schnittstelle wie E-Mail/Mahnung: per SMTP, falls konfiguriert, sonst Übergabe an das E-Mail-Programm mit Bestätigung durch den Agenten. Rechnungs-E-Mail enthält Beträge, Bankverbindung und Verwendungszweck = Rechnungsnummer. **PDF-Anhang** ist noch nicht umgesetzt (Druckansicht → „Als PDF speichern“).
- **Kundenhistorie:** „Rechnung erstellt“ und „Rechnung versendet“ (mit Zustellstatus) mit Bearbeiter.
- **DSGVO:** Auskunft enthält Rechnungen. Bei Löschung bleibt die Rechnung samt Empfänger erhalten (Aufbewahrungspflicht 10 Jahre, Art. 17 Abs. 3 lit. b DSGVO), wird aber vom gelöschten Kontakt getrennt.

## Nahrungsergänzungsmittel, Kundennummer, Kommentar-Zeitstempel (2026-11-28)

- **Produktkatalog:** 10 Nahrungsergänzungsmittel (Artikelnr. `NEM-001` … `NEM-010`, Bruttopreise 14,90–39,90 €) per Migration angelegt — auch in bestehenden Datenbanken (vorhandene Artikelnummern bleiben unverändert). Demo-Daten (Bestellungen, Kampagne „Winterpaket Vitamine 2026“, Skript) auf Nahrungsergänzung umgestellt.
- **USt. je Produkt** (`Product.vatRate`): Nahrungsergänzungsmittel 7 % (Lebensmittel, ermäßigter Satz), sonst 19 %. Rechnungen nehmen den Satz des Produkts (aus Bestellung bzw. Lead), serverseitig — nicht aus dem Browser. **Vom Steuerberater bestätigen lassen** (Einzelfälle können abweichen).
- **Skript ohne Heilversprechen:** Für Nahrungsergänzungsmittel sind nur zugelassene gesundheitsbezogene Angaben erlaubt (VO (EG) 1924/2006, HCVO). Das Demo-Skript enthält einen Einwand mit entsprechendem Hinweis.
- **Kundennummer** (`Contact.customerNo`): automatisch, eindeutig (DB-Index), fortlaufend ab **10001** (5-stellig bis 99999 = ~90 000 Kunden; danach 6-stellig). Bestandskontakte wurden in der Migration nach Anlagedatum nummeriert. Sichtbar in Tabelle, aufklappbarer Karte, Kontaktkarte, Rechnung und Rechnungs-E-Mail; Suche nach `10023` oder `#10023`; Teil der DSGVO-Auskunft. Nummern werden nach Löschung nicht neu vergeben.
- **Kommentar:** Beim Speichern werden Datum, Uhrzeit und Autor gespeichert (`leadCommentAt`, `leadCommentBy`) und unter dem Kommentar angezeigt („✎ 28.11.2026, 14:05 · Anna Becker“); jede Änderung bleibt zusätzlich in der Kundenhistorie.
- Arbeitsbereich auf max. 1536 px verbreitert, damit die Lead-Tabelle ab 1280 px ohne horizontales Scrollen passt.

## Status „Bestellung“, Menge und Preis in Nachrichten (2026-11-28)

- **Lead-Status `WON` heißt jetzt „Bestellung“** (RU „Заказ“, EN „Order“). Nur die Bezeichnung ist neu — der interne Wert bleibt, daher keine Datenmigration; Anrufergebnis „Erfolg“ setzt weiterhin diesen Status. Er steht in Dropdown, Statusfilter und Statistik **zuletzt** und ist **grün** hervorgehoben; auf der Startseite gibt es eine sechste, grüne Kachel. Die Phase „Gewonnen“ im Vertriebstrichter (Deals) ist davon unabhängig.
- **Menge** (`Contact.productQty`, 1–10) neben dem Produkt in der Lead-Tabelle; Änderung steht in der Kundenhistorie („1 × X → 3 × X“). Bestellungen und Rechnungen haben jetzt ebenfalls **Menge und Einzelpreis**.
- **Eine Berechnung für alles** (`src/modules/leads/offer.ts`): Menge × Einzelpreis (brutto) − Rabatt = Gesamt. Genutzt von E-Mail, WhatsApp, SMS, Rechnungsdialog, Rechnung und Rechnungs-E-Mail → überall dieselben Zahlen.
  - E-Mail/WhatsApp: Block „2 × Produkt à 29,90 € / abzgl. 3 % Rabatt: −1,79 € / Gesamtpreis: 58,01 € (inkl. 7 % USt.)“; SMS: eine Zeile „Ihr Angebot: 2 × Produkt für 58,01 €.“ Ohne gewähltes Produkt entfällt der Block ohne Lücken im Text.
  - Mahnung nennt die Bestellposition („3 × Kollagen-Pulver 300 g à 39,90 €“).
  - Rechnung: Dialog mit Menge und Einzelpreis, Betrag wird **auf dem Server** berechnet; Druckansicht mit Spalten Menge, Einzelpreis, Rabatt, Betrag; Rechnungs-E-Mail mit der Position.
- Ältere Rechnungen/Bestellungen ohne Einzelpreis werden als Einzelposten (Menge 1, Betrag = Gesamt) angezeigt.

## Lead-Tabelle schließt den Anruf, kompakte Anrufleiste (2026-11-29)

- **Status in der Lead-Tabelle = Anrufergebnis:** Telefoniert der Agent gerade mit diesem Lead, schließt die Statuswahl in der Zeile den Anruf ab (Zuordnung: Nicht erreicht → keine Antwort, Rückruf → Rückruf mit Termin, Bestellung → Erfolg, Kein Interesse / Falsche Nummer / Nicht anrufen → gleichnamig, alle übrigen → Gespräch geführt). Der Agent ist danach sofort „verfügbar“ (Nachbearbeitung = 0). Kampagne, Berichte und Sperrliste werden wie beim Ergebnis-Knopf fortgeschrieben; Status, Rückruf-Aufgabe und Sperrliste setzt der Status-Weg (keine Doppelungen).
- ~~Kompakte Anrufleiste~~ — am selben Tag entfernt, siehe nächster Abschnitt.
- **Rückruf-Erinnerungen** sind nur für Leads im Status „Rückruf“ offen: jeder andere Status erledigt sie, ein neuer Termin ersetzt den alten. Migration bereinigt bestehende veraltete Erinnerungen.
- Ohne Fonial-Anbindung weiß das CRM nicht selbst, ob ein Anruf angenommen wurde — das Ergebnis kommt weiterhin vom Agenten (ein Klick). Mit Fonial-Journal/Webhooks (Phase 6) können unbeantwortete Anrufe automatisch als „nicht erreicht“ geschlossen werden.

## Das CRM erfasst keine Anrufe — „Anrufen“ übergibt nur an Zoiper (2026-11-29)

Ersetzt die beiden vorherigen Abschnitte vom selben Tag (Anrufleiste, „Status schließt den Anruf“).

- **„Anrufen“** prüft auf dem Server Sperrliste und (im Kampagnen-Modus) die Einwilligung nach UWG §7, schreibt **eine Zeile in den Kundenverlauf** („Anruf gestartet · Datum · Operator“, Aktivität `CALL_STARTED`) und öffnet den Link für Zoiper (Schema/Format aus „Mein Konto“, Nummer optional in die Zwischenablage). Sonst nichts: kein Anruf-Datensatz, keine Anrufleiste, kein Timer, kein Ergebnis, kein automatischer Agentenstatus. „Letzte Aktion“ ändert sich dadurch nicht.
- **Agentenstatus** setzt nur der Agent selbst: Verfügbar / Pause / Offline.
- **Lead-Status** ist wieder ein normales Feld, das der Agent nach dem Gespräch setzt. Einzige Kopplung: Im **Kampagnen-Modus** zählt der gewählte Status als Ergebnis für den gerade reservierten Eintrag (Nicht erreicht → Versuch +1 und Wiedervorlage, Rückruf → Termin, Bestellung → erledigt + Deal gewonnen, Kein Interesse → erledigt, Falsche Nummer → fehlgeschlagen, Nicht anrufen → ausgeschlossen). Dort ist jede Auswahl möglich, auch der bisherige Status („wieder nicht erreicht“).
- **Eingehend:** Nummer eintippen → „Kundenkarte öffnen“ bzw. „Neuen Kontakt anlegen“. Tickets werden aus der Kundenkarte angelegt (ohne Anrufverknüpfung).
- **Entfernt:** Menüpunkt/Seite „Anrufe“ (Journal), Anrufverlauf auf Kontakt- und Ticketseite, „Ticket aus diesem Anruf“, Statusanzeigen „Im Gespräch“/„Nachbearbeitung“. Alle bisherigen (Demo-)Anrufe wurden per Migration gelöscht.
- **Tabelle `Call` bleibt** (leer) — für den späteren Import des Fonial-Anrufjournals (Phase 6). Bis dahin zeigt das Dashboard bei den Anrufkennzahlen (AHT, FCR, Erreichbarkeit, Konversion, Anrufe/Std.) „—“ mit Hinweis auf die Quelle. Ticket-, Lead- und Kampagnenkennzahlen funktionieren weiter.
- DSGVO: „Anruf gestartet“ ist personenbezogen (wer hat wann welche Nummer gewählt) — in Auskunft enthalten, bei Löschung mitgelöscht, wie alle Aktivitäten.

## Angebot in der Kundenkarte (2026-11-29)

- **Aufbau der Karte** (Lead-Tabelle → Name klicken): links A · Persönliche Daten, B · Kontaktdaten, C · Bestellhistorie; rechts **Angebot für den Kunden**; darunter über die ganze Breite D · Kundenhistorie.
- **Angebot:** Produkt wählen → „+“ fügt eine Position hinzu (dasselbe Produkt erneut → Menge +1). Je Position Menge 1–10 und Rabatt 1–5 %, Entfernen mit „×“. Unten Zwischensumme, Rabatt gesamt, **Gesamtsumme** und enthaltene USt. je Satz (7 % / 19 %). Alle Beträge rechnet der Server (`computeOfferTotal`), der Browser zeigt sie nur an. Produkte ohne Preis sind nicht wählbar. Höchstens 20 Positionen.
- **Datenmodell:** neue Tabelle `OfferItem` (Momentaufnahme von Name, Einzelpreis und USt.-Satz beim Hinzufügen — spätere Preisänderungen im Katalog ändern ein laufendes Angebot nicht). Position 1 wird in `Contact.productId/productQty/discountPct` gespiegelt: Die Spalten Produkt/Menge/Rabatt der Lead-Tabelle bearbeiten genau diese Position, Filter und Sortierung bleiben unverändert. Weitere Positionen zeigt die Tabelle als „+N“. Einzige Stelle, die Positionen schreibt: `src/modules/leads/offer-items.ts`. Migration übernimmt das bisherige Produkt jedes Leads als Position 1.
- **Nachrichten:** `{offer}` (E-Mail/WhatsApp) listet alle Positionen mit Menge, Einzelpreis, Rabatt und Betrag plus Gesamtpreis; `{offerShort}` (SMS) „2 × A, 1 × B – gesamt …“. Bei einer Position bleibt der Text wie bisher.
- **Rechnung:** Grundlage „Angebot des Leads (alle Positionen)“ (Standard, nur Anzeige — bearbeitet wird in der Karte), eine Bestellung oder „Freie Position“. Rechnung aus dem Angebot speichert die Positionen als Momentaufnahme (`Invoice.lines`) mit USt. je Position; die Druckansicht zeigt alle Positionen und die USt. **je Steuersatz** (§ 14 Abs. 4 Nr. 8 UStG). Ältere Rechnungen mit einer Position werden unverändert angezeigt.
- Jede Änderung (hinzufügen, Menge, Rabatt, entfernen) steht mit Bearbeiter in der Kundenhistorie und setzt „Letzte Aktion“.
- DSGVO: Angebot ist Teil der Auskunft; bei Löschung des Kontakts wird es mitgelöscht.

## Rechnung → sofort E-Mail; E-Mail nur direkt aus dem CRM (2026-11-29)

- Nach „Rechnung erstellen“ öffnet sich direkt „Rechnung per E-Mail senden“ (keine Zwischenkarte, kein Druck-Link im E-Mail-Fenster). Die Druckansicht `/invoices/[id]` bleibt als Seite bestehen.
- E-Mail, Rechnung und Mahnung: nur noch „Senden“ (direkt aus dem CRM per SMTP). „Im E-Mail-Programm öffnen“ entfällt. Ist kein Postfach eingerichtet, ist „Senden“ gesperrt und ein Hinweis erklärt warum — es wird nichts vorgetäuscht.
- SMS und WhatsApp: unverändert (Übergabe an App + Bestätigung), bis ein Anbieter angebunden ist.
- E2E-Tests senden echt per SMTP an ein lokales Test-Postfach (`e2e/smtp-sink.ts`), nichts verlässt die Maschine.
- Offen: eigenes Postfach je Operator (Zugangsdaten, Anbieter) — siehe Rückfragen.

## Verkaufszyklus: Angebot gesendet → Rechnung gesendet → Zahlung bestätigt → Bestellung (2026-11-29)

- **„Angebot gesendet“** (OFFER_SENT, gab es schon): wird automatisch gesetzt, sobald eine E-Mail an einen Lead mit Angebot (Positionen in der Kundenkarte) tatsächlich versendet ist. E-Mail ohne Angebot → wie bisher „E-Mail gesendet“.
- **„Rechnung gesendet“** (neu, INVOICE_SENT) **ersetzt „In Bearbeitung“** (IN_PROGRESS entfernt). Automatisch nach tatsächlichem Versand der Rechnungs-E-Mail. Auch manuell wählbar (z. B. Rechnung per Post). Eigene Kachel auf der Startseite.
  Bestehende „In Bearbeitung“-Leads wurden zu „Interessiert“ (es war keine Rechnung verschickt); Leads mit bereits versendeter Rechnung zu „Rechnung gesendet“. Alte Verlaufseinträge zeigen weiterhin „In Bearbeitung“.
- Kein Zurückstufen: Ist ein Lead „Rechnung gesendet“, „Bestellung“, „Nicht anrufen“, „Kein Interesse“ oder „Falsche Nummer“, ändert eine spätere E-Mail den Status nicht. Eine bereits bezahlte Rechnung setzt nicht mehr auf „Rechnung gesendet“.
- **Zahlungseingang — im Bereich „Leads“** (nur Administrator; Komponente und Server-Action prüfen die Rolle): In der Lead-Zeile erscheint unter dem Status „💶 Zahlung bestätigen“, sobald eine unbezahlte Rechnung existiert (mehrere → Hinweis, Bestätigung in der Kundenkarte). In der Kundenkarte, Abschnitt C, stehen „Offene Rechnungen“ — Operatoren sehen sie nur, der Administrator bestätigt dort. Bequem über den Status-Filter „Rechnung gesendet“. Nach der Bestätigung (mit Rückfrage):
  1. Rechnung bezahlt (Zeitpunkt + wer bestätigt hat),
  2. Bestellung in der Bestellhistorie: neue Bestellung `B-<Rechnungsnr.>`, Status „bezahlt“ — oder, wenn die Rechnung zu einer vorhandenen Bestellung gehört, diese auf „bezahlt“,
  3. Kundenhistorie „💶 Zahlung eingegangen“,
  4. Lead → **„Bestellung“** (Statuswechsel mit Vermerk „payment“). Damit ist der Zyklus abgeschlossen.
  Die zunächst gebaute Seite „Verwaltung → Zahlungseingang“ wurde entfernt (Vorgabe: neue Funktionen nur in „Leads“, siehe `CLAUDE.md`).
  Doppelte/gleichzeitige Bestätigung ist ausgeschlossen (bedingtes Update). Teilzahlungen, Rücknahme einer Bestätigung und Storno gibt es noch nicht.
- Das Angebot in der Kundenkarte bleibt nach der Bestellung stehen (kann für eine Folgebestellung wiederverwendet oder mit „×“ geleert werden).

## Neue Funktionen nur im Bereich „Leads“ (2026-11-29)

- Vorgabe des Auftraggebers: Änderungen nur noch im Operator-Bereich „Leads“ (Startseite, Reiter Leads, Kundenkarte, Dialoge). Kontakte, Kampagnen-Modus, Kampagnen, Trichter, Tickets, Dashboard und Verwaltung sind alte Architektur — werden später entfernt oder angepasst und nicht mehr erweitert. Details in `CLAUDE.md`.

## Testmodus für E-Mail (simulierter Versand) und Status-Filter in Leads (2026-11-29)

- Auf Wunsch des Auftraggebers: Solange kein Postfach angebunden ist, kann der E-Mail-Versand in der Testumgebung **simuliert** werden (`MAIL_DEMO=1`, auf dem Demo-Stand automatisch mit `DEMO_SEED=1`). „Senden“ ist dann aktiv; die Nachricht verlässt das CRM nicht. Status wechseln wie beim echten Versand („Angebot gesendet“, „Rechnung gesendet“), Rechnungen erscheinen als offen, der Administrator kann die Zahlung bestätigen.
- Ehrlich gekennzeichnet: Hinweis „🧪 Testmodus“ im E-Mail-Fenster, Ergebnis „Testversand vermerkt (Kunde hat nichts erhalten)“, in der Kundenhistorie Zustellstatus „Testversand (simuliert, nicht zugestellt)“ (`DeliveryStatus.SIMULATED`, nicht `SENT`).
- Ist SMTP eingerichtet, wird immer echt gesendet; `MAIL_DEMO=0` schaltet den Testmodus ab (für Produktion in `.env.production.example`).
- Reiter „Leads“: die Status des Verkaufszyklus (Neue Leads, Nicht erreicht, Rückruf, Angebot gesendet, E-Mail gesendet, Rechnung gesendet, Bestellung) stehen immer in der Filterleiste, auch mit 0; übrige Status nur, wenn es Leads darin gibt.

## Status-Reihenfolge und Filterleiste in Leads (2026-11-29)

- Einheitliche Reihenfolge nach Ablauf (Filterleiste, Status-Dropdown, Statistik): Neu → Nicht erreicht → Rückruf → Kein Interesse → Falsche Nummer → Nicht anrufen → Interessiert → Termin → E-Mail gesendet → Angebot gesendet → Rechnung gesendet → **Bestellung (zuletzt)**. Erst die Ergebnisse des Anrufs (auch negative), dann der Verkaufszyklus bis zum Abschluss.
- Filterleiste im Reiter „Leads“: alle 12 Status immer sichtbar, in **einer Zeile** (geprüft bei 1280 px in DE/RU/EN). Dafür Kurzbezeichnungen (`leadStatusShort`, z. B. „Falsche Nr.“, „Termin“), voller Name als Tooltip; Anzahl als kleine Zahl, leere Status grau. Bei sehr schmalen Fenstern scrollt nur die Leiste waagerecht.
- Kacheln der Startseite in derselben Reihenfolge (… E-Mail gesendet → Angebot gesendet → Rechnung gesendet → Bestellung).

## Alte Bereiche entfernt: Kontakte, Kampagnen-Modus, Tickets, Wissen, Trichter (2026-11-29)

- Vorgabe: Der Operator arbeitet nur noch im Arbeitsplatz → Leads. Seiten und Menüpunkte `/contacts`, `/dialer`, `/tickets`, `/kb`, `/deals` sind entfernt (404), ebenso deren nur dort genutzte Komponenten/Actions. Datenbanktabellen (Tickets, Wissensartikel, Deals, Kampagnen-Einträge) bleiben unverändert — keine Daten gelöscht.
- In „Leads“ übernommen, was gebraucht wird:
  - **„+ Neuer Lead“** (Reiter Leads) — Vor-/Nachname, Telefon, E-Mail, Sprache; Betreuer = anlegender Agent; doppelte Nummer → Hinweis mit Link zum vorhandenen Lead. Danach öffnet sich die Karte des neuen Leads.
  - **Eingehender Anruf** (Startseite, „Nummer des Anrufers“): Treffer → „Kundenkarte öffnen“ = Reiter Leads mit aufgeklappter Karte (`/agent/leads?q=<Kundennr.>&open=<id>`); unbekannt → „Neuen Lead anlegen“ mit vorausgefüllter Nummer (Quelle „Eingehender Anruf“).
  - **Kundenkarte:** Einwilligung (Werbung) in B · Kontaktdaten; **Datenschutz (DSGVO)** — Auskunft/Export für Supervisor und Administrator, Löschen nur Administrator (wie bisher auf der Kontaktseite).
  - Admin/Supervisor: Betreuer steht unter dem Namen statt in einer eigenen Spalte — Tabelle und Karte passen auf 1280 px.
- Supervisor-Bereiche (Kampagnen, Import) verlinken Kontakte jetzt auf die Karte in „Leads“. Der Link „Meine offenen Tickets“ im Kopf entfällt.
- Kampagnen-Zuordnung: Ohne Kampagnen-Modus reserviert niemand mehr Einträge; Kampagnen dienen vorerst nur Import/Übersicht.

## Startseite = Dashboard des Operators, Reiter „Statistik“ entfernt (2026-11-29)

- Arbeitsplatz hat zwei Reiter: **Startseite** (Dashboard) und **Leads** (gesamte Arbeit). `/agent/stats` entfernt.
- Startseite: „Eingehender Anruf“ (Nummer → Karte in Leads / neuer Lead), Zeitraum Heute / 7 Tage / 30 Tage, Kennzahlen des angemeldeten Benutzers:
  Anrufe gestartet (Klicks auf „Anrufen“ — Gespräch läuft im Zoiper), E-Mails gesendet, Angebote gesendet, Rechnungen gesendet (+ erstellt), Bestellungen (bezahlt), Umsatz (bezahlt), neue Leads, Statusänderungen, Kommentare, Mahnungen, SMS/WhatsApp, offene Rechnungen (Summe/Anzahl, unabhängig vom Zeitraum);
  Kacheln „Meine Leads“ je Status (Klick → Leads gefiltert); fällige Rückrufe (bis morgen, Überfällige rot); letzte 10 Aktionen (Klick → Karte in Leads).
- Quelle ist die Kundenhistorie (Activity), Rechnungen und Audit-Log — keine eigene Zählung. Als „gesendet“ zählen echter Versand, Testversand (Testmodus) und vom Agenten bestätigter Versand. „Bestellungen/Umsatz“ = vom Administrator bestätigte Zahlungen für Rechnungen dieses Operators.
- Die Lead-Tabelle steht nur noch im Reiter „Leads“ (keine doppelte Tabelle auf der Startseite).
- Gesprächsdauer/AHT gibt es ohne Fonial-Journal nicht und werden deshalb nicht angezeigt.

## Administrator im Arbeitsplatz: Team-Dashboard und Reiter „Rechnungen“; Kommentar in der Kundenkarte (2026-11-29)

- **Kommentar in der Kundenkarte** (zwischen B und C): aktueller Kurzkommentar mit Datum, Uhrzeit und Autor, darunter bis zu 5 frühere Kommentare aus der Historie. Eingetragen wird weiter in der Tabellenspalte „Kommentar“; die offene Karte lädt nach jeder Änderung in der Zeile neu.
- **Admin-Bereich im Arbeitsplatz** (nicht in der alten Verwaltung, siehe `CLAUDE.md`). Supervisor und Administrator sehen die Reiter **Team-Dashboard · Leads · Rechnungen**; der Administrator landet nach dem Login im Team-Dashboard (`/agent`).
  - **Team-Dashboard:** Zeitraum Heute/7/30 Tage; Summen (Anrufe gestartet, E-Mails, Angebote, Rechnungen gesendet/erstellt, Bestellungen, Umsatz, offene Rechnungen) und Tabelle **je Operator** mit allen Kennzahlen wie im Operator-Dashboard (zusätzlich Mahnungen, SMS/WhatsApp, neue Leads, Statusänderungen, Kommentare), Live-Status als Punkt, Summenzeile. Klick auf den Namen → seine Rechnungen. Gleiche Definitionen wie `agent-stats.ts` (Modul `team-stats.ts`).
  - **Rechnungen:** alle erstellten Rechnungen; Summen offen/bezahlt; Filter offen/bezahlt/alle, Operator, Suche (Nr., Kunde, E-Mail, Kundennr., Produkt); Spalten Nr. (→ Druckansicht), Datum, Kunde mit Lead-Status (→ Karte in Leads), Positionen, Betrag, Operator, Versand (✉ gesendet / 🧪 Testversand / nicht versendet), Zahlung. **„Als bezahlt markieren“** (nur Administrator, mit Rückfrage) = gleiche Logik wie bisher: Rechnung bezahlt, Bestellung in der Historie, Lead des Operators → „Bestellung“. Supervisor sieht nur.
  - Die Bestätigung direkt in der Lead-Zeile/Karte bleibt zusätzlich erhalten.
- Operatoren sehen weder den Reiter noch die Seite (`/agent/invoices` → kein Zugriff).

## Nach der Bestellung: Sperre, Versand, Sendungsnummer, Stammkunden, Zuweisung (2026-11-30)

- **„Bestellung“ ist für den Operator gesperrt** (nach bestätigter Zahlung): Status, Produkt/Menge/Rabatt, Kommentar, Angebot, Rechnung, E-Mail/Mahnung/SMS/WhatsApp und Anrufen sind deaktiviert — in der Oberfläche und serverseitig (`src/modules/leads/lock.ts`, geprüft in den Server-Actions). Erlaubt bleibt nur: **Sendungsnummer an den Kunden** (E-Mail, WhatsApp, SMS; Vorlagen DE/RU/EN mit Link zur Sendungsverfolgung von DHL/DPD/Hermes/GLS/UPS). Der Administrator darf alles.
- **Stand der Bestellung** am Lead (`Contact.orderStage`): 💶 Bezahlt → 📦 Versandt (mit Versanddienst und Sendungsnummer) → ✓ Zugestellt. In „Leads“ unter dem Status sichtbar; im Filter „Bestellung“ zusätzlich Unterfilter Bezahlt / Versandt / Zugestellt.
- **Reiter „Versand“** (Administrator; Supervisor sieht nur): alle vom Administrator bezahlt markierten Bestellungen, Filter Zu versenden / Versandt / Zugestellt / Alle, Suche. Je Zeile Versanddienst + Sendungsnummer eintragen („Versandt“), „Zugestellt“, Sendungsnummer an den Kunden (E-Mail/WhatsApp/SMS).
  **Liste des Lieferanten:** CSV/Excel hochladen oder Text einfügen (Spalten Bestellnr. oder Rechnungsnr. oder Kundennr. · Sendungsnummer · Versanddienst · Status „zugestellt“, mit oder ohne Kopfzeile) → Vorschau mit Zuordnung und Fehlern je Zeile → übernehmen. Bezahlte Kunden wechseln dabei zu „Versandt“ (bzw. „Zugestellt“).
  Versand und Zustellung stehen in der Kundenhistorie (📦 Versand), versendete Sendungsnummern als 🔎.
- **Stammkunden:** 30 Tage nach dem Wechsel in „Bestellung“ kommt der Lead beim **selben Operator** zurück in **„Neue Leads“**, markiert **★ Stammkunde** (Badge in der Tabelle, „Stammkunde seit“ in der Karte) und ist wieder normal bearbeitbar. Läuft beim Öffnen des Arbeitsplatzes und im täglichen Job (`/api/internal/retention`). Frist: `REORDER_DAYS` in `src/modules/leads/regulars.ts`.
- **Zuweisung:** Der Administrator wählt in „Leads“ unter dem Namen den Operator aus (Auswahl statt Text). Offene Rückrufe gehen an den neuen Operator; Eintrag „Betreuer geändert“ in der Historie.

## Korrektur „Bestellung“; Admin: neue Leads verteilen, Produkte & Lieferanten (2026-11-30)

- **„Bestellung“ wählt nur noch der Administrator** (bzw. die bestätigte Zahlung). Operatoren sehen „Bestellung“ nicht mehr im Status-Dropdown, der Server lehnt es ab. Jeder Wechsel zu „Bestellung“ setzt den Stand „Bezahlt“, das Verlassen leert ihn — so ist jede „Bestellung“ gesperrt und zeigt Bezahlt/Versandt/Zugestellt. Gesperrte Zeilen tragen „🔒 Abgeschlossen“.
- Versandstand immer sichtbar: Unterfilter „Bestellung: Alle · Bezahlt · Versandt · Zugestellt“ im Reiter Leads (nicht erst nach Klick), Kacheln „Versandt“/„Zugestellt“ auf der Startseite.
- **Admin-Reiter für neue Leads** (nur Administrator): **New Leads for Operator** (Excel-Import, manuell, Partner, eingehender Anruf), **New Leads Email**, **Leads from WS** (Formular der Webseite). Je Reiter Filter „Nicht zugewiesen“ (Standard) / „Alle neuen“, Suche, Auswahl per Häkchen → **einem Operator zuweisen** oder **mehreren reihum** („Reihum verteilen“). Nicht zugewiesene Leads sehen Operatoren nicht.
  - **Excel-Import im Einheitsformat** (Vorlage zum Herunterladen): Vorname, Nachname, Telefon, Telefon 2, E-Mail, Straße, PLZ, Ort, Sprache, Einwilligung (+ Datum, Quelle, Nachweis), Notiz. Vorschau mit erkannten Spalten und Fehlern je Zeile → Operatoren wählen (keiner = nicht zugewiesen, mehrere = reihum) → importieren. Doppelte Nummern werden nicht neu angelegt. Adresse wird jetzt übernommen (auch im bisherigen Import).
  - **E-Mail:** Lead von Hand erfassen (Postfach-Anbindung folgt). **Webseite:** Schnittstelle `POST /api/leads/website` mit `Authorization: Bearer LEAD_WEBHOOK_SECRET` (JSON oder Formular: name/firstName/lastName, email, phone, message, product, locale, consent); mind. Telefon oder E-Mail; bekannter Kontakt → kein Duplikat, Nachricht als Kommentar; Einwilligung mit Zeitstempel/IP als Nachweis. Ohne Secret inaktiv (401).
- **Reiter „Produkte“** (nur Administrator): **Lieferanten** (Name, Ansprechpartner, E-Mail, Telefon, Webseite, Notiz, API-Adresse, Name der Umgebungsvariable mit dem API-Schlüssel — der Schlüssel selbst steht nie in der Datenbank). Produkte **von Hand** (mit Lieferant), **per Excel** (Einheitsformat Artikelnummer, Name, Preis brutto, USt 0/7/19, Lieferant, Aktiv; Vorschau neu/aktualisiert; gleiche Artikelnummer → aktualisieren) und **per API** („Jetzt über API abrufen“: GET, JSON-Liste oder `{products: [...]}` mit sku, name, price, vatRate; Ergebnis/Fehler am Lieferanten vermerkt). Produkte aktiv/inaktiv schalten; Herkunft (von Hand/Excel/API) sichtbar.

## Ein Termin-Status, geordnete Status, Startseite ohne „Eingehender Anruf“ (2026-11-30)

- **„Rückruf“ und „Termin vereinbart“ zusammengelegt zu einem Status „Termin“** (intern `CALLBACK`; Migration setzt „Termin vereinbart“ auf „Termin“ und entfernt den alten Wert). Bei Auswahl fragt das CRM nach **Datum und Uhrzeit** (Vorschlag: morgen 10:00, ohne Datum kein Speichern); in der Zeile steht ⏰ Termin, „⏰ Termin ändern“ verschiebt ihn (neuer Termin ersetzt den alten). Fällige Termine auf der Startseite, Aufgabe heißt „Termin <Name>“.
- **Reihenfolge und Gruppen** (überall gleich: Filterleiste, Status-Dropdown, Kacheln):
  Verkauf: Neu › Nicht erreicht › Termin › Interessiert › E-Mail gesendet › Angebot gesendet › Rechnung gesendet › **Bestellung** (zuletzt, grün).
  Ausgeschieden: Kein Interesse · Falsche Nummer · Nicht anrufen — eigene Zeile bzw. eigene Gruppe im Dropdown.
  Im Reiter Leads: Zeile 1 Verkaufszyklus mit „›“, Zeile 2 links „Ausgeschieden“, rechts „Bestellung: Bezahlt/Versandt/Zugestellt“.
- **Startseite ohne „Eingehender Anruf“.** Kunden sucht der Operator in „Leads“ (Name, Telefon, E-Mail, Kundennummer); neue Kunden über „+ Neuer Lead“. Die zugehörige Suche (`/api/contacts/search`) ist entfernt.
- Korrektur: Nach „+ Neuer Lead“ im Reiter Leads klappt die Karte des neuen Leads jetzt auch auf derselben Seite auf.

## Wärmere Farben, Status „Interessiert“ entfernt (2026-11-30)

- Farbpalette wärmer: Grautöne `slate` → `stone`, Akzent `sky`/`blue` → `orange`, `indigo` → `amber`; Seitenhintergrund warmes Off-White `#f7f4ef`, Karten bleiben weiß.
- Status „Interessiert“ (INTERESTED) entfällt: Wer interessiert ist, bekommt ein Angebot oder eine Rechnung („Angebot gesendet“ / „Rechnung gesendet“).
  Bestehende Leads mit diesem Status wurden per Migration auf „Neue Leads“ gesetzt; in der Kundenhistorie steht dazu ein Eintrag (via migration).

## Statusleiste in „Leads“ neu gestaltet (2026-11-30)

- Verkaufszyklus als eine zusammenhängende Leiste über die volle Breite (Segmente statt einzelner Pillen), Pfeile zwischen den Schritten, Anzahl als kleines Badge; aktiver Status dunkel, „Bestellung“ grün.
- Zweite Zeile zurückhaltend: „Ausgeschieden“ als Nebenfilter mit Punkt (Nicht anrufen = rot), rechts Bestellstand als grüne Segmentauswahl.

## Statusfilter in „Leads“: links Auswahlliste, rechts „Bestellung“ (2026-12-01)

- Links eine Auswahlliste „Status“: Alle, dann der Verkaufszyklus in Reihenfolge (Neu … Rechnung gesendet), darunter die Gruppe „Ausgeschieden“; jeweils mit Anzahl. Ersetzt die Segmentleiste vom 2026-11-30.
- Rechts „Bestellung“ (grün, mit Anzahl) und daneben der Versandstand Bezahlt / Versandt / Zugestellt.

## Lead-Import: alle Angaben aus der Datei übernehmen (2026-12-01)

- Anlass: Import über „New Leads for Operator“ schlug beim Auftraggeber fehl. Gefundene Ursachen und Abhilfe:
  - Excel speichert Telefonnummern oft als Zahl (49170… ohne „+“, teils 4,9E+11). Bisher wurde daraus eine falsche Nummer (+49 49…) oder die Zeile verworfen. Jetzt: eindeutige internationale Zahlen (49 + 10–11 Ziffern, 79 + 9 Ziffern) und wissenschaftliche Schreibweise werden korrekt gelesen; sonst wie bisher deutsch, zuletzt international.
  - Zeilen nur mit E-Mail (ohne Telefon) werden nicht mehr verworfen; Pflicht ist Telefon oder E-Mail.
  - .xls/.ods: klarer Hinweis „als .xlsx speichern“ statt allgemeinem Fehler; Serverfehler werden angezeigt statt still zu scheitern.
  - Größe max. 4 MB (Vercel nimmt Anfragen bis 4,5 MB an).
- Alle Spalten werden übernommen: bekannte Spalten in die Felder (neu: Land, WhatsApp; Firma jetzt in der Karte sichtbar), die Notiz wird Kommentar des Leads, alle übrigen Spalten mit Inhalt landen in `Contact.importData` und erscheinen in der Kundenkarte unter „Weitere Angaben“ (mit Dateiname als Quelle).
- Bestehender Kunde (gleiche Nummer oder E-Mail): nichts wird überschrieben; leere Felder werden ergänzt, neue Nummern hinzugefügt, weitere Angaben angehängt, Notiz als Kommentar in die Historie.

## Lead-Import in Teilen (2026-12-01)

- Rückmeldung: auf Vercel „Datei wird nicht geladen“. Lokal läuft derselbe Import. Wahrscheinliche Ursache: entfernte Datenbank → Prisma-Transaktion (Standard 5 s) für 200 Zeilen läuft ab bzw. Zeitlimit der Vercel-Funktion.
- Abhilfe: Transaktionen à 25 Zeilen mit Zeitlimit 60 s; der Browser importiert in Teilen à 100 gültige Zeilen (mehrere Aufrufe, Reihum-Verteilung läuft weiter) und zeigt den Fortschritt; `maxDuration = 60` für die Seite. Bricht ein Teil ab, steht da, wie viele schon importiert sind; erneuter Import legt keine Duplikate an.
- Vorschau startet sofort nach Auswahl der Datei; Serverfehler werden protokolliert (Vercel → Logs: „lead import failed“).

## Import: Verwechslung mit „Anwenden“ behoben (2026-12-01)

- Ursache beim Auftraggeber: Auf „New Leads for Operator“ wurde nach der Dateiauswahl „Anwenden/Применить“ gedrückt — das war der Knopf der Suche unter dem Import. Die Seite lud neu, die gewählte Datei war weg.
- Jetzt: Suche heißt „Suchen“ (🔍), auch unter „Versand“. Import als Ablagefläche (Klick oder Drag & Drop) mit Schritten 1–4; Prüfung startet sofort nach der Auswahl, Dateiname bleibt sichtbar; danach nur noch „Importieren“.

## Lead-Import über eigene Route statt Server-Aktion (2026-12-01)

- Rückmeldung: auf Vercel schon bei der Prüfung „Import fehlgeschlagen (Serverfehler)“; lokal läuft dieselbe Datei (auch die heruntergeladene Vorlage) fehlerfrei. Vercel-Protokolle sind von hier nicht einsehbar, Anmeldung am Teststand aus der Entwicklungsumgebung ist gesperrt.
- Abhilfe: Prüfung und Import laufen jetzt über `POST /api/leads/import` (wie der funktionierende Vorlagen-Download, Node-Runtime, nur Administrator, sonst 403) statt über eine Server-Aktion. Bei Fehlern zeigt die Oberfläche (nur für Administratoren) die technische Ursache mit Schritt (form/parse/mapping/import) bzw. HTTP-Status — so lässt sich ein weiterer Fehler ohne Protokolle eingrenzen.

## Import: Fehlerzeilen als Excel, Sammelbestätigung der Einwilligung (2026-12-01)

- „Fehlerzeilen als Excel herunterladen“: alle nicht importierbaren Zeilen mit allen Originalspalten und einer Spalte „Fehler“ (Zeile + Grund). Korrigieren und dieselbe Datei erneut hochladen.
- Erneuter Import derselben Datei ist unschädlich: keine doppelten Kunden, Notizen, weiteren Angaben oder Einwilligungen.
- Auftraggeber: alle Kunden in seinen Dateien haben in Werbeanrufe eingewilligt. Häkchen beim Import: „Alle Kunden in dieser Datei haben eingewilligt (Nachweis liegt uns vor)“ (standardmäßig aus, bewusste Bestätigung). Speichert je Kunde ohne eigene Angabe eine Einwilligung CALLS: Quelle „Import: <Datei> (Sammelbestätigung)“, Datum = Einwilligungsdatum der Zeile oder Importtag, Nachweis „Bestätigt durch <Administrator> am <Datum>“. Ausgenommen: Widerruf oder „Nicht anrufen“. Danach erscheint die UWG-§7-Rückfrage beim Anrufen für diese Kunden nicht mehr.
- Die Rückfrage selbst bleibt für Kunden ohne Einwilligung bestehen (UWG §7: Werbeanruf nur mit vorheriger ausdrücklicher Einwilligung; Nachweispflicht beim Unternehmen).

## Nachrichten: Häkchen „Keine Werbe-Einwilligung …“ entfernt (2026-12-01)

- Auf Wunsch des Auftraggebers: im Dialog E-Mail/SMS/WhatsApp kein Häkchen mehr. Der Operator sendet nach dem Gespräch auf Wunsch des Kunden (Angebot „wie besprochen“).
- Ohne gespeicherte Werbe-Einwilligung wird das in der Kundenhistorie vermerkt (`withoutConsent: true` am Eintrag) — Nachweis, falls nachgefragt wird.
- Unverändert: Sperrliste „Nicht anrufen“ blockiert SMS/WhatsApp; Rückfrage beim Anrufen ohne Einwilligung bleibt (UWG §7). Mit der Sammelbestätigung beim Import entfällt beides für eingewilligte Kunden.

## Eigene Postfächer der Operatoren (2026-12-01)

- E-Mails aus dem CRM gehen mit der Adresse des Operators als Absender raus (From „Name <adresse>“), Reply-To = seine Adresse, Bcc-Kopie an ihn nur mit `MAIL_COPY_TO_SENDER=1` — Standard aus (Wunsch des Auftraggebers: kein doppeltes Datenvolumen; Text steht in der Kundenhistorie). In der Historie steht `from`.
- Versand weiterhin über **einen** SMTP-Zugang (Env-Variablen); keine Passwörter der Operatoren im CRM (Vorgabe: Secrets nur in `.env`). Der SMTP-Dienst muss mit allen Adressen der Domain senden dürfen (Transaktions-Dienst mit Domain-Bestätigung oder Relay); sonst fällt der Absender auf `SMTP_FROM` zurück, Antworten gehen trotzdem an den Operator.
- Adresse je Operator trägt der Administrator auf dem Team-Dashboard ein (Arbeitsplatz-Reiter, nicht `/admin`). Nur eigene Domains (`MAIL_FROM_DOMAINS`, Standard: Domain von `SMTP_FROM`) — auch beim Versand geprüft.
- Gesendete Nachrichten: voller Text in der Kundenhistorie aufklappbar (Betreff anklicken) — ersetzt die Kopie ins Postfach.
- Anleitung für den Auftraggeber: `docs/email-postfaecher.ru.md`.

## Produkt-Import: Export von Supliful (2026-12-02)

- Der CSV-Export von Supliful wird direkt erkannt (Spalten „Title“, „Custom SKU“, „Supliful SKU“, „Retail Price (USD)“, „Cost Price (USD)“, „Description (text)“, „Main image“, „Supliful product page“). Lieferant „Supliful“ wird automatisch angelegt/zugeordnet, falls kein anderer gewählt ist.
- Neue Produktfelder: Einkaufspreis, Beschreibung, Bild (Adresse beim Lieferanten), Produktseite; „Supliful SKU“ → `externalId`. Admin-Liste zeigt Bild, EK und aufklappbare Beschreibung.
- Preise in USD: Kurs im Import angeben (Standard 1 = Zahlen unverändert, z. B. 35,90 $ → 35,90 €). USt. falls nicht in der Datei wählbar, Standard 7 % (Nahrungsergänzungsmittel). Spalte „Status“ (Published/Not published bei Supliful) wird nicht übernommen — „Aktiv“ im CRM bleibt.
- Erneuter Import aktualisiert über eigene Artikelnummer oder Supliful-SKU (keine Duplikate). Import läuft wie beim Lead-Import über eine Route (`/api/products/import`) statt Server-Aktion; Fehler mit technischer Ursache.

## Produkte löschen (2026-12-02)

- Produktliste mit Auswahl: einzeln, alle, alle eines Lieferanten, alle inaktiven → „Ausgewählte löschen“ (mit Rückfrage).
- Produkte mit Bestellungen werden nicht gelöscht, sondern deaktiviert (Bestellungen/Rechnungen bleiben nachvollziehbar). Offene Angebote behalten ihre Positionen (Name/Preis sind Momentaufnahmen); die Produktspalte der Lead-Tabelle wird geleert.

## Telefonie: Zadarma im Testmodus (2026-12-02)

- Anbindung nach offizieller Dokumentation (zadarma.com/en/support/api) und offiziellem PHP-Client: Signatur base64(hex(HMAC-SHA1(methode + query + md5(query)))), Header „Authorization: KEY:SIGNATUR“; Testmodus = `https://api-sandbox.zadarma.com` (`ZADARMA_SANDBOX=1`). Mit den Schlüsseln des Auftraggebers geprüft (Guthaben, SIP-Nummern, Statistik).
- Schlüssel nur als Umgebungsvariablen `ZADARMA_API_KEY`, `ZADARMA_API_SECRET` — nicht im Code, nicht in der Datenbank. (Der Auftraggeber hat sie im Chat geschickt → Empfehlung: im Kabinett neu erzeugen.)
- Administrator, Team-Dashboard, Block „Telefonie · Zadarma“: Modus (nicht verbunden / Testmodus / Live), „Verbindung prüfen“ (Guthaben, SIP-Nummern), „Anrufe der letzten 7 Tage“ (Statistik, Zuordnung zu Leads über die Nummer). Nur lesen: nichts wird gespeichert, nichts gewählt. Grenzen der API: 100 Anfragen/Minute, Statistik 3/Minute.
- Vorbereitet, noch nicht aktiv: Prüfung der Webhook-Signatur (NOTIFY_START/END, NOTIFY_OUT_START/END, NOTIFY_RECORD). Offen beim Auftraggeber: Anrufergebnisse in die Kundenhistorie? Click-to-Call (Rückruf über Zadarma)? SMS über Zadarma? Verhältnis zu Fonial/Zoiper.

## Anrufen ohne Rückfrage zur Einwilligung (2026-12-02)

- Auftraggeber: alle Kunden seiner Datenbank haben in Anrufe eingewilligt; die Rückfrage „keine Einwilligung (UWG §7) … Fortfahren?“ beim Klick auf „Anrufen“ entfällt.
- Ohne gespeicherte Einwilligung wird das am Eintrag „Anruf gestartet“ vermerkt (`withoutConsent: true`) — Nachweis, falls nachgefragt wird. Die Verantwortung für die Einwilligungen liegt beim Auftraggeber.
- Unverändert: Sperrliste und Status „Nicht anrufen“ blockieren den Anruf; Kampagnenanrufe prüfen weiterhin die Einwilligung (alter Bereich, nicht erweitert). Empfehlung bleibt: Einwilligung beim Import per Sammelbestätigung speichern.

## „Anrufen“ über Zadarma (2026-12-02)

- Ist Zadarma eingerichtet und hat der Operator eine Durchwahl der Zadarma-Anlage (Feld `User.extension`, Administrator trägt sie im Block „Telefonie · Zadarma“ auf dem Team-Dashboard ein), löst „Anrufen“ `GET /v1/request/callback/` aus (from = Durchwahl, to = Kundennummer ohne „+“, sip = Durchwahl): Zoiper des Operators klingelt, nach Annahme wählt Zadarma den Kunden. `ZADARMA_PREDICTED=1`: zuerst der Kunde, bei Annahme Verbindung zum Operator.
- Ohne Durchwahl oder ohne Zadarma: wie bisher Zoiper-Link. Fehler von Zadarma werden mit Grund angezeigt; dann kein Eintrag „Anruf gestartet“.
- Historie: „Anruf gestartet“ mit `via: zadarma`. Testmodus (Sandbox): Anforderung geht an die Sandbox, kein echter Anruf.
- Abweichung vom Grundsatz 2026-11-29 (nur Zoiper): das Gespräch läuft weiter im Zoiper, das CRM löst nur die Wahl über Zadarma aus.

## „Anrufen“: Nummer zuverlässig in der Zwischenablage (2026-12-02)

- Rückmeldung: Zoiper öffnet sich, die Nummer kommt aber nicht an (weder aus dem Link noch per Einfügen). Ursache der Zwischenablage: Kopieren erst nach der Server-Antwort — Browser (v. a. Safari) erlauben das nur unmittelbar im Klick.
- Jetzt: Kopieren wird im Klick gestartet (ClipboardItem mit Promise), Inhalt aus der Antwort; Rückfall writeText. Hinweis am Knopf: „in Zoiper einfügen (Strg+V / ⌘+V)“ und „Mein Konto → Varianten testen“, um das Link-Format zu finden, bei dem Zoiper die Nummer selbst übernimmt (tel:/sip:/callto:, Format national/00/+).
- Mit Zadarma-Durchwahl entfällt das Thema: Zadarma wählt selbst.

## Sicherheit: Sofortmaßnahmen (2026-12-04)

- Befund: Repository öffentlich; Demo-Passwort `demo1234` steht in README/Doku; auf dem Teststand liegen echte Kundendaten → jeder hätte sich als `admin@demo.local` anmelden können.
- Anmeldung mit dem Demo-Passwort ist jetzt überall gesperrt, außer mit `ALLOW_DEMO_PASSWORD=1` (lokal, Tests); die Login-Seite zeigt Demo-Zugänge nur dann. Versuche werden protokolliert (`login_demo_password_blocked`) und zählen für die Sperre nach Fehlversuchen.
- Eigener Administrator ohne Datenbankzugriff: `ADMIN_BOOTSTRAP_EMAIL` + `ADMIN_BOOTSTRAP_PASSWORD` (≥ 12 Zeichen) in Vercel → `scripts/bootstrap-admin.mjs` im Build (nach dem Seed): legt den Administrator an oder ersetzt nur ein noch bestehendes Demo-Passwort; ein später selbst geändertes Passwort bleibt. Danach die Variable löschen.
- Abhängigkeiten: next-auth 5.0.0-beta.32 (@auth/core 0.41.3, kritische Lücke), nodemailer 10.6.3 (SMTP-Injection, Adress-Auslegung); `overrides` setzt das gepatchte nodemailer auch bei next-auth ein (dort nur für den nicht genutzten E-Mail-Login). Offen (nur Build-Zeit / nicht genutzt, Major-Updates): prisma 7 (deepmerge-ts, effect), next 16 (postcss), exceljs (uuid).
- Beim Auftraggeber: Repository privat stellen, `DEMO_SEED` entfernen, Vercel Deployment Protection, Zadarma-Schlüssel und ggf. `AUTH_SECRET` erneuern.

## Testzugang (offen)

- Öffentlicher Test-Link aus der Entwicklungsumgebung (Tunnel) ist dort nicht erlaubt. Optionen: lokal starten, Test-Server in DE (z. B. Hetzner) oder Tunnel nach ausdrücklicher Freigabe. Entscheidung steht aus.

## Offen / noch benötigt

- Echte Ticket-Kategorien und 2–3 typische Kundenantworten (sonst bleiben die Standardvorlagen).
- Beispiel-Excel/CSV mit Leads (gern anonymisiert) — um die automatische Spaltenzuordnung an echten Daten zu prüfen.
- Fonial: CSV-Export des Anrufjournals + Info, ob Tarif Webhooks/API bietet — für Phase 6.
- Hosting-Entscheidung — spätestens vor Phase 7.
