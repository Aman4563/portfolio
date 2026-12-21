import { afterAll, describe, it, expect } from "vitest";
import { formatDate, formatGap, gapNow, gurugramTime } from "../../src/lib/time.ts";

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

describe("formatDate", () => {
  it("formats d MMM yyyy", () => {
    expect(formatDate("2026-12-21T15:28:38.672Z")).toBe("21 Dec 2026");
  });
  it("rolls over on the IST date", () => {
    expect(formatDate("2026-12-21T19:00:00Z")).toBe("22 Dec 2026");
  });
  it("spells September as Sep", () => {
    expect(formatDate("2026-09-05T10:00:00Z")).toBe("5 Sep 2026");
  });
});

describe("gapNow", () => {
  const original = process.env.TZ;
  const at = (tz: string, iso: string) => {
    process.env.TZ = tz;
    return gapNow(new Date(iso));
  };
  afterAll(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  it("is DST-aware for the visitor", () => {
    expect(at("America/Los_Angeles", "2026-12-21T09:00:00Z")).toBe("13h30m ahead of you");
    expect(at("America/Los_Angeles", "2026-07-15T09:00:00Z")).toBe("12h30m ahead of you");
    expect(at("Asia/Kolkata", "2026-07-15T09:00:00Z")).toBe("same time as you");
  });
});
