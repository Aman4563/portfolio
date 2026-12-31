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

it("the result on Docker images says no more than the resume", () => {
  expect(text(page.querySelector("#results .rz2 .bx p"))).toBe("I optimised the containers, which also sped up deployments.");
  expect(readFileSync("content/resume.json", "utf8")).toMatch(/Optimised Docker containerisation, .* and speeding up deployments\./);
});

describe("projects", () => {
  const facts = (id: string) => [...page.querySelectorAll(`#p-${id} dl > div`)].map((d) => [text(d.querySelector("dt")), text(d.querySelector("dd"))]);
  const status = (id: string) => text(page.querySelector(`#p-${id} .stt`));
  it("say what is finished and what is not", () => {
    expect(status("rbi")).toBe("In development");
    expect(status("try")).toBe("In development");
    expect(status("ans")).toBe("Finished");
    for (const id of ["aud", "sms", "lum"]) expect(status(id), id).toBe("Live");
    expect(status("fin")).toMatch(/^Shipped, v\d+\.\d+\.\d+$/);
  });
  it("are introduced by what is done and what is not", () => {
    expect(text(page.querySelector("#projects .top p"))).toBe("Three tools I designed and built, two more in development, and two studies I ran. Each one has a part you can try right here.");
    expect(page.querySelector("#projects .top p")?.closest("[data-src]")?.getAttribute("data-src"), "where its numbers come from").toBe("projects");
  });
  it("in development, claim in the present only what their repositories can do today", () => {
    const words = (id: string) => text(page.querySelector(`#p-${id} .tx > p`));
    expect(words("try")).toMatch(/^Will show which coding agent suits your codebase.* works today\. Measuring agents comes next\.$/);
    expect(words("rbi")).toMatch(/^Will let you search .* works today\. The website comes next\.$/);
    expect(facts("try")).toEqual([["7", "tasks ready so far, all from one project, 3 of them with weak tests"]]);
    const { projects } = JSON.parse(readFileSync("content/projects.json", "utf8")) as { projects: { id: string; steps: { name: string; what: string }[] }[] };
    const step = (id: string, name: string) => projects.find((p) => p.id === id)!.steps.find((s) => s.name === name)!.what;
    expect(step("try", "Hidden tests")).toContain("is being built");
    expect(step("try", "Report")).toContain("comes once agents have been measured");
    expect(step("rbi", "Date search")).toContain("Next, the search will run in your browser");
    const { areas } = JSON.parse(readFileSync("content/skills.json", "utf8")) as { areas: { skills: { used?: Record<string, string> }[] }[] };
    const proofs = areas.flatMap((a) => a.skills.map((s) => s.used?.try ?? "")).join(" ");
    expect(proofs).toContain("7 are valid so far, 3 of them with weak tests");
    expect(proofs).not.toMatch(/measures|\bgrading\b|repeated runs|failure type/i); // no agent has been measured yet
  });
  it("count what they say they count", () => {
    expect(facts("aud")).toEqual([
      ["0", "of 27,159 sound graders wrongly called hackable"],
      ["44%", "of weak graders caught by a trick, 56% in a second set"],
      ["10", "tricks, all published before"],
    ]);
    expect(facts("sms")).toEqual([["8", "existing tools, beside a dozen lines of my own"], ["315", "invented messages, 220 of them payments"], ["4", "fields that all have to be right"]]);
    expect(text(page.querySelector("#p-sms .tx > p"))).toMatch(/63% of the payments fully right\. No person has checked the labels yet, so scores may still change\.$/);
    expect(facts("rbi")).toEqual([["266", "RBI documents collected"]]);
    expect(facts("lum")).toEqual([["23", "parts"], ["116", "chapters and workbooks"]]);
    expect(facts("fin")[0][1]).toBe("pull requests merged in this project");
    expect(facts("ans")).toEqual([["1,155", "real answers, graded by people"], ["4", "models tried, two of them tuned on those grades"], ["0", "shown to reach the goals"]]);
  });
});

it("every simulated scene and chart is labelled", () => {
  expect(text(page.querySelector("#hero"))).toContain("Simulated. Drag to turn.");
  expect(text(page.querySelector("#hero #runs"))).toBe("Scripted example. The tests really run.");
  const notes = [...page.querySelectorAll("#research .note")].map(text);
  expect(notes.filter((n) => /simulated/i.test(n))).toEqual([
    "Simulated tasks, from easy to very hard. Each dot is one task.",
    "Average of 20 simulated agents trained with and without hidden tests.",
  ]);
});

it("no fix is claimed as found, only as written and merged", () => {
  expect(text(page.querySelector("#open .top p"))).toMatch(/^\d+ fixes merged in \d+ projects\. I wrote each fix, and the maintainers merged it\.$/);
});

it("the public address is the only one anywhere in the output", () => {
  const { email } = JSON.parse(readFileSync("content/resume.json", "utf8")) as { email: string };
  const found = new Set(distFiles(/\.(html|js|css|json|xml|txt|svg|webmanifest)$/).flatMap((f) => readDist(f).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi) ?? []));
  expect([...found]).toEqual([email]);
});
