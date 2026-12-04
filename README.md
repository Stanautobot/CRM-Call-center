# Call-Center CRM

CRM für ein gemischtes Call-Center (Inbound-Support + Outbound-Vertrieb) mit Telefonie über **Fonial** und Softphone **Zoiper**. Oberfläche: Deutsch / Русский / English.

Status: Der gesamte Arbeitsablauf des Operators läuft im **Arbeitsplatz → Leads**: Lead-Tabelle mit Status, Produkt, Rabatt, Kommentar und Aktionen (Rechnung, E-Mail, Mahnung, Anrufen über Zoiper, WhatsApp, SMS), Kundenkarte (A Persönliche Daten, B Kontaktdaten mit Einwilligung, C Bestellhistorie mit offenen Rechnungen, D Kundenhistorie, rechts das Angebot), neuer Lead, eingehende Anrufe, Verkaufszyklus Angebot gesendet → Rechnung gesendet → Zahlung bestätigt (Administrator) → Bestellung, DSGVO-Auskunft/Löschung. Dazu Lead-Import (Excel/CSV) und Kampagnen für Supervisor, Supervisor-Dashboard, Verwaltung.
Entfernt (2026-11-29): Kontakte, Kampagnen-Modus, Tickets, Wissen, Trichter, Anrufjournal — siehe `docs/decisions.md`.

## Voraussetzungen

- Node.js 20+ (`node -v`)
- Docker Desktop (Windows/macOS) oder Docker Engine (Linux)
- git

## Lokal starten

```bash
cp .env.example .env          # danach AUTH_SECRET in .env setzen: npx auth secret
npm install
npm run db:up                 # PostgreSQL in Docker starten
npx prisma migrate deploy     # Tabellen anlegen
npm run db:seed               # Demo-Daten (löscht vorhandene Daten!)
npm run dev                   # http://localhost:3000
```

Für die Tests werden zwei zusätzliche, leere Datenbanken benötigt (einmalig):

```bash
docker compose exec db psql -U crm -c "CREATE DATABASE crm_test;" -c "CREATE DATABASE crm_e2e;"
```

### Demo-Zugänge (Passwort `demo1234`, nur lokal)

Das Demo-Passwort funktioniert nur mit `ALLOW_DEMO_PASSWORD=1` (lokal, Tests) — auf Servern ist die Anmeldung damit gesperrt, weil es hier öffentlich steht. Eigener Administrator auf dem Server: `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` (siehe `.env.example`).

| Rolle | E-Mail | Startseite |
|---|---|---|
| Agent | `agent1@demo.local` … `agent5@demo.local` | /agent |
| Supervisor | `supervisor@demo.local` | /supervisor |
| Admin | `admin@demo.local` | /admin |

## Telefonie Stufe 0: Zoiper als Standard-App für `tel:`-Links

Klick auf „Anrufen“ im CRM übergibt **nur** die Nummer an Zoiper (`tel:+49…`-Link; Sperrliste und bei Kampagnenanrufen die Einwilligung werden vorher auf dem Server geprüft) und vermerkt „Anruf gestartet · Datum · Operator“ im Kundenverlauf. Das Gespräch selbst erfasst das CRM nicht: kein Anruf-Datensatz, kein Timer, kein automatischer Status. Nach dem Gespräch wählt der Agent den Lead-Status in der Lead-Tabelle. Ein Anrufjournal mit Dauer und Kennzahlen kommt später aus dem Fonial-Journal (Phase 6).
Das Betriebssystem gibt diesen Link an die Standard-App für Telefonie weiter — das muss **Zoiper** sein (mit dem Fonial-SIP-Konto eingerichtet).

**Windows 10/11**
1. Zoiper installieren und mit dem Fonial-Konto anmelden.
2. *Einstellungen → Apps → Standard-Apps → „Standardwerte nach Protokoll auswählen“* (Win 11: unten „Standardwerte nach Linktyp auswählen“).
3. Bei **TEL** (und ggf. **CALLTO**, **SIP**) Zoiper auswählen.

**macOS**
1. Zoiper installieren und mit dem Fonial-Konto anmelden.
2. Standard-App für Anrufe wird unter macOS in *FaceTime → Einstellungen → „Standard für Anrufe“* gewählt. Dort Zoiper auswählen, falls aufgeführt.
3. Taucht Zoiper dort nicht auf: in den Einstellungen von Zoiper nach der Option für die Registrierung als Standard-App für `tel:`/`sip:`-Links suchen bzw. die Zoiper-Dokumentation zu Ihrer Version prüfen.

**Öffnet sich Skype oder Teams statt Zoiper?** Diese Programme belegen oft `tel:`. Zwei Lösungen:
1. Im Betriebssystem Zoiper als Standard für **TEL** (und **CALLTO**) wählen (siehe oben), oder
2. im CRM unter **Mein Konto** (Klick auf den eigenen Namen oben rechts) die Link-Art **`sip:`** wählen — `sip:`-Links gehen in der Regel an SIP-Softphones wie Zoiper. Dort gibt es auch einen Test-Knopf.
   Unter Windows ggf. zusätzlich bei Protokoll **SIP** Zoiper auswählen.

**Zoiper öffnet sich, aber die Nummer fehlt bzw. es wird nicht gewählt?** Softphones verstehen nicht jedes Format. Unter **Mein Konto → „Varianten testen“** eine Test-Nummer eingeben und die angezeigten Links (`sip:0351…`, `sip:0351…@SIP-Server`, `tel:…`, `callto:…`, jeweils mit `0351…` / `0049…` / `+49…`) der Reihe nach öffnen; die funktionierende mit „Verwenden“ übernehmen. Den SIP-Server findet man in Zoiper in den Kontoeinstellungen (Domain/Host). Als Notlösung kopiert „Anrufen“ die Nummer zusätzlich in die Zwischenablage → in Zoiper Strg+V.

**Test:** im Browser `tel:+4930123456` (bzw. `sip:+4930123456`) in die Adresszeile eingeben → Zoiper öffnet sich mit der Nummer.
Chrome/Edge fragen beim ersten Mal „Zoiper öffnen?“ — Häkchen „Immer erlauben“ setzen, dann reicht ein Klick.

**Eingehende Anrufe (Stufe 0):** Zoiper zeigt die Nummer des Anrufers → Agent tippt sie auf dem Arbeitsplatz in „Nummer des Anrufers“ → CRM findet den Kontakt sofort → „Kundenkarte öffnen“ (unbekannt: „Neuen Kontakt anlegen“, Nummer vorausgefüllt). Automatisches Öffnen (Screen-Pop) folgt mit der Fonial-Integration (Phase 6), sofern Fonial das unterstützt.

## Tests

```bash
npm test            # Unit- und Integrationstests (Vitest, eigene DB crm_test)
npm run test:e2e    # Browser-Tests (Playwright, eigene DB crm_e2e, Port 3100; baut und startet die App selbst)
npm run typecheck
```

## Projektstruktur

```
src/app/(agent)/       Arbeitsplatz Agent
src/app/(supervisor)/  Supervisor-Übersicht
src/app/(admin)/       Verwaltung
src/modules/           Fachmodule (Kontakte, Anrufe, Tickets, Kampagnen …) — ab Phase 2
src/telephony/         alles Fonial-Spezifische (Provider-Schnittstelle) — ab Phase 2
src/config/sla.ts      SLA-Regeln je Priorität
src/config/tickets.ts  Ticket-Kategorien, SLA-Warnschwelle, E-Mail-Vorlagen (de/ru/en)
src/i18n/              Übersetzungen de/ru/en
prisma/schema.prisma   Datenmodell
docs/decisions.md      Entscheidungen und Annahmen
```

## Recht (Hinweis, keine Rechtsberatung)

DSGVO (Hosting in der EU, Audit-Log, Auskunft/Löschung), UWG §7 (B2C-Werbeanrufe nur mit Einwilligung), Gesprächsaufzeichnung nur mit Zustimmung. Vor dem Livegang juristisch prüfen lassen.
