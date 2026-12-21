import { describe, it, expect } from "vitest";
import { formatGap, gurugramTime } from "../../src/lib/time.ts";

describe("formatGap", () => {
  it.each([
    [0, "same time as you"],
    [330, "5h30m ahead of you"],
    [-330, "5h30m behind you"],
    [780, "13h ahead of you"],
    [45, "0h45m ahead of you"],
    [-15, "0h15m behind you"],
    [540, "9h ahead of you"],
  ])("%d gives %s", (d, out) => {
    expect(formatGap(d)).toBe(out);
  });
});

describe("gurugramTime", () => {
  it("formats HH:mm in Asia/Kolkata", () => {
    expect(gurugramTime(new Date("2026-12-21T19:59:00Z"))).toBe("01:29");
  });
});
