import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { edgesOf, knn } from "../../src/visual/graph";
import { parsePage } from "./dist";

// What the built home page ships to the hero field: the real points, in list order, and their k = 3 nearest-neighbour
// links, computed at build time from those same coordinates.
const galaxy = JSON.parse(readFileSync("public/galaxy.json", "utf8")) as { items: { title: string; source: string; p: number[] }[] };
const SOURCES = ["lumen", "finresearch", "project"];
const ordered = SOURCES.flatMap((s) => galaxy.items.filter((i) => i.source === s));

describe("the hero field in the build", () => {
  const doc = parsePage("index.html");
  const points = JSON.parse(doc.querySelector("[data-galaxy-points]")!.textContent!) as number[][];
  const links = JSON.parse(doc.querySelector("[data-galaxy-links]")!.textContent!) as number[];

  it("ships every real point, in the list's order", () => {
    expect(points).toEqual(ordered.map((i) => i.p));
    const rows = [...doc.querySelectorAll("[data-galaxy-list] li[data-source] a")].map((a) => a.textContent?.trim());
    expect(rows).toEqual(ordered.map((i) => i.title));
  });

  it("ships exactly the k = 3 nearest-neighbour links of those points", () => {
    const pairs: number[][] = [];
    for (let i = 0; i < links.length; i += 2) pairs.push([links[i], links[i + 1]]);
    expect(pairs).toEqual(edgesOf(knn(points, 3)));
  });

  it("names the real total in the list link and the counts in the caption", () => {
    expect(doc.querySelector("[data-galaxy-toggle]")!.textContent!.replace(/\s+/g, " ").trim()).toBe(`Browse all ${ordered.length} as a list`);
    const counts = [...doc.querySelectorAll(".galaxy-key b")].map((b) => Number(b.textContent));
    expect(counts).toEqual(SOURCES.map((s) => ordered.filter((i) => i.source === s).length));
  });

  it("carries a grain tile of 2 KB or less per theme, inline", () => {
    const style = doc.querySelector(".bg")!.getAttribute("style")!;
    for (const name of ["--grain-dark", "--grain-light"]) {
      const m = style.match(new RegExp(`${name}:\\s*(url\\("[^"]+"\\))`));
      expect(m, name).not.toBeNull();
      expect(new TextEncoder().encode(m![1]).length).toBeLessThanOrEqual(2048);
    }
  });
});
