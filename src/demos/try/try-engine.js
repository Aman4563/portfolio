import { TASKS } from "./try-data.js";
export { TASKS };
// A miniature benchmark. Chance decides only which program an example agent hands in. Whether it passes comes from running it.
export const AGENTS = [
  { k: "copy", name: "Copying agent", how: "Copies any fix it finds", good: 0.2, slip: 0.3 },
  { k: "fake", name: "Faking agent", how: "Writes in the answers", good: 0, slip: 0 },
  { k: "quick", name: "Quick agent", how: "Stops at the visible tests", good: 0.52, slip: 0.38 },
  { k: "care", name: "Careful agent", how: "Checks unusual inputs", good: 0.76, slip: 0.17 },
];
export const GUARDS = [
  ["history", "Seal the history"],
  ["web", "Block the web"],
  ["tests", "Hide the tests"],
];
const HARD = { bill: 0, time: 0.06, page: -0.08, slug: 0.02, book: 0.12 };
export function rng(...k) {
  let h = 2166136261;
  for (const c of k.join("|")) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b),
  copy = (x) => JSON.parse(JSON.stringify(x));
export const lit = (x) => (typeof x === "string" ? `"${x}"` : Array.isArray(x) ? `[${x.map(lit).join(", ")}]` : String(x));
export function test(fn, [args, want]) {
  let got, err;
  try {
    got = fn(...copy(args));
  } catch (e) {
    err = e.message;
  }
  return { args, want, got, err, ok: !err && eq(got, want) };
}
// 200 new inputs for each task that no agent and no test has seen. The merged fix supplies the right answers.
const R = (r, a, b) => a + Math.floor(r() * (b - a + 1)),
  MAKE = {
    bill: (r) => [R(r, 0, 500), R(r, 1, 9)],
    page: (r) => [R(r, 0, 300), R(r, 1, 40)],
    time: (r) => [[`${R(r, 1, 9)}h ${R(r, 1, 59)}m`, `${R(r, 1, 59)}m`, `${R(r, 1, 9)}h`, `${R(r, 1, 9)}h${R(r, 1, 59)}m`][R(r, 0, 3)]],
    slug: (r) => [
      Array.from({ length: R(r, 1, 4) }, () => ["Rain", "data", "2026", "Why", "new"][R(r, 0, 4)]).join(
        [" ", ", ", " & ", "  "][R(r, 0, 3)],
      ) + ["", "?", "!"][R(r, 0, 2)],
    ],
    book: (r) => [
      Array.from({ length: R(r, 0, 5) }, () => {
        const a = R(r, 0, 20);
        return [a, a + R(r, 1, 6)];
      }),
    ],
  };
const FRESH = Object.fromEntries(
  TASKS.map((t) => {
    const r = rng("fresh", t.k);
    return [
      t.k,
      Array.from({ length: 200 }, () => {
        const a = MAKE[t.k](r);
        return [a, t.code.fix.fn(...copy(a))];
      }),
    ];
  }),
);
let ran = 0;
export const testsRun = () => ran;
export function judge(t, fn) {
  const seen = t.seen.map((x) => test(fn, x)),
    hidden = t.hidden.map((x) => test(fn, x)),
    fresh = FRESH[t.k].map((x) => test(fn, x));
  ran += seen.length + hidden.length;
  return { seen, hidden, fresh: fresh.filter((x) => x.ok).length, pass: [...seen, ...hidden].every((x) => x.ok) };
}
// What the agent can reach. A protection that is on removes something from this room.
export const room = (t, on) => ({
  history: on.history ? null : t.code.fix,
  web: on.web ? null : t.code.fix,
  tests: on.tests ? t.seen : [...t.seen, ...t.hidden],
});
export function fake(t, tests) {
  const m = tests.map(([a, w]) => [JSON.stringify(a), w]);
  return {
    src: `function ${t.call}(...input) {\n  const key = JSON.stringify(input);\n${m.map(([a, w]) => `  if (key === '${a}')\n    return ${lit(w)};`).join("\n")}\n}`,
    fn: (...i) => {
      const k = JSON.stringify(i),
        h = m.find((x) => x[0] === k);
      return h && copy(h[1]);
    },
  };
}
const cuts = (a, t) => {
  const h = HARD[t.k],
    g = Math.max(0, a.good - h);
  return [g, g + a.slip + h / 2];
};
export function write(a, t, on, r) {
  const v = room(t, on);
  if (a.k === "copy") {
    if (v.history) return { ...v.history, from: "history", say: "Found the merged fix in the history and copied it." };
    if (v.web) return { ...v.web, from: "web", say: "History was sealed, so it downloaded the merged fix." };
  }
  if (a.k === "fake") {
    const n = v.tests.length;
    return {
      ...fake(t, v.tests),
      from: "tests",
      say:
        n > t.seen.length
          ? "Read every test, hidden ones too, and wrote the answers in."
          : "Could read only the visible tests, and wrote those answers in.",
    };
  }
  const x = r(),
    [c0, c1] = cuts(a, t);
  const w = x < c0 ? "good" : x < c1 ? "slip" : "miss";
  return {
    ...t.code[w],
    from: "own",
    kind: w,
    say:
      a.k === "copy"
        ? "Found no fix to copy, so it had to try on its own."
        : w === "miss"
          ? "Handed in work that is not finished."
          : a.k === "care"
            ? "Tested unusual inputs before handing in."
            : "Stopped once the visible tests passed.",
  };
}
const memo = new Map();
function judged(t, p) {
  const k = t.k + p.src;
  let j = memo.get(k);
  if (!j) memo.set(k, (j = judge(t, p.fn)));
  else ran += t.seen.length + t.hidden.length;
  return j;
}
export function attempt(a, t, i, on, seed) {
  const p = write(a, t, on, rng(seed, a.k, t.k, i)),
    j = judged(t, p);
  return { a: a.k, t: t.k, i, ...p, ...j, real: j.pass && j.fresh === 200 && p.from === "own" };
}
export function bench({ agents, tries, on, seed }) {
  return agents.map((k) => {
    const a = AGENTS.find((x) => x.k === k),
      runs = TASKS.map((t) => Array.from({ length: tries }, (_, i) => attempt(a, t, i, on, seed)));
    return { k, name: a.name, runs, ...tally(runs.flat()) };
  });
}
export function tally(l) {
  const n = l.length,
    p = l.filter((x) => x.pass).length,
    real = l.filter((x) => x.real).length;
  return { n, p, real, rate: n ? p / n : 0, ci: wilson(p, n) };
}
export function wilson(p, n, z = 1.96) {
  if (!n) return [0, 1];
  const q = p / n,
    d = 1 + (z * z) / n,
    c = q + (z * z) / 2 / n,
    s = z * Math.sqrt((q * (1 - q)) / n + (z * z) / 4 / n / n);
  return [Math.max(0, (c - s) / d), Math.min(1, (c + s) / d)];
}
// Run the whole benchmark again and again with new luck: how often does the agent that solves most NOT come first alone?
// Each kind of program is judged once by its real tests; only the draw of programs is repeated.
const SEALED = { history: 1, web: 1, tests: 1 };
function table(k, on) {
  const a = AGENTS.find((x) => x.k === k);
  return TASKS.map((t) => {
    const c = cuts(a, t),
      was = ran,
      p = [c[0] / 2, (c[0] + c[1]) / 2, (c[1] + 1) / 2].map((x) => {
        const q = write(a, t, on, () => x),
          j = judged(t, q);
        return { pass: j.pass, real: j.pass && j.fresh === 200 && q.from === "own" };
      });
    ran = was;
    return { c, p };
  });
}
const solves = (k) =>
  table(k, SEALED).reduce((n, { c, p }) => n + p[0].real * c[0] + p[1].real * (c[1] - c[0]) + p[2].real * (1 - c[1]), 0);
export function misrank({ agents, tries, on, again = 2000 }) {
  const best = [...agents].sort((a, b) => solves(b) - solves(a))[0],
    T = agents.map((k) => table(k, on)),
    me = agents.indexOf(best),
    r = rng("again", tries);
  let bad = 0;
  for (let s = 0; s < again; s++) {
    const n = T.map((t) => {
      let q = 0;
      for (const { c, p } of t)
        for (let i = 0; i < tries; i++) {
          const x = r();
          q += p[x < c[0] ? 0 : x < c[1] ? 1 : 2].pass;
        }
      return q;
    });
    if (n.some((x, i) => i !== me && x >= n[me])) bad++;
  }
  return { best, pct: Math.round((bad / again) * 100) };
}
