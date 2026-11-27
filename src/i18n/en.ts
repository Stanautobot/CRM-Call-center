import type { Dictionary } from "./de";

export const en: Dictionary = {
  app: { name: "Call Center CRM" },
  nav: { workspace: "Workspace", supervisor: "Supervisor", admin: "Administration", logout: "Log out" },
  login: {
    title: "Sign in",
    email: "Email",
    password: "Password",
    submit: "Sign in",
    error: "Wrong email or password.",
    demoHint: "Demo accounts (password: demo1234)",
  },
  roles: { AGENT: "Agent", SUPERVISOR: "Supervisor", ADMIN: "Administrator" },
  status: { AVAILABLE: "Available", ON_CALL: "On call", WRAP_UP: "Wrap-up", PAUSE: "Pause", OFFLINE: "Offline" },
  agent: {
    title: "My workspace",
    welcome: "Welcome, {name}",
    myTasks: "My open callbacks",
    myTickets: "My open tickets",
    comingSoon: "Contact search, click-to-call and the result form arrive in phase 2.",
  },
  supervisor: {
    title: "Supervisor overview",
    agents: "Agents",
    openTickets: "Open tickets",
    activeCampaigns: "Active campaigns",
    contacts: "Contacts",
  },
  admin: { title: "Administration", users: "Users", name: "Name", email: "Email", role: "Role", extension: "Extension" },
  common: { language: "Language", forbidden: "You do not have access to this page.", empty: "Nothing here." },
};
