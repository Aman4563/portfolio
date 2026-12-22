// RBI rule finder: a time machine for rules. Statuses are worked out from the records on every move of the date,
// with the same order of rules as the project's inforce/graph/status.py.
import { RULES } from "./rbi-data.js";
const DAY = 864e5,
  num = (s) => Math.round(Date.parse(s + "T00:00:00Z") / DAY),
  iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const say = (s) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LO = num("2020-01-01"),
  HI = num("2026-12-01");

/* ---- status on a date ---- */
const SETS = { REPEALS: "repealed", WITHDRAWN_BY: "withdrawn", SUPERSEDES: "superseded", CONSOLIDATES: "superseded" },
  RANK = { repealed: 0, withdrawn: 1, superseded: 2 };
export const NAME = {
  in_force: "In force",
  not_yet_effective: "Not yet in force",
  repealed: "Repealed",
  withdrawn: "Withdrawn",
  superseded: "Replaced",
  unknown: "Unknown",
};
export function statusOn(r, on, drop) {
  if (on < r.start) return { status: "not_yet_effective", by: null, since: null };
  const E = r.edges.filter((e) => !drop?.has(e.id)),
    at = (e) => e.eff || e.seen;
  const past = E.filter((e) => at(e) <= on).sort(
    (a, b) => at(a).localeCompare(at(b)) || RANK[SETS[a.type]] - RANK[SETS[b.type]] || a.id.localeCompare(b.id),
  );
  if (past.length) return { status: SETS[past[0].type], by: past[0], since: at(past[0]), undated: !past[0].eff };
  const undated = E.find((e) => !e.eff && e.seen > on);
  if (undated) return { status: "unknown", by: undated, since: null, why: "Withdrawn, but RBI gives no date." };
  if (r.cited && !E.some((e) => e.deemed && on < e.deemed))
    return { status: "unknown", by: null, since: null, why: "Known only from a later rule that cites it." };
  return { status: "in_force", by: null, since: r.start };
}
export const pending = (r, on, drop) =>
  r.edges.filter((e) => !drop?.has(e.id) && e.eff && e.eff > on).sort((a, b) => a.eff.localeCompare(b.eff) || a.id.localeCompare(b.id));

/* ---- the quote check: a port of inforce/textnorm.py ---- */
const DROP = /[\u200b\u200c\u200d\u2060\ufeff\u180e\xad\u061c\u200e\u200f\u202a-\u202e\u2061-\u2064\u2066-\u2069]/g,
  WS = /[\t\n\v\f\r \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g;
export const normalize = (s) =>
  s
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u2035]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033\u2036]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(DROP, "")
    .replace(WS, " ")
    .replace(/ {2,}/g, " ")
    .replace(/^ | $/g, "");
const AN = /[\p{L}\p{N}]/u;
function found(q, h) {
  for (let i = h.indexOf(q); i >= 0; i = h.indexOf(q, i + 1)) {
    const j = i + q.length;
    if (!(i > 0 && AN.test(h[i - 1]) && AN.test(h[i])) && !(j < h.length && AN.test(h[j - 1]) && AN.test(h[j]))) return true;
  }
  return false;
}
export const isRow = (e) => e.type !== "WITHDRAWN_BY" && e.quote.includes(" | "),
  isList = (e) => e.src.startsWith("rbi:list:");
// What the visitor may edit: a list quote joins a heading and a row, so only the row is one piece of RBI's text.
export const words = (e) => (isList(e) ? e.quote.slice(e.quote.indexOf(" | ") + 3) : e.quote);
// The one quote that starts mid-sentence: RBI's paragraph opens "3. Accordingly,". The cut is marked, and the mark is not part of the check.
const cutAt = (e) => (e.src === "rbi:nt:13170" ? "… " : "");
export const shown = (e) => cutAt(e) + words(e);
const NOTICE = /\d[\d,]* circulars listed in the Annex\b.*?\bhereby repealed\./i;
function supports(e, q) {
  if (isRow(e)) {
    const key = normalize(e.quote.split(" | ")[1]);
    return q.includes(key) ? null : "Real words, but they leave out the number that names this rule.";
  }
  if (isList(e)) return q === normalize(words(e)) ? null : "Real words, but not the full title that names this rule.";
  if (e.type === "SUPERSEDES")
    return /\bsupersede\b/i.test(q) && q.includes("Monitoring of Frauds in NBFCs (Reserve Bank) Directions, 2016")
      ? null
      : "Real words, but they do not say this rule is replaced.";
  return NOTICE.test(q) ? null : "Real words, but not the sentence that withdraws the circulars.";
}
export function check(r, e, text) {
  const q = normalize(e && cutAt(e) ? text.replace(/^\s*…\s*/, "") : text);
  if (!q) return { ok: false, empty: true, msg: e ? "No quote, no claim." : "" };
  if (e) {
    const h = normalize(words(e));
    if (found(q, h)) {
      const m = supports(e, q);
      return m ? { ok: false, msg: m } : { ok: true, msg: "Matches word for word." };
    }
  }
  const other = RULES.flatMap((x) => x.edges).find((x) => found(q, normalize(words(x))));
  if (other && !r.edges.some((x) => x.id === other.id || x.quote === other.quote))
    return { ok: false, msg: "Real RBI words, but about other rules, not this one." };
  if (e) {
    const h = normalize(words(e)),
      w = q.split(" ");
    let k = 0;
    while (k < w.length && found(w.slice(0, k + 1).join(" "), h)) k++;
    const bad = (w[k] || "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    return { ok: false, bad, msg: k > 0 && bad ? `“${bad}” is not RBI’s word here.` : "RBI never wrote this here." };
  }
  return { ok: false, msg: "RBI never wrote this in any record here." };
}

/* ---- a plain word search over the same titles (BM25). It has no idea what day it is. ---- */
const tok = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) || []).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
export function search(q) {
  const D = RULES.map((r) => tok(r.title)),
    av = D.reduce((a, d) => a + d.length, 0) / D.length;
  return RULES.map((r, i) => ({
    r,
    s: tok(q).reduce((a, t) => {
      const n = D.filter((d) => d.includes(t)).length,
        f = D[i].filter((x) => x === t).length;
      return a + (Math.log(1 + (D.length - n + 0.5) / (n + 0.5)) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * D[i].length) / av));
    }, 0),
  })).sort((a, b) => b.s - a.s);
}

/* ---- dates on which anything changes ---- */
const EV = [...new Set(RULES.flatMap((r) => [r.start, ...r.edges.map((e) => e.eff)]).filter(Boolean))]
  .map(num)
  .filter((n) => n >= LO && n <= HI)
  .sort((a, b) => a - b);
const span = (r, drop) => {
  const c = [LO, ...EV.filter((n) => n > LO), HI],
    o = [];
  for (let i = 0; i < c.length - 1; i++) {
    const s = statusOn(r, iso(c[i]), drop).status,
      l = o.at(-1);
    if (l && l.s === s) l.b = c[i + 1];
    else o.push({ s, a: c[i], b: c[i + 1] });
  }
  return o.filter((x) => x.s === "in_force" || x.s === "unknown");
};
function event(on, rows, drop) {
  const n = EV.filter((x) => x <= on).at(-1);
  if (n == null) return "";
  const a = iso(n - 1),
    b = iso(n),
    c = {};
  for (const r of rows) {
    const p = statusOn(r, a, drop).status,
      q = statusOn(r, b, drop).status;
    if (p !== q) c[q] = (c[q] || 0) + 1;
  }
  const t = Object.entries(c)
    .filter(([k]) => k !== "unknown")
    .map(([k, v]) => `${v} ${k === "in_force" ? (v > 1 ? "begin" : "begins") : { superseded: "replaced" }[k] || k}`);
  return t.length ? `${say(b)}: ${t.join(", ")}.` : `${say(b)}: a rule is issued.`;
}

export { num, iso, say, esc, LO, HI, EV, span, event };
