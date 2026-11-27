import { describe, it, expect } from "vitest";
import { de } from "./de";
import { ru } from "./ru";
import { en } from "./en";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("Übersetzungen", () => {
  it("ru und en haben dieselben Schlüssel wie de", () => {
    expect(keys(ru).sort()).toEqual(keys(de).sort());
    expect(keys(en).sort()).toEqual(keys(de).sort());
  });
  it("keine leeren Texte", () => {
    for (const d of [de, ru, en]) {
      const flat = JSON.stringify(d);
      expect(flat).not.toMatch(/:""/);
    }
  });
});
