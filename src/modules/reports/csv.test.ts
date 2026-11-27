import { describe, it, expect } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("Semikolon, Dezimalkomma, Anführungszeichen, BOM", () => {
    expect(toCsv(["a", "b"], [["x;y", 1.5], ['sag "hi"', null], [3, 0.125]])).toBe(
      '﻿a;b\r\n"x;y";1,50\r\n"sag ""hi""";\r\n3;0,13\r\n',
    );
  });
});
