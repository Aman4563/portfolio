import { describe, expect, it } from "vitest";
import policy from "../../content/policy.json";
import { isCopySafeWith } from "../../src/lib/copy.ts";
import { DATA_URL, addDays, byMonth, hasSkipped, implausible, indiaDay, newer, oldest, ownerSkipped, parseMerged, parseSnapshot, periodKeys, recentFrom, shown, stale, wordHash } from "../../src/lib/snapshot.ts";
import { clone, sample } from "./sample.ts";

const NOW = Date.parse("2026-09-03T12:00:00Z");
const parse = (v: unknown) => parseSnapshot(v, NOW);
/** The sample with one change made to it. */
const with_ = (change: (s: any) => void) => {
  const s = clone(sample()) as any;
  change(s);
  return s;
};

describe("parseSnapshot", () => {
  it("accepts a valid snapshot and returns only the fields it knows", () => {
    expect(parse(with_((s) => ((s.extra = "<script>"), (s.act.recent.extra = 1), (s.merged[0].html = "<b>"))))).toEqual(sample());
  });

  it.each([null, undefined, "", "text", 5, true, [], {}, [sample()], { v: 1 }])("refuses %j", (v) => expect(parse(v)).toBeNull());

  it.each<[string, (s: any) => void]>([
    ["another version", (s) => (s.v = 2)],
    ["no date", (s) => delete s.at],
    ["a loose date", (s) => (s.at = "3 September 2026")],
    ["a date far in the future", (s) => (s.at = "2027-09-03T06:00:00Z")],
    ["a date an hour ahead of the visitor", (s) => (s.at = "2026-09-03T13:00:00Z")],
    ["a part dated after the file", (s) => (s.read.stars = "2026-09-03T07:00:00Z")],
    ["a period dated after the file", (s) => (s.act.recent.at = "2026-09-03T07:00:00Z")],
    ["a period without a date", (s) => delete s.act.recent.at],
    ["a part without a date", (s) => delete s.read.merged],
    ["no dates for its parts", (s) => delete s.read],
    ["a fix merged after the file", (s) => (s.merged[0].d = "2026-09-04")],
    ["days after the period was read", (s) => (s.act.recent.at = "2026-09-02T06:00:00Z")],
    ["no periods", (s) => (s.act = {})],
    ["only recent", (s) => delete s.act["2025"]],
    ["no recent", (s) => delete s.act.recent],
    ["a strange period name", (s) => (s.act["<b>"] = s.act["2025"])],
    ["a prototype key", (s) => (s.act.constructor = s.act["2025"])],
    ["a total that is not the sum of its days", (s) => (s.act.recent.total = 7)],
    ["a count as text", (s) => (s.act.recent.n[0] = "1")],
    ["a negative count", (s) => (s.act.recent.n = [-1, 4, 3])],
    ["a fraction", (s) => (s.act.recent.n = [1.5, 1.5, 3])],
    ["an empty period", (s) => (s.act.recent.n = [])],
    ["days after the snapshot", (s) => ((s.act.recent.n = [1, 2, 3, 0, 0, 0]))],
    ["days past the end of the year", (s) => (s.act["2025"].n.push(0))],
    ["a period that starts elsewhere", (s) => (s.act.recent.from = "2026-08-01")],
    ["a huge list", (s) => (s.act.recent.n = Array(5000).fill(0))],
    ["no merged fixes", (s) => (s.merged = [])],
    ["merged as an object", (s) => (s.merged = {})],
    ["lines as text", (s) => ((s.merged[0].a = "5"), (s.merged[0].x = 1))],
    ["stars as text", (s) => (s.stars["one/app"] = "1500")],
    ["a strange repository name", (s) => (s.stars["one/app/../x"] = 5)],
    ["a tag with markup", (s) => (s.fin.tag = "v1.2.3<img>")],
    ["no release count", (s) => delete s.fin.releases],
  ])("refuses %s", (_, change) => expect(parse(with_(change))).toBeNull());
});

describe("dates", () => {
  it("allow a visitor's clock to be ten minutes behind, not more", () => {
    const at = Date.parse(sample().at);
    expect(parseSnapshot(sample(), at - 9 * 60_000)).not.toBeNull();
    expect(parseSnapshot(sample(), at - 11 * 60_000)).toBeNull();
  });
  const old = "2026-08-20T06:00:00.000Z";
  it("the page takes the oldest one, and leaves out what GitHub has just given itself", () => {
    expect(oldest(sample())).toBe(sample().at);
    expect(oldest(with_((s) => (s.act["2025"].at = old)))).toBe(old);
    expect(oldest(with_((s) => (s.read.stars = old)))).toBe(old);
    expect(oldest(with_((s) => (s.read.stars = old)), true)).toBe(sample().at);
  });
  it("names the parts that are older than a week", () => {
    expect(stale(sample(), NOW)).toEqual([]);
    const s = with_((x) => ((x.act.recent.at = old), (x.read.release = old), (x.read.stars = "2026-08-28T06:00:00.000Z")));
    expect(stale(s, NOW)).toEqual(["recent, last read 2026-08-20", "release, last read 2026-08-20"]);
  });
});

describe("parseMerged", () => {
  const ok = sample().merged[0];
  it("keeps markup in a title as it is: the page writes it as text", () => {
    expect(parseMerged({ ...ok, t: "<img src=x onerror=alert(1)>" })?.t).toBe("<img src=x onerror=alert(1)>");
  });
  it.each([
    { u: "javascript:alert(1)" },
    { u: "https://evil.example/one/app/pull/7" },
    { u: "https://github.com/one/app/pull/8" },
    { r: "one" },
    { r: "one/app?x=1" },
    { r: "../app" },
    { n: 0 },
    { n: "7" },
    { d: "2026-02-31" },
    { d: "yesterday" },
    { t: "  " },
    { t: "x".repeat(301) },
    { t: 5 },
  ])("refuses %j", (part) => expect(parseMerged({ ...ok, ...part })).toBeNull());
});

describe("newer", () => {
  const later = sample("2026-09-03T09:00:00.000Z");
  it("takes a valid file with a later date", () => expect(newer(sample(), later, NOW)).toEqual(later));
  it("ignores the same date and an older one", () => {
    expect(newer(sample(), sample(), NOW)).toBeNull();
    expect(newer(later, sample(), NOW)).toBeNull();
  });
  it("ignores a later file that is malformed", () => expect(newer(sample(), { ...later, act: null }, NOW)).toBeNull());
  it("reads the daily file from the data branch", () =>
    expect(DATA_URL).toBe("https://raw.githubusercontent.com/Aman4563/portfolio/data/github.json"));
});

describe("what cannot be true", () => {
  const next = (change: (s: any) => void) => {
    const s = clone(sample("2026-09-03T09:00:00.000Z")) as any;
    change(s);
    return s;
  };
  const year = (s: any, days: number) => {
    s.act["2025"].n.fill(0, days);
    s.act["2025"].total = days;
  };
  it.each<[string, (s: any) => void]>([
    ["a year's total falls sharply", (s) => year(s, 200)],
    ["a year goes to zero", (s) => year(s, 0)],
    ["a year is missing", (s) => ((s.act["2024"] = { ...s.act["2025"], from: "2024-01-01", n: Array(366).fill(0), total: 0 }), delete s.act["2025"])],
    ["commits go to zero", (s) => (s.act["2025"].commits = 0)],
    ["stars go to zero", (s) => (s.stars["one/app"] = 0)],
    ["stars halve", (s) => (s.stars["one/app"] = 700)],
    ["pull requests go to zero", (s) => (s.fin.prs = 0)],
  ])("is refused when %s", (_, change) => {
    const s = next(change);
    expect(parse(s), "the file itself is well formed").not.toBeNull();
    expect(implausible(sample(), s)).not.toBe("");
    expect(newer(sample(), s, NOW)).toBeNull();
  });
  it("is refused when most of a short list of fixes disappears", () => {
    const list = (n: number) => ({ ...sample(), merged: Array.from({ length: n }, (_, i) => ({ ...sample().merged[0], n: i + 1, u: `https://github.com/one/app/pull/${i + 1}` })) });
    expect(implausible(list(9), list(4))).toBe("merged fixes disappeared");
    expect(implausible(list(9), list(8))).toBe("");
    expect(implausible(list(1), list(1))).toBe("");
  });
  it("lets small falls and new years through", () => {
    expect(newer(sample(), next((s) => (s.stars["one/app"] = 1490)), NOW)).not.toBeNull();
    expect(newer(sample(), next((s) => year(s, 360)), NOW)).not.toBeNull();
  });
});

describe("the recent period", () => {
  it("starts in September 2026 for a year, and then stays twelve months long", () => {
    expect(recentFrom("2026-12-22")).toBe("2026-09-01");
    expect(recentFrom("2027-08-31")).toBe("2026-09-01");
    expect(recentFrom("2027-09-01")).toBe("2026-09-02");
    expect(recentFrom("2027-10-15")).toBe("2026-10-16");
    for (const end of ["2027-08-31", "2027-10-15", "2028-03-01"]) expect(addDays(recentFrom(end), 364) >= end, end).toBe(true);
  });
  it("is accepted by the page when it has moved", () => {
    const s = with_((x) => {
      x.at = "2027-10-15T06:00:00.000Z";
      x.act.recent = { at: x.at, total: 365, commits: 300, prs: 1, issues: 1, from: "2026-10-16", n: Array(365).fill(1) };
      x.act["2027"] = { at: x.at, total: 288, commits: 200, prs: 1, issues: 1, from: "2027-01-01", n: Array(288).fill(1) };
    });
    const ok = parseSnapshot(s, Date.parse("2027-10-15T12:00:00Z"));
    expect(ok).not.toBeNull();
    expect(periodKeys(ok!)).toEqual(["recent", "2027", "2025"]);
  });
});

describe("what the page leaves out", () => {
  const skip = new Set([wordHash("secretword")]);
  const m = (r: string, t: string) => ({ ...sample().merged[0], r, t });
  it("drops excluded owners by part of their name, and repositories named with a filtered word", () => {
    const s = shown({ merged: [m("Big-Work-AI/x", "Fix"), m("a/secretword", "Fix"), m("a/b", "Fix")] }, skip, ["work"]);
    expect(s.merged.map((x) => x.r)).toEqual(["a/b"]);
  });
  it("keeps a fix whose title has a filtered word, without the title", () => {
    const s = shown({ merged: [m("a/b", "Support Secretword")] }, skip, []);
    expect(s.merged[0].t).toBe("");
  });
  it("hides nothing when the list of owners is empty", () => expect(ownerSkipped("a/b", [""])).toBe(false));
  it("names the employer's organisations in the real policy", () => expect(policy.excludeOwners).toContain("ethara"));
});

it("counts days on Gurugram's calendar", () => {
  expect(indiaDay("2026-09-03T18:29:00Z")).toBe("2026-09-03");
  expect(indiaDay("2026-09-03T18:31:00Z")).toBe("2026-09-04");
});

describe("helpers", () => {
  it("orders periods: recent, then the newest year", () => {
    const s = sample();
    s.act["2026"] = s.act["2023"] = s.act["2025"];
    expect(periodKeys(s)).toEqual(["recent", "2026", "2025", "2023"]);
  });
  it("adds days up by month, with nothing lost", () => {
    const m = byMonth(sample().act["2025"]);
    expect(m).toHaveLength(12);
    expect(m[1]).toEqual(["2025-02", 28]);
    expect(m.reduce((a, [, n]) => a + n, 0)).toBe(365);
  });
  it("recognises every banned word from its hash, as the build's filter does", () => {
    const skip = new Set(policy.bannedWords.map(wordHash));
    for (const w of policy.bannedWords)
      for (const text of [`Add ${w} support`, w.toUpperCase(), `${w}s: a fix`, `use ${w}-4`]) {
        expect(hasSkipped(text, skip), text).toBe(true);
        expect(isCopySafeWith(text, policy.bannedWords), text).toBe(false);
      }
    for (const text of ["Fix the parser", "grokking", "Ollama runtime"]) expect(hasSkipped(text, skip), text).toBe(false);
  });
});
