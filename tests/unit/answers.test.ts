// The answer-marking study: every figure on its card is held to the tables its repository publishes, and the answers and
// marks shown are checked by working the published agreement out again from them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GOAL, MEAN, MODELS, SETS, TEST } from "../../src/demos/ans/ans-data.js";
import { arrange, pairs, places } from "../../src/demos/ans/ans-engine.js";

type Answer = { id: string; grade: number; words: number; mark: number; text: string; found: [number, number, number][] };
type Question = { name: string; all: [number, number, number][]; words: number; model: number };
const sets = SETS as unknown as { of: number; ask: string; points: string[]; answers: Answer[] }[];
const test = TEST as unknown as Question[];

/** Spearman's rank correlation, with tied values sharing a rank: the study's measure of agreement. */
function spearman(a: number[], b: number[]) {
  const [x, y]: number[][] = [places(a), places(b)];
  const mean = (v: number[]) => v.reduce((s, n) => s + n, 0) / v.length;
  const [mx, my] = [mean(x), mean(y)];
  const sum = (f: (i: number) => number) => x.reduce((s, _, i) => s + f(i), 0);
  return sum((i) => (x[i] - mx) * (y[i] - my)) / Math.sqrt(sum((i) => (x[i] - mx) ** 2) * sum((i) => (y[i] - my) ** 2));
}

describe("the whole test", () => {
  // eval/results/run-51662440922.txt, part 4: by question, for word count and for the tuned model.
  const PUBLISHED = {
    words: [0.21742, 0.397355, 0.27121, 0.386719, 0.448484, 0.378674, 0.62249, 0.353307, 0.355259, 0.178133],
    model: [0.673285, 0.470098, 0.352312, 0.410402, 0.283315, 0.553946, 0.475372, 0.577265, 0.553425, 0.114452],
  };
  it("shows the published agreement for each question, and its stripes give the same figure", () => {
    expect(test.map((q) => q.words)).toEqual(PUBLISHED.words);
    expect(test.map((q) => q.model)).toEqual(PUBLISHED.model);
    test.forEach((q) => {
      const grade = q.all.map((a) => a[0]);
      expect(spearman(q.all.map((a) => a[1]), grade), `${q.name}, words`).toBeCloseTo(q.words, 5);
      expect(spearman(q.all.map((a) => a[2]), grade), `${q.name}, model`).toBeCloseTo(q.model, 5);
    });
  });
  it("averages them as the study does, with the two TCP questions as one", () => {
    const mean = (v: number[]) => (v.reduce((s, n) => s + n, 0) - v[2] - v[3] + (v[2] + v[3]) / 2) / 9;
    expect(test.filter((q) => /TCP/.test(q.name)).map((q) => test.indexOf(q))).toEqual([2, 3]);
    expect(MEAN.words).toBe(0.364);
    expect(MEAN.model).toBe(0.454);
    expect(mean(PUBLISHED.words)).toBeCloseTo(MEAN.words, 3);
    expect(mean(PUBLISHED.model)).toBeCloseTo(MEAN.model, 3);
  });
  it("holds 949 answers, and the model comes closer than word count on seven questions of ten", () => {
    expect(test.reduce((s, q) => s + q.all.length, 0)).toBe(949);
    expect(test.filter((q) => q.model > q.words)).toHaveLength(7);
  });
  it("puts the four models where the study does, each short of the goal", () => {
    expect(GOAL).toBe(0.1);
    expect(MODELS.map((m: any) => [m.name, m.lead, m.low, m.high])).toEqual([
      ["nli-xsmall", 0.049, -0.104, 0.208],
      ["nli-small", -0.024, -0.16, 0.112],
      ["nli-xsmall-tuned", 0.089, -0.054, 0.233],
      ["nli-small-tuned", 0.017, -0.119, 0.153],
    ]);
    for (const m of MODELS as any[]) expect(m.lead < GOAL && m.low < 0, m.name).toBe(true);
  });
});

describe("the answers to put in order", () => {
  it("are one for each grade, so that people's order has no ties, and never stand in that order at the start", () => {
    expect(sets.map((s) => s.answers.length)).toEqual([4, 5, 4]);
    const read = sets.map((x) => x.answers.reduce((n, a) => n + a.words, 0));
    expect(read).toEqual([...read].sort((a, b) => a - b));
    for (const s of sets) {
      const grades = s.answers.map((a) => a.grade);
      expect(new Set(grades).size, s.ask).toBe(grades.length);
      expect([Math.min(...grades), Math.max(...grades)], s.ask).toEqual([0, 1]);
      expect(grades, s.ask).not.toEqual([...grades].sort((a, b) => b - a));
    }
  });
  it("are answers of the whole test, with the same grade, words and mark", () => {
    const at = ["Dual buses", "Frame bursting", "Clock encoding"].map((n) => test.find((q) => q.name === n)!);
    sets.forEach((s, i) => {
      expect(s.of).toBe(at[i].all.length);
      for (const a of s.answers) expect(at[i].all, a.id).toContainEqual([a.grade, a.words, a.mark]);
    });
  });
  it("point to real passages, and only for points that exist", () => {
    for (const s of sets)
      for (const a of s.answers)
        for (const [point, from, to] of a.found) {
          expect(s.points[point], a.id).toBeTruthy();
          expect(from >= 0 && to > from && to <= a.text.length, a.id).toBe(true);
          expect(a.text.slice(from, to)).toBe(a.text.slice(from, to).trim());
        }
  });
  it("carry no name or address", () => {
    for (const a of sets.flatMap((s) => s.answers)) expect(a.text).not.toMatch(/@|https?:|matric|student id/i);
  });
});

describe("the orders", () => {
  it("give the highest value place 1, and equal values the place between them", () => {
    expect(places([60, 53, 50, 11])).toEqual([1, 2, 3, 4]);
    expect(places([1, 0.6, 1, 0])).toEqual([1.5, 3, 1.5, 4]);
    expect(places([5, 5, 5])).toEqual([2, 2, 2]);
  });
  it("count the pairs a visitor puts the same way round as people", () => {
    const grades = [1, 0.6, 0.5, 0];
    expect(pairs([0, 1, 2, 3], grades)).toEqual([6, 6]);
    expect(pairs([3, 2, 1, 0], grades)).toEqual([0, 6]);
    expect(pairs([1, 0, 2, 3], grades)).toEqual([5, 6]);
  });
  it("arrange every stripe once, highest on the left, and leave equal ones as they came", () => {
    for (const q of test)
      for (const by of [0, 1, 2]) {
        const order = arrange(q.all, by);
        expect([...order].sort((a: number, b: number) => a - b)).toEqual(q.all.map((_, i) => i));
        for (let i = 1; i < order.length; i++) {
          const [a, b] = [q.all[order[i - 1]][by], q.all[order[i]][by]];
          expect(a > b || (a === b && order[i - 1] < order[i])).toBe(true);
        }
      }
  });
});

describe("the card", () => {
  const card = JSON.parse(readFileSync("content/projects.json", "utf8")).projects.find((p: any) => p.id === "ans");
  const all = JSON.stringify(card);
  it("says what came out, and does not call a coach finished that was never built", () => {
    expect(card.status).toBe("Finished");
    expect(card.title).not.toMatch(/coach|nli-/i);
    expect(card.text).toMatch(/none of four models was shown to reach them/i);
    expect(card.text).toMatch(/not built/i);
    expect(card.links).toEqual([{ text: "View on GitHub", url: "https://github.com/Aman4563/said-and-heard" }]);
  });
  it("uses only figures its repository gives", () => {
    expect(card.facts.map((f: any) => f.value)).toEqual(["1,155", "4", "0"]);
    // README and docs/results.md, docs/questions.md and docs/method.md of said-and-heard
    const known = "1,155 12 10 0.10 95% 80% 0.089 0.08 4 18 10,000".split(" ");
    const text = [card.text, ...card.steps.flatMap((s: any) => [s.line, s.what, s.why, s.price]), ...card.faults.flatMap((f: any) => [f.start, f.end])].join(" ");
    for (const n of text.match(/\d[\d,.]*\d%?|\d%?/g) ?? []) expect(known, n).toContain(n);
  });
  it("claims nothing beyond the study", () => {
    expect(all).not.toMatch(/\b(first|best|guaranteed|proves?|state of the art)\b/i);
  });
});
