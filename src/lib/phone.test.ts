import { describe, it, expect } from "vitest";
import { normalizePhone, formatPhone } from "./phone";

describe("normalizePhone", () => {
  it.each([
    ["0351 1234567", "+493511234567"],
    ["+49 351 1234567", "+493511234567"],
    ["0049 351/1234567", "+493511234567"],
    ["(0351) 123-4567", "+493511234567"],
    ["0171 2345678", "+491712345678"],
    ["+43 1 5123456", "+4315123456"],
    ["1701112223", "+491701112223"], // Excel hat die führende 0 entfernt
  ])("%s → %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(["", "   ", "abc", "123", "12345", "030 123", null, undefined])("ungültig: %s", (input) => {
    expect(normalizePhone(input as string)).toBeNull();
  });
});

describe("formatPhone", () => {
  it("formatiert international", () => {
    expect(formatPhone("+493511234567")).toBe("+49 351 1234567");
  });

  it("Excel-Zahlen ohne „+“ und in wissenschaftlicher Schreibweise", () => {
    expect(normalizePhone("491701234567")).toBe("+491701234567");
    expect(normalizePhone("4915112345678")).toBe("+4915112345678");
    expect(normalizePhone("4,91701234567E+11")).toBe("+491701234567");
    expect(normalizePhone("79161234567")).toBe("+79161234567");
    expect(normalizePhone("1701234567")).toBe("+491701234567"); // führende 0 von Excel abgeschnitten
    expect(normalizePhone("03511234567")).toBe("+493511234567");
  });
});
