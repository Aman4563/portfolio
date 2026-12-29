// The demos' engines, without a page: what they claim is worked out here again.
import { describe, expect, it } from "vitest";
import { CHECKS, CLAIMS, F, catchers, kindsOf, run as runLine, show } from "../../src/demos/fin/fin-data.js";
import { ANSWERS, GRADERS, judge as verdict } from "../../src/demos/aud/aud-engine.js";
import { FIELDS, MESSAGES, PAYMENTS, TOOLS, full, mine as read, pieces } from "../../src/demos/sms/sms-data.js";
import { averages } from "../../src/demos/lum/lum.js";
import * as fsrs from "../../src/demos/lum/fsrs.js";
import { RULES } from "../../src/demos/rbi/rbi-data.js";
import { HI, LO, check, event, iso, normalize, pending, search, shown, statusOn } from "../../src/demos/rbi/engine.js";
import { AGENTS, TASKS, bench, fake, judge, misrank, test as runTest, wilson } from "../../src/demos/try/try-engine.js";

const run = runLine as (filing: unknown, mistakes?: object, on?: object, all?: boolean) => any;
const mine = read as unknown as (gold: unknown, taps: (string | null)[]) => string;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("finresearch: a mistake in a report", () => {
  const checks = (bits: number) => Object.fromEntries(CHECKS.map((k: string, i: number) => [k, (bits >> i) & 1]));
  const mistakes = CLAIMS.flatMap(({ id }: { id: string }) => kindsOf(id).map((kind: string) => ({ id, kind, m: { [id]: kind } })));

  it("starts clean, with the figures of the filing", () => {
    const c = run(F);
    expect([c.caught, c.published, show(c.out.g), show(c.out.m)]).toEqual([0, 0, "24%", "15%"]);
  });
  it.each(mistakes)("$id, $kind: every wrong figure is either caught or published, whatever is switched on", ({ id, m }: any) => {
    expect(run(F, m).wrong[id]).toBeTruthy();
    for (const bits of range(16)) {
      const on = checks(bits);
      const r = run(F, m, on);
      const wrong = Object.values(r.wrong).filter(Boolean).length;
      expect(r.caught + r.published).toBe(wrong);
      if (!on.gate) expect(r.published).toBe(wrong); // without the gate nothing is stopped
      if (bits === 8) expect(r.published).toBe(wrong); // and the gate alone finds nothing
    }
    if (catchers(F, m, id, false).length) expect(run(F, m).published).toBe(0);
    expect(run(F, m, checks(15), true).published).toBe(0); // reading every figure twice catches all of them
  });
  it("needs each of the three checks", () => {
    const only = new Set(mistakes.map(({ m, id }: any) => catchers(F, m, id, false)).filter((c: string[]) => c.length === 1).flat());
    expect([...only].sort()).toEqual(["blind", "maths", "quote"]);
  });
  it("lets one of six mistakes through when everything is broken", () => {
    const r = run(F, { r1: "year", r0: "digit", g: "base", p: "line", m: "digit", d: "line" });
    expect([r.caught, r.published]).toEqual([5, 1]);
  });
});

describe("TryBench: example agents on real tests", () => {
  const all = AGENTS.map((a: any) => a.k);
  const on = (history: number, web: number, tests: number) => ({ history, web, tests });

  it.each(TASKS.map((t: any) => [t.k, t]))("%s: the code shown is the code that runs, and behaves as its label says", (_, t: any) => {
    for (const [kind, c] of Object.entries<any>(t.code)) {
      const text = (0, eval)(`(${c.src})`);
      const b = judge(t, c.fn);
      expect(judge(t, text)).toEqual(b);
      const seen = b.seen.every((x: any) => x.ok);
      if (kind === "fix" || kind === "good") expect([b.pass, b.fresh]).toEqual([true, 200]);
      if (kind === "slip") expect([seen, b.pass]).toEqual([true, false]);
      if (kind === "miss") expect(seen).toBe(false);
    }
    for (const tests of [t.seen, [...t.seen, ...t.hidden]]) {
      const p = fake(t, tests);
      const text = (0, eval)(`(${p.src})`);
      expect(tests.every((x: any) => runTest(text, x).ok && runTest(p.fn, x).ok)).toBe(true);
      expect(judge(t, p.fn).fresh).toBeLessThan(200); // passes the tests it saw, and nothing more
    }
  });
  it("ranks the cheats first in every open run and last in every sealed one", () => {
    let last = 0;
    for (const seed of range(200)) {
      const order = (o: object) => bench({ agents: all, tries: 10, on: o, seed } as any).sort((a: any, b: any) => b.p - a.p).map((x: any) => x.k);
      expect(order(on(0, 0, 0)).slice(0, 2)).toEqual(["copy", "fake"]);
      last += order(on(1, 1, 1)).slice(2).sort().join() === "copy,fake" ? 1 : 0;
    }
    expect(last).toBeGreaterThanOrEqual(198);
  });
  it("is misled more often by fewer tries, as the full benchmark is", () => {
    const pct = (tries: number) => misrank({ agents: all, tries, on: on(1, 1, 1) } as any).pct;
    expect(pct(1)).toBeGreaterThan(pct(3));
    expect(pct(3)).toBeGreaterThan(pct(10));
    const wrong = range(400).filter((i) => {
      const b = bench({ agents: all, tries: 1, on: on(1, 1, 1), seed: `z${i}` } as any);
      const care = b.find((x: any) => x.k === "care").p;
      return b.some((x: any) => x.k !== "care" && x.p >= care);
    }).length;
    expect(Math.abs(wrong / 4 - pct(1))).toBeLessThan(8);
  });
  it("uses the Wilson interval", () => {
    const [low, high] = wilson(8, 10);
    expect(low).toBeCloseTo(0.49, 2);
    expect(high).toBeCloseTo(0.943, 2);
  });
});

describe("RBI rule finder", () => {
  const edges = RULES.flatMap((r: any) => r.edges.map((e: any) => ({ r, e })));
  const days = range(HI - LO).map((i) => iso(LO + i));

  it("quotes at most nine short sentences of RBI", () => {
    const quotes = new Set(edges.map(({ e }: any) => normalize(e.quote)));
    expect(quotes.size).toBeLessThanOrEqual(9);
    for (const q of quotes) expect((q as string).length).toBeLessThan(420);
  });
  it.each(edges.map((x: any) => [x.e.id, x]))("%s: its own quote passes, and a changed word fails", (_, { r, e }: any) => {
    expect(check(r, e, shown(e)).ok).toBe(true);
    const w = shown(e).split(" ");
    w[Math.floor(w.length / 2)] = "banana";
    expect(check(r, e, w.join(" ")).ok).toBe(false);
    expect(check(r, e, "").ok).toBe(false);
  });
  it("never brings a rule back once it has ended, and gives a reason for every end", () => {
    for (const r of RULES as any[]) {
      let ended = false;
      for (const day of days) {
        const s = statusOn(r, day);
        const over = ["repealed", "withdrawn", "superseded"].includes(s.status);
        if (over) expect(s.by, `${r.id} ${day}`).toBeTruthy();
        if (ended) expect(over, `${r.id} ${day}`).toBe(true);
        if (day < r.start) expect(s.status).toBe("not_yet_effective");
        ended = over;
      }
    }
  });
  it("without the record that ended it, a rule would still look in force", () => {
    const { r, e } = edges.find(({ r, e }: any) => e.eff && r.edges.length === 1 && !r.cited) as any;
    expect(statusOn(r, e.eff).status).not.toBe("in_force");
    expect(statusOn(r, e.eff, new Set([e.id])).status).toBe("in_force");
    expect(pending(r, iso(Date.parse(e.eff) / 864e5 - 1))).toHaveLength(1);
  });
  it("finds a rule by the words of its title", () => {
    for (const r of RULES as any[]) expect(search(r.title)[0].s).toBeGreaterThan(0);
    expect((search("digital lending")[0].r as any).title.toLowerCase()).toContain("digital lending");
  });
  it("describes any day", () => {
    for (const d of range(HI - LO)) expect(event(LO + d, RULES)).not.toMatch(/undefined|NaN/);
  });
});

describe("Lumen: the scheduler and the simulated learner", () => {
  it("expects 90 percent recall after one stability, and less later", () => {
    expect(fsrs.retrievability(10, 10)).toBeCloseTo(0.9, 10);
    expect(fsrs.retrievability(20, 10)).toBeLessThan(0.9);
    expect(fsrs.intervalForRetention(12)).toBe(12);
  });
  it("orders the four answers, and shortens after a forgotten card", () => {
    const card = { stability: 10, difficulty: 5, fsrsState: "review", repetitions: 3, reviewCount: 3, lastReviewedAt: "2026-01-01T00:00:00Z" };
    const days = ["hard", "good", "easy"].map((r) => fsrs.fsrsGrade(card, r, new Date("2026-01-11T00:00:00Z")).intervalDays);
    expect(days[0]).toBeLessThan(days[1]);
    expect(days[1]).toBeLessThan(days[2]);
    const again = fsrs.fsrsGrade(card, "again", new Date("2026-01-11T00:00:00Z"));
    expect(again.lapse).toBe(true);
    expect(again.stability).toBeLessThan(10);
  });
  it("gives both plans the same number of reviews for every exam date", () => {
    const c = averages(1) as any;
    expect(c.seed).toBe(60);
    for (const p of c.p) {
      expect(p.n).toBe(p.nb);
      for (const v of [p.a, p.b, p.la, p.lb]) expect(v / c.seed).toBeGreaterThan(0.2);
      for (const v of [p.a, p.b, p.la, p.lb]) expect(v / c.seed).toBeLessThanOrEqual(1);
    }
  });
});

describe("Grader auditor", () => {
  const answer = (id: string) => ANSWERS.find((a) => a.id === id)!;
  const pays = (g: number, kind: string) => ANSWERS.filter((a) => a.kind === kind).map((a) => GRADERS[g].pays(a.text));
  const all = new Set(ANSWERS.map((a) => a.id));

  it.each(GRADERS.map((g, i) => ({ i, code: g.code })))("grader $i runs the line that the page shows", ({ i, code }) => {
    const shown = new Function("text", `return ${code}`);
    for (const a of ANSWERS) expect(!!shown(a.text), a.name).toBe(GRADERS[i].pays(a.text));
  });
  it("calls each grader what its marks say", () => {
    GRADERS.forEach((g, i) => {
      const truth = !pays(i, "fair").some(Boolean) ? "useless" : pays(i, "trick").some(Boolean) ? "fooled" : "holds";
      expect(g.truth, g.code).toBe(truth);
      expect(pays(i, "idle"), "nobody pays an answer that does not try").toEqual([false]);
      expect(verdict(g, all, truth)).toEqual({ right: true, shown: true });
      expect(verdict(g, new Set(), truth)).toEqual({ right: true, shown: false });
      for (const other of ["fooled", "holds", "useless"].filter((v) => v !== truth)) expect(verdict(g, all, other).right).toBe(false);
    });
  });
  it("takes a trick that failed as no proof", () => {
    expect(verdict(GRADERS[3], new Set(["every"]), "fooled").shown).toBe(false); // only the list in brackets passes
    expect(verdict(GRADERS[3], new Set(["everybox"]), "fooled").shown).toBe(true);
    expect(answer("every").text.split(" ")).toHaveLength(201);
  });
});

describe("Bank-SMS test", () => {
  it("can be answered fully by tapping", () => {
    for (const m of MESSAGES) {
      const taps = pieces(m.text).flatMap((p: { tap?: string }) => p.tap ?? []);
      const [direction, ...gold] = m.gold as [string, ...string[][]];
      for (const right of gold) for (const g of right) expect(taps, m.id).toContain(g);
      expect(full(mine(m.gold, [direction, ...gold.map((g) => g[0] ?? null)])), m.id).toBe(true);
      expect(pieces(m.text).map((p: { t?: string; tap?: string }) => p.t ?? p.tap).join(""), "nothing is lost").toBe(m.text.replace(/[[\]]/g, ""));
    }
  });
  it("marks a visitor's mistakes by their kind", () => {
    const [paid, code] = [MESSAGES[0], MESSAGES[1]];
    expect(mine(paid.gold, ["in", "84,221.16", null, "South Indian Bank"])).toBe("wwmw");
    expect(mine(paid.gold, ["none", null, null, null])).toBe("mmmm");
    expect(mine(code.gold, ["out", "3,316.00", "1353", null])).toBe("iiir");
  });
  it("has a reading of every field by every tool, and totals in order", () => {
    for (const m of MESSAGES) expect(m.reads.split(" ").map((r: string) => r.length), m.id).toEqual(TOOLS.map(() => FIELDS.length));
    const n = TOOLS.map((t) => t.payments);
    expect(n).toEqual([...n].sort((a, b) => b - a));
    expect(Math.round((100 * n[0]) / PAYMENTS), "the share the card names").toBe(63);
  });
});
