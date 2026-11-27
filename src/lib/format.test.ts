import { describe, it, expect } from "vitest";
import { formatDuration } from "./format";

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [59, "0:59"],
    [125, "2:05"],
    [3725, "1:02:05"],
    [null, "—"],
  ])("%s → %s", (s, r) => expect(formatDuration(s)).toBe(r));
});
