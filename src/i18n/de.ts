export const de = {
  app: { name: "Call-Center CRM" },
  nav: { workspace: "Arbeitsplatz", supervisor: "Supervisor", admin: "Verwaltung", logout: "Abmelden" },
  login: {
    title: "Anmelden",
    email: "E-Mail",
    password: "Passwort",
    submit: "Anmelden",
    error: "E-Mail oder Passwort ist falsch.",
    demoHint: "Demo-Zugänge (Passwort: demo1234)",
  },
  roles: { AGENT: "Agent", SUPERVISOR: "Supervisor", ADMIN: "Administrator" },
  status: { AVAILABLE: "Verfügbar", ON_CALL: "Im Gespräch", WRAP_UP: "Nachbearbeitung", PAUSE: "Pause", OFFLINE: "Offline" },
  agent: {
    title: "Mein Arbeitsplatz",
    welcome: "Willkommen, {name}",
    myTasks: "Meine offenen Rückrufe",
    myTickets: "Meine offenen Tickets",
    comingSoon: "Kontaktsuche, Click-to-Call und Ergebnisformular folgen in Phase 2.",
  },
  supervisor: {
    title: "Supervisor-Übersicht",
    agents: "Agenten",
    openTickets: "Offene Tickets",
    activeCampaigns: "Aktive Kampagnen",
    contacts: "Kontakte",
  },
  admin: { title: "Verwaltung", users: "Benutzer", name: "Name", email: "E-Mail", role: "Rolle", extension: "Durchwahl" },
  common: { language: "Sprache", forbidden: "Kein Zugriff auf diese Seite.", empty: "Keine Einträge." },
};

export type Dictionary = typeof de;
