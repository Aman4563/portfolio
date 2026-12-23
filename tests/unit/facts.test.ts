// The claims a reader would check, word for word, in the built page.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { distFiles, parsePage, readDist } from "./dist.ts";

const page = parsePage("index.html");
const text = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("headline figures", () => {
  it("come with these labels", () => {
    const tiles = [...page.querySelectorAll("#results .bt")].map((t) => [text(t.querySelector(".nm .vh")), text(t.querySelector("h3"))]);
    expect(tiles).toEqual([
      ["98%", "Less manual evaluation work"],
      ["50%+", "Faster Docker image builds"],
      ["30%", "Lower API cost, same accuracy"],
      ["$100K+", "Saved in token costs"],
    ]);
    expect(text(page.querySelector("#results"))).toContain("The pictures are illustrations, not measurements.");
  });
  it("draw the cost curve 30% lower at its end", () => {
    const d = [...page.querySelectorAll("#results .rz3 path.dr")].at(-1)!.getAttribute("d")!;
    const n = d.match(/[\d.]+/g)!.map(Number);
    const [start, end] = [190 - n[1], 190 - n.at(-1)!];
    expect(1 - end / start).toBeCloseTo(0.3, 2);
  });
});

describe("projects", () => {
  const facts = (id: string) => [...page.querySelectorAll(`#p-${id} dl > div`)].map((d) => [text(d.querySelector("dt")), text(d.querySelector("dd"))]);
  const status = (id: string) => text(page.querySelector(`#p-${id} .stt`));
  it("say what is finished and what is not", () => {
    expect(status("rbi")).toBe("In development");
    expect(status("try")).toBe("In development");
    expect(status("fin")).toMatch(/^Shipped, v\d+\.\d+\.\d+$/);
  });
  it("count what they say they count", () => {
    expect(facts("rbi")).toEqual([["266", "RBI documents collected"]]);
    expect(facts("lum")).toEqual([["23", "parts"], ["116", "chapters and workbooks"]]);
    expect(facts("fin")[0][1]).toBe("pull requests merged in this project");
  });
});

it("every simulated scene and chart is labelled", () => {
  expect(text(page.querySelector("#hero"))).toContain("Simulated. Drag to turn.");
  const notes = [...page.querySelectorAll("#research .note")].map(text);
  expect(notes.filter((n) => /simulated/i.test(n))).toEqual([
    "Simulated tasks, from easy to very hard. Each dot is one task.",
    "Average of 20 simulated agents trained with and without hidden tests.",
  ]);
});

it("no fix is claimed as found, only as written and merged", () => {
  expect(text(page.querySelector("#open .top p"))).toBe("I wrote each fix, and the maintainers merged it.");
});

it("the public address is the only one anywhere in the output", () => {
  const { email } = JSON.parse(readFileSync("content/resume.json", "utf8")) as { email: string };
  const found = new Set(distFiles(/\.(html|js|css|json|xml|txt|svg|webmanifest)$/).flatMap((f) => readDist(f).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi) ?? []));
  expect([...found]).toEqual([email]);
});
