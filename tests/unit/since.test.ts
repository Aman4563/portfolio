import { describe, expect, it } from "vitest";
import { cleanTitle, mergedSince, moreLabel } from "../../src/lib/since.ts";
import type { Merged } from "../../src/lib/snapshot.ts";

describe("titles are cleaned by rule only", () => {
  it.each([
    ["[zipapp] Return None from get_interpreter when there is no shebang", "Return None from get_interpreter when there is no shebang"],
    ["fix(swagger-editor): render array options", "render array options"],
    ["feat!: drop Node 18", "drop Node 18"],
    ["[3.13] fix(io): close the file", "close the file"],
    ["fix: [parser] keep the tag", "[parser] keep the tag"],
    // Not a tag or a type: kept as written.
    ["openapi3filter: decode cookie arrays", "openapi3filter: decode cookie arrays"],
    ["B020: ignore names a comprehension binds", "B020: ignore names a comprehension binds"],
    ["Fix the thing: it broke", "Fix the thing: it broke"],
    ["fix(): empty scope", "fix(): empty scope"],
    // Nothing left: the whole title stays.
    ["[only]", "[only]"],
    ["fix:", "fix:"],
  ])("%s", (from, to) => expect(cleanTitle(from)).toBe(to));
});

const fix = (r: string, n: number, d: string, more: Partial<Merged> = {}): Merged => ({ r, n, d, t: "x", u: `https://github.com/${r}/pull/${n}`, ...more });
const data = (merged: Merged[]) => ({ merged, stars: { "b/two": 3210 }, about: { "b/two": "Says so itself" } });
const nothing = { ids: new Set<number>(), urls: new Set<string>() };

it("lists the newest first with what is known, and leaves out what has a card", () => {
  const list = [fix("a/one", 1, "2026-12-20"), fix("b/two", 2, "2026-12-22", { t: "fix(x): y", a: 1200, x: 8 }), fix("c/three", 3, "2026-12-21")];
  const rows = mergedSince(data(list), { ...nothing, urls: new Set([list[2].u]) });
  expect(rows).toEqual([
    { name: "two", about: "Says so itself", title: "y", size: "3.2k stars, 1,200 lines added, 8 removed", where: "b/two, 22 December 2026", url: list[1].u },
    { name: "one", about: "", title: "x", size: "", where: "a/one, 20 December 2026", url: list[0].u },
  ]);
  expect(list[0].n).toBe(1); // the snapshot itself is not reordered
});

it("knows a carded fix by its number on GitHub after its repository was renamed", () => {
  expect(mergedSince(data([fix("new-owner/new-name", 1, "2026-12-20", { id: 77 })]), { ...nothing, ids: new Set([77]) })).toEqual([]);
});

it("shows only name, date and link when the title is left out", () =>
  expect(mergedSince(data([fix("b/two", 1, "2026-12-20", { t: "", a: 5, x: 2 })]), nothing)[0]).toMatchObject({ name: "two", about: "", title: "Read the change", size: "", where: "b/two, 20 December 2026" }));

it("counts one line as a line", () => expect(mergedSince(data([fix("a/one", 1, "2026-12-20", { a: 1, x: 1 })]), nothing)[0].size).toBe("1 line added, 1 removed"));

it("says how many more there are", () => expect(moreLabel(30)).toBe("Show 26 more"));
