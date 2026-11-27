import { describe, it, expect } from "vitest";
import { canAccess, homeFor, isPublicPath } from "./rbac";

describe("canAccess", () => {
  it("Agent: nur Arbeitsplatz", () => {
    expect(canAccess("AGENT", "/agent")).toBe(true);
    expect(canAccess("AGENT", "/supervisor")).toBe(false);
    expect(canAccess("AGENT", "/admin/users")).toBe(false);
  });
  it("Supervisor: Arbeitsplatz + Supervisor, keine Verwaltung", () => {
    expect(canAccess("SUPERVISOR", "/agent")).toBe(true);
    expect(canAccess("SUPERVISOR", "/supervisor")).toBe(true);
    expect(canAccess("SUPERVISOR", "/admin")).toBe(false);
  });
  it("Kampagnen und Import nur Supervisor/Admin, Kampagnen-Modus und Trichter für alle", () => {
    expect(canAccess("AGENT", "/campaigns")).toBe(false);
    expect(canAccess("AGENT", "/import")).toBe(false);
    expect(canAccess("SUPERVISOR", "/campaigns/abc")).toBe(true);
    expect(canAccess("AGENT", "/dialer")).toBe(true);
    expect(canAccess("AGENT", "/deals")).toBe(true);
  });
  it("Admin: alles", () => {
    for (const p of ["/agent", "/supervisor", "/admin"]) expect(canAccess("ADMIN", p)).toBe(true);
  });
  it("ohne Rolle: nichts", () => {
    expect(canAccess(undefined, "/agent")).toBe(false);
  });
  it("Präfix muss ganzes Segment sein", () => {
    expect(canAccess("AGENT", "/administrator-hilfe")).toBe(true);
  });
});

describe("homeFor / isPublicPath", () => {
  it("Startseiten", () => {
    expect(homeFor("AGENT")).toBe("/agent");
    expect(homeFor("SUPERVISOR")).toBe("/supervisor");
    expect(homeFor("ADMIN")).toBe("/admin");
  });
  it("öffentliche Pfade", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/api/auth/callback/credentials")).toBe(true);
    expect(isPublicPath("/agent")).toBe(false);
  });
});
