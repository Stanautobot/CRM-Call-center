import { describe, it, expect } from "vitest";
import { EMAIL_TEMPLATES, EMAIL_TEMPLATE_KEYS } from "@/config/tickets";
import { mailtoLink, renderTemplate } from "./templates";

describe("E-Mail-Vorlagen", () => {
  it("füllt Platzhalter in der Sprache des Kontakts", () => {
    const r = renderTemplate("ACK", "ru", { name: "Ольга", number: 42, subject: "Счёт", agent: "Anna" });
    expect(r.subject).toBe("Ваше обращение #42: Счёт");
    expect(r.body).toContain("Здравствуйте, Ольга!");
    expect(r.body).not.toMatch(/\{\w+\}/);
  });
  it("alle Vorlagen in allen Sprachen vorhanden", () => {
    for (const l of ["de", "ru", "en"] as const) for (const k of EMAIL_TEMPLATE_KEYS) expect(EMAIL_TEMPLATES[l][k].body.length).toBeGreaterThan(20);
  });
  it("mailto kodiert Umlaute und Zeilenumbrüche", () => {
    expect(mailtoLink("a@b.de", "Grüße", "x\ny")).toBe("mailto:a%40b.de?subject=Gr%C3%BC%C3%9Fe&body=x%0Ay");
  });
});
