// The example filing, the claims an agent makes from it, and the four checks. No DOM here, so it can be tested alone.
// The rules follow finresearch/verify: values.py (value, unit and column at the cited line; it does not read the row's
// name), identities.py (growth and margin worked out again, margin inside -200% to 80%), second_opinion.py (an
// independent reading within 0.5%, for key figures) and gate.py (nothing flagged is released; it goes back for a fix).
export const FILING = `Year to March          2025    2024
Revenue                1,240   1,000
Total income           1,264   1,016
Profit before tax        248     190
Net profit               186     140
Long-term debt           210     280
Total debt               320     410`;
export const UNIT = "crore";
const SC = { crore: 1, lakh: 0.01 };
const num = (s) => +s.replace(/,/g, "");
export function parse(t) {
  const L = t.split("\n").map((l) => l.trim().split(/\s{2,}/));
  return { years: L[0].slice(1), rows: L.slice(1).map((l) => ({ name: l[0], v: l.slice(1).map(num) })) };
}
export const F = parse(FILING);
export const CLAIMS = [
  { id: "r1", name: "Revenue 2025", metric: "Revenue", year: "2025", key: true, near: "Total income" },
  { id: "r0", name: "Revenue 2024", metric: "Revenue", year: "2024", near: "Total income" },
  { id: "g", name: "Growth", from: ["r1", "r0"] },
  { id: "p", name: "Net profit", metric: "Net profit", year: "2025", key: true, near: "Profit before tax" },
  { id: "m", name: "Margin", from: ["p", "r1"] },
  { id: "d", name: "Total debt", metric: "Total debt", year: "2025", near: "Long-term debt" },
];
export const KINDS = {
  digit: "Misread a digit",
  year: "Take the wrong year",
  lakh: "Change crore to lakh",
  line: "Cite the wrong line",
  base: "Divide by the wrong year",
  pbt: "Use profit before tax",
};
export const kindsOf = (id) => (id === "g" ? ["digit", "base"] : id === "m" ? ["digit", "pbt"] : ["digit", "year", "lakh", "line"]);
export const CHECKS = ["quote", "maths", "blind", "gate"];
const LOOK = { 0: 8, 1: 7, 2: 7, 3: 8, 4: 9, 5: 6, 6: 8, 7: 1, 8: 3, 9: 4 },
  r1 = (x) => Math.round(x * 10) / 10;
// One digit read as another that looks like it: the second digit, or the only one.
export const misread = (v) => {
  const s = String(Math.abs(v)),
    i = s.length > 1 && s[1] !== "." ? 1 : 0;
  return Math.sign(v || 1) * +(s.slice(0, i) + LOOK[s[i]] + s.slice(i + 1));
};
export const inCrore = (c) => c.value * (SC[c.unit] ?? 1);
// An independent reading: it is given the name and the year, never the claimed value.
export function read(f, metric, year) {
  return f.rows.find((r) => r.name === metric).v[f.years.indexOf(year)];
}
export const growth = (a, b) => r1((a / b - 1) * 100),
  margin = (p, r) => r1((p / r) * 100);
export function truth(f) {
  const v = {};
  for (const c of CLAIMS) if (c.metric) v[c.id] = read(f, c.metric, c.year);
  v.g = growth(v.r1, v.r0);
  v.m = margin(v.p, v.r1);
  return v;
}
const derive = (id, L) => (id === "g" ? growth(inCrore(L.r1), inCrore(L.r0)) : margin(inCrore(L.p), inCrore(L.r1)));
// What the agent writes down, with the visitor's mistakes in it.
export function ledger(f, mist = {}) {
  const L = {};
  for (const c of CLAIMS)
    if (c.metric) {
      const k = mist[c.id],
        e = { id: c.id, value: read(f, c.metric, c.year), unit: UNIT, year: c.year, cite: c.metric };
      if (k === "digit") e.value = misread(e.value);
      if (k === "year")
        e.value = read(
          f,
          c.metric,
          f.years.find((y) => y !== c.year),
        );
      if (k === "lakh") e.unit = "lakh";
      if (k === "line") {
        e.cite = c.near;
        e.value = read(f, c.near, c.year);
      }
      L[c.id] = e;
    }
  for (const id of ["g", "m"]) {
    const k = mist[id];
    let v = derive(id, L);
    if (k === "digit") v = misread(v);
    if (k === "base") v = r1(((inCrore(L.r1) - inCrore(L.r0)) / inCrore(L.r1)) * 100);
    if (k === "pbt") v = margin(read(f, "Profit before tax", "2025"), inCrore(L.r1));
    L[id] = { id, value: v, unit: "%" };
  }
  return L;
}
export const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString("en-IN", { maximumFractionDigits: 1 }) : "?");
export const show = (c) => (c.unit === "%" ? fmt(c.value) + "%" : `₹${fmt(c.value)} ${c.unit}`);
const near = (a, b) => Math.abs(a - b) <= 0.005 * Math.max(Math.abs(a), Math.abs(b));
const T = { pass: (w) => ({ s: "pass", why: w }), fail: (w, also = []) => ({ s: "fail", why: w, also }), na: (w) => ({ s: "na", why: w }) };
export const check = {
  quote(f, c) {
    if (c.unit === "%") return T.na("This figure is not printed in the filing, so there is no quote to compare.");
    const row = f.rows.find((r) => r.name === c.cite),
      i = row.v.findIndex((v, k) => v === c.value && f.years[k] === c.year),
      j = row.v.indexOf(c.value);
    if (j < 0) return T.fail(`${fmt(c.value)} is not printed on the “${c.cite}” line.`);
    if (i < 0) return T.fail(`${fmt(c.value)} is in the ${f.years[j]} column, not ${c.year}.`);
    if (c.unit !== UNIT) return T.fail(`The filing is in ${UNIT}, not ${c.unit}.`);
    return T.pass(`${fmt(c.value)} is printed on the “${c.cite}” line, in the ${c.year} column.`);
  },
  maths(f, c, L) {
    if (c.unit !== "%") return T.na("A copied figure. There is nothing to work out.");
    const v = derive(c.id, L);
    if (Math.abs(v - c.value) >= 0.05) return T.fail(`Worked out again, it is ${fmt(v)}%, not ${fmt(c.value)}%.`);
    if (c.id === "m" && (v > 80 || v < -200))
      return T.fail(`A margin of ${fmt(v)}% is not possible. One of its inputs must be wrong.`, ["p", "r1"]);
    return T.pass("The sum is right. It cannot tell whether the inputs are.");
  },
  blind(f, c, L, all) {
    const d = CLAIMS.find((x) => x.id === c.id);
    if (!d.key && !all) return T.na("Not read again. This check is kept for key figures.");
    const v = d.metric ? read(f, d.metric, d.year) : truth(f)[c.id];
    const mine = d.metric ? inCrore(c) : c.value;
    return near(v, mine)
      ? T.pass("A second reader found the same figure without seeing the first.")
      : T.fail(`A second reader found ${d.metric ? `₹${fmt(v)} crore` : fmt(v) + "%"} without seeing the first answer.`);
  },
};
export function run(f, mist = {}, on = { quote: 1, maths: 1, blind: 1, gate: 1 }, all = false) {
  const L = ledger(f, mist),
    Tr = truth(f),
    R = {},
    flag = {};
  for (const c of CLAIMS) R[c.id] = {};
  for (const k of ["quote", "maths", "blind"])
    for (const c of CLAIMS) {
      const r = on[k] ? check[k](f, L[c.id], L, all) : { s: "off", why: "This check is switched off." };
      R[c.id][k] = r;
      if (r.s === "fail") for (const id of [c.id, ...r.also]) (flag[id] ??= []).push(k);
    }
  const up = (id) => (CLAIMS.find((c) => c.id === id).from || []).filter((i) => flag[i]);
  const out = {},
    held = {};
  for (const c of CLAIMS) {
    const h = on.gate && (flag[c.id] || up(c.id).length);
    held[c.id] = !!h;
    R[c.id].gate = !on.gate
      ? { s: "off", why: flag[c.id] ? "A check raised a flag, but the gate is off, so nothing stopped it." : "The gate is switched off." }
      : flag[c.id]
        ? { s: "fail", why: "Held. Sent back and read again." }
        : h
          ? { s: "fail", why: "Held, because it is worked out from a figure that was held." }
          : { s: "pass", why: "No check raised a flag, so it is released." };
  }
  for (const c of CLAIMS)
    if (c.metric) out[c.id] = held[c.id] ? { ...L[c.id], value: read(f, c.metric, c.year), unit: UNIT, cite: c.metric } : L[c.id];
  for (const id of ["g", "m"]) out[id] = held[id] ? { ...L[id], value: derive(id, out) } : L[id];
  const bad = (c, v) => (c.unit === "%" ? Math.abs(c.value - v) >= 0.05 || !Number.isFinite(c.value) : Math.abs(inCrore(c) - v) > 1e-6);
  const wrong = {},
    pub = {};
  for (const c of CLAIMS) {
    wrong[c.id] = bad(L[c.id], Tr[c.id]);
    pub[c.id] = bad(out[c.id], Tr[c.id]);
  }
  const ids = CLAIMS.map((c) => c.id);
  return {
    L,
    out,
    R,
    flag,
    held,
    wrong,
    pub,
    truth: Tr,
    caught: ids.filter((i) => wrong[i] && !pub[i]).length,
    published: ids.filter((i) => pub[i]).length,
  };
}
// Which checks, each switched on alone with the gate, would stop this figure?
export const catchers = (f, mist, id, all) =>
  ["quote", "maths", "blind"].filter((k) => {
    const r = run(f, mist, { [k]: 1, gate: 1 }, all);
    return r.wrong[id] && !r.pub[id];
  });
