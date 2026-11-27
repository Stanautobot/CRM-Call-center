import { describe, it, expect } from "vitest";
import { phoneSearchDigits } from "./search";

describe("phoneSearchDigits", () => {
  it.each([
    ["0351 400", "49351400"],
    ["+49 351 4", "493514"],
    ["0049 351", "49351"],
    ["(0351) 40-0", "49351400"],
    ["351400", "351400"],
  ])("%s → %s", (q, d) => expect(phoneSearchDigits(q)).toBe(d));

  it.each(["Müller", "anna@x.de", "12", ""])("kein Telefon: %s", (q) => expect(phoneSearchDigits(q)).toBeNull());
});
