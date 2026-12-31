import { describe, expect, it } from "vitest";
import { cleanTitle, fixesLine, mergedSince, moreLabel } from "../../src/lib/since.ts";
import type { Merged } from "../../src/lib/snapshot.ts";

describe("titles are cleaned by rule only", () => {
  it.each([
    ["[zipapp] Return None from get_interpreter when there is no shebang", "Return None from get_interpreter when there is no shebang"],
    ["fix(swagger-editor): render array options", "Render array options"],
    ["feat!: drop Node 18", "Drop Node 18"],
    ["[3.13] fix(io): close the file", "Close the file"],
    ["fix: [parser] keep the tag", "[parser] keep the tag"],
    ["openapi3filter: decode cookie arrays", "Decode cookie arrays"],
    ["B020: ignore names a comprehension binds", "Ignore names a comprehension binds"],
    ["add a flag", "Add a flag"],
    // A name from code keeps its first letter.
    ["fix: get_interpreter returns None", "get_interpreter returns None"],
    // Not a prefix: kept as written.
    ["Fix the thing: it broke", "Fix the thing: it broke"],
    ["fix(): empty scope", "fix(): empty scope"],
    // Nothing left: the whole title stays.
    ["[only]", "[only]"],
    ["fix:", "Fix:"],
  ])("%s", (from, to) => expect(cleanTitle(from)).toBe(to));
});

const fix = (r: string, n: number, d: string, more: Partial<Merged> = {}): Merged => ({ r, n, d, t: "x", u: `https://github.com/${r}/pull/${n}`, ...more });
const data = (merged: Merged[], stars: Record<string, number> = { "a/one": 1, "b/two": 3210 }) => ({ merged, stars });
const nothing = { ids: new Set<number>(), urls: new Set<string>(), names: new Map<string, string>() };

it("lists the newest first, and leaves out what has a card", () => {
  const list = [fix("a/one", 1, "2026-12-20", { a: 1, x: 0 }), fix("b/two", 2, "2026-12-22", { t: "fix(x): y", a: 1200, x: 8 }), fix("c/three", 3, "2026-12-21")];
  const rows = mergedSince(data(list), { ...nothing, urls: new Set([list[2].u]) });
  expect(rows).toEqual([
    { name: "two", title: "Y", size: "3.2k stars, 1,200 lines added, 8 removed", where: "b/two, 22 December 2026", url: list[1].u },
    { name: "one", title: "X", size: "1 star, 1 line added, 0 removed", where: "a/one, 20 December 2026", url: list[0].u },
  ]);
  expect(list[0].n).toBe(1); // the snapshot itself is not reordered
});

it("gives every row the same fields: stars and lines only when they are known for all", () => {
  const sizes = (one: Partial<Merged>, stars?: Record<string, number>) => mergedSince(data([fix("b/two", 2, "2026-12-22", { a: 5, x: 2 }), fix("a/one", 1, "2026-12-20", one)], stars), nothing).map((r) => r.size);
  expect(sizes({})).toEqual(["3.2k stars", "1 star"]);
  expect(sizes({ a: 3, x: 0 }, { "b/two": 9 })).toEqual(["5 lines added, 2 removed", "3 lines added, 0 removed"]);
  expect(sizes({}, {})).toEqual(["", ""]);
});

it("knows a carded fix by its number on GitHub after its repository was renamed", () => {
  expect(mergedSince(data([fix("new-owner/new-name", 1, "2026-12-20", { id: 77 })]), { ...nothing, ids: new Set([77]) })).toEqual([]);
});

it("says what the link does when the title is left out", () =>
  expect(mergedSince(data([fix("b/two", 1, "2026-12-20", { t: "" })]), nothing)[0]).toMatchObject({ name: "two", title: "Read the change", where: "b/two, 20 December 2026" }));

it("calls a repository what its card calls it", () =>
  expect(mergedSince(data([fix("b/two", 1, "2026-12-20")]), { ...nothing, names: new Map([["b/two", "Second"]]) })[0]).toMatchObject({ name: "Second", where: "b/two, 20 December 2026" }));

it("says how many more there are", () => expect(moreLabel(30)).toBe("Show 26 more"));

describe("the sentence above the fixes", () => {
  const list = [fix("a/one", 1, "2026-12-20"), fix("a/one", 2, "2026-12-21"), fix("b/two", 1, "2026-12-22", { id: 77 })];
  const card = (r: string, n: number, id: number) => ({ ids: new Set([id]), urls: new Set([fix(r, n, "2026-12-22").u]), names: new Map([[r, "Card"]]) });

  it("counts fixes and projects, with and without a card", () => {
    expect(fixesLine(data(list), nothing)).toBe("3 fixes merged in 2 projects.");
    expect(fixesLine(data(list), card("b/two", 1, 77))).toBe("3 fixes merged in 2 projects.");
    expect(fixesLine(data([...list, fix("c/three", 1, "2026-12-23")]), card("b/two", 1, 77))).toBe("4 fixes merged in 3 projects.");
  });
  it("counts a card once after its repository was renamed", () => expect(fixesLine(data(list), card("b/old-name", 1, 77))).toBe("3 fixes merged in 2 projects."));
  it("counts a card that the data has lost", () => expect(fixesLine(data(list), card("d/four", 9, 99))).toBe("4 fixes merged in 3 projects."));
  it("knows one from many", () => expect(fixesLine(data([list[0]]), nothing)).toBe("1 fix merged in 1 project."));
});
