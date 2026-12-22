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

const fix = (r: string, n: number, d: string, t = "x"): Merged => ({ r, n, d, t, u: `https://github.com/${r}/pull/${n}` });

it("lists the newest first and leaves out what has a card", () => {
  const list = [fix("a/one", 1, "2026-12-20"), fix("b/two", 2, "2026-12-22", "fix(x): y"), fix("c/three", 3, "2026-12-21")];
  const rows = mergedSince(list, new Set([list[2].u]));
  expect(rows).toEqual([
    { name: "two", title: "y", where: "b/two, 22 December 2026", url: list[1].u },
    { name: "one", title: "x", where: "a/one, 20 December 2026", url: list[0].u },
  ]);
  expect(list[0].n).toBe(1); // the snapshot itself is not reordered
});

it("says how many more there are", () => expect(moreLabel(30)).toBe("Show 26 more"));
