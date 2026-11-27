# Call-Center CRM

CRM für ein gemischtes Call-Center (Inbound-Support + Outbound-Vertrieb) mit Telefonie über **Fonial** und Softphone **Zoiper**. Oberfläche: Deutsch / Русский / English.

Status: **Phase 1 (Grundgerüst)** — Login mit Rollen, Datenmodell, Demo-Daten.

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

### Demo-Zugänge (Passwort `demo1234`)

| Rolle | E-Mail | Startseite |
|---|---|---|
| Agent | `agent1@demo.local` … `agent5@demo.local` | /agent |
| Supervisor | `supervisor@demo.local` | /supervisor |
| Admin | `admin@demo.local` | /admin |

## Tests

```bash
npm test            # Unit-Tests (Vitest)
npm run test:e2e    # Browser-Tests (Playwright; baut und startet die App selbst)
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
src/i18n/              Übersetzungen de/ru/en
prisma/schema.prisma   Datenmodell
docs/decisions.md      Entscheidungen und Annahmen
```

## Recht (Hinweis, keine Rechtsberatung)

DSGVO (Hosting in der EU, Audit-Log, Auskunft/Löschung), UWG §7 (B2C-Werbeanrufe nur mit Einwilligung), Gesprächsaufzeichnung nur mit Zustimmung. Vor dem Livegang juristisch prüfen lassen.
