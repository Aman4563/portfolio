// The question engine. Plain code, no AI model: it reads the question, picks a calculation, and works it out from the file.
// Nothing here touches the page. Text from files is only ever compared or copied, never turned into a pattern or HTML.
import { Num, chars } from "./cha-server.js";

const set = (s) => new Set(s.split(" ")),
  own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
// An answer is a list of pieces: strings, and { b: 'bold value' }.
const say = (s, ...v) =>
  s.reduce((o, t, i) => {
    if (t) o.push(t);
    if (i < v.length) {
      const x = v[i];
      Array.isArray(x) ? o.push(...x) : typeof x === "object" && x ? o.push(x) : o.push({ b: String(x) });
    }
    return o;
  }, []);
const plain = (s) => ({ p: String(s) }),
  cut = (s, n = 60) => {
    s = String(s).replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  };
export const textOf = (a) => a.map((x) => (typeof x === "string" ? x : (x.b ?? x.p ?? ""))).join("");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1),
  join = (a, w = "and") => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + ` ${w} ` + a.at(-1));

const words = (s) =>
  String(s)
    .slice(0, 400)
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .match(/[\p{L}\p{N}]+(?:[.,]\p{N}+)*%?(?:'[a-z]+)?/gu) || [];
const ODD = {
  paid: "pay",
  bought: "buy",
  sent: "send",
  left: "leave",
  began: "start",
  begin: "start",
  begins: "start",
  sold: "sell",
  people: "person",
  children: "child",
  held: "hold",
  met: "meet",
  came: "come",
  gave: "give",
  took: "take",
  chose: "choose",
  built: "build",
  made: "make",
  children_: "child",
};
export function stem(w) {
  w = w.replace(/'.*$/, "");
  if (own(ODD, w)) w = ODD[w];
  if (w.length < 4 || /\d/.test(w)) return w;
  if (w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (/(ches|shes|sses|xes)$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  for (const e of ["ing", "ed", "er"])
    if (w.endsWith(e) && w.length - e.length > 3) {
      w = w.slice(0, -e.length);
      if (/([^lsz])\1$/.test(w)) w = w.slice(0, -1);
      break;
    }
  return w.length > 4 && w.endsWith("e") ? w.slice(0, -1) : w;
}
const near = (a, b) => {
  // same word with a small typing slip
  const n = a.length,
    m = b.length,
    k = Math.min(n, m) >= 8 ? 2 : 1;
  if (Math.min(n, m) < 5 || Math.abs(n - m) > k || n > 40) return false;
  let p2 = [],
    p = Array.from({ length: m + 1 }, (_, i) => i);
  for (let i = 1; i <= n; i++) {
    const c = [i];
    for (let j = 1; j <= m; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
    }
    p2 = p;
    p = c;
  }
  return p[m] <= k;
};

/* ---------- tables ---------- */
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthAt = (s) => {
  const w = s.trim().toLowerCase().replace(/\.$/, "");
  return w.length < 3
    ? -1
    : MON.findIndex((m) => {
        const l = m.toLowerCase();
        return l === w || l.slice(0, 3) === w || (w === "sept" && l[0] === "s");
      });
};
export function toNum(s) {
  if (s instanceof Num) return Number.isFinite(s.v) ? s.v : null;
  let t = String(s ?? "").trim();
  if (!t || t.length > 32) return null;
  let neg = false;
  if (t[0] === "(" && t.endsWith(")")) {
    neg = true;
    t = t.slice(1, -1);
  }
  t = t
    .replace(/^(rs\.?|inr|usd|eur|gbp)\s*/i, "")
    .replace(/[₹$€£\s]/g, "")
    .replace(/%$/, "");
  if (t.includes(",")) {
    if (/^[-+]?\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
    else if (/^[-+]?\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
    else return null;
  }
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d{1,3})?$/i.test(t) ? (neg ? -1 : 1) * +t : null;
}
const RATE = set(
    "rate rating score price percent percentage avg average mean temperature temp age margin ratio discount height weight speed",
  ),
  NAMEY = set("name title label product item branch city station country person employee customer student team category region");
const MONEY = ["revenue", "sale", "amount", "total", "income", "profit", "price", "cost", "spend", "value"];
const dateOf = (s, dmy) => {
  let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[T ].*)?$/.exec(s.trim());
  if (m) return [+m[1], +m[2] - 1, +(m[3] || 1)];
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s.trim());
  return m && dmy != null ? (dmy ? [+m[3], m[2] - 1, +m[1]] : [+m[3], m[1] - 1, +m[2]]) : null;
};

export function makeTable(name, head, body, noun) {
  const seen = new Set(),
    cols = [];
  let virtual = [];
  head.slice(0, 60).forEach((h, i) => {
    let n =
      String(h ?? "")
        .replace(/^\uFEFF/, "")
        .trim() || `column ${i + 1}`;
    if (seen.has(n)) n += ` ${i + 1}`;
    seen.add(n);
    const raw = body.map((r) => r[i] ?? ""),
      val = raw.map((x) => (x instanceof Num ? x.t : String(x)).trim()),
      full = val.filter((x) => x && !/^(n\/?a|null|none|nil|nan|-+|\?)$/i.test(x)),
      w = words(n.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.-]/g, " ")),
      c = { name: n, show: w.join(" ") || n, stems: w.map(stem), val, i };
    const num = raw.map(toNum),
      ok = num.filter((x) => x !== null).length,
      uniq = new Set(full);
    const idy = w.some((x) => ["id", "code", "zip", "pin", "phone", "mobile", "sku", "postcode"].includes(x)),
      yr =
        ok &&
        num.every((x) => x === null || (Number.isInteger(x) && x >= 1900 && x <= 2100)) &&
        (w.includes("year") || w.includes("opened") || w.includes("founded"));
    const slash = full.map((x) => /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}$/.exec(x)).filter(Boolean),
      dmy = slash.some((m) => +m[1] > 12) ? true : slash.some((m) => +m[2] > 12) ? false : null,
      dates = val.map((x) => dateOf(x, dmy));
    if (full.length && full.every((x) => monthAt(x) >= 0)) {
      c.type = "time";
      c.month = true;
    } else if (full.length && dates.filter(Boolean).length >= full.length * 0.9) {
      c.type = "time";
      c.date = true;
      const ys = new Set(dates.filter(Boolean).map((d) => d[0]));
      const order = new Map();
      dates.forEach((d) => {
        if (d) order.set(ys.size > 1 ? `${MON[d[1]].slice(0, 3)} ${d[0]}` : MON[d[1]], d[0] * 12 + d[1]);
      });
      if (order.size > 1 && uniq.size > order.size)
        virtual.push({
          name: "month",
          show: "month",
          stems: ["month"],
          type: "time",
          month: true,
          val: dates.map((d) => (d ? (ys.size > 1 ? `${MON[d[1]].slice(0, 3)} ${d[0]}` : MON[d[1]]) : "")),
          order,
          virtual: true,
          src: c,
        });
      c.order = new Map(val.map((x, k) => [x, dates[k] ? Date.UTC(...dates[k]) : 0]));
    } else if (yr) {
      c.type = "time";
      c.year = true;
      c.attr = !w.includes("year");
      c.order = new Map(val.map((x, k) => [x, num[k] ?? 0]));
    } else if (full.length && full.every((x) => /^(true|false|yes|no)$/i.test(x))) c.type = "bool";
    else if (ok && ok >= full.length * 0.8 && !idy) {
      c.type = "num";
      c.num = num;
      c.skip = val.filter(Boolean).length - ok;
      const s = full.find((x) => /[₹$€£]/.test(x));
      c.pre = s ? /[₹$€£]/.exec(s)[0] : "";
      c.post = full.some((x) => x.endsWith("%")) ? "%" : "";
      c.loc = full.some((x) => /\d,\d\d,\d{3}/.test(x)) ? "en-IN" : "en-US";
      c.rate = !!c.post || w.some((x) => RATE.has(x));
    } else c.type = uniq.size <= Math.max(12, body.length * 0.5) ? "cat" : "text";
    c.uniq = uniq;
    cols.push(c);
  });
  virtual = virtual.filter((v) => !cols.some((c) => c.stems.join(" ") === "month")).slice(0, 1);
  cols.push(...virtual);
  const T = { name, cols, n: body.length, noun: noun || "row", nums: cols.filter((c) => c.type === "num") };
  const txt = cols.filter((c) => c.type === "text" || c.type === "cat");
  T.label = txt.find((c) => c.stems.some((s) => NAMEY.has(s))) || txt[0] || cols.find((c) => c.type === "time");
  T.main =
    T.nums
      .map((c) => [MONEY.findIndex((m) => c.stems.includes(stem(m))), c])
      .filter((x) => x[0] >= 0)
      .sort((a, b) => a[0] - b[0])[0]?.[1] || T.nums.at(-1);
  T.dims = [
    ...virtual,
    ...cols.filter((c) => !c.virtual && !c.attr && ((c.type === "cat" && c.uniq.size > 1) || (c.type === "time" && c.uniq.size > 1))),
  ];
  if (!T.dims.length && T.label) T.dims = [T.label];
  T.index = new Map();
  const put = (k, c, v) => {
    if (!k) return;
    if (!T.index.has(k)) T.index.set(k, []);
    const L = T.index.get(k),
      o = L.find((x) => x.c === c);
    o ? o.v.add(v) : L.push({ c, v: new Set([v]) });
  };
  for (const c of cols)
    if (c.type !== "num" && c.type !== "bool") {
      let k = 0;
      for (const v of c.virtual ? new Set(c.val) : c.uniq) {
        if (k++ > 2000) break;
        const w = words(v);
        if (!w.length || w.length > 6) continue;
        put(w.join(" "), c, v);
        if (c.month) {
          const m = monthAt(w[0]);
          if (m >= 0) {
            const r = w.slice(1).join(" "),
              l = MON[m].toLowerCase();
            for (const a of [l, l.slice(0, 3)]) {
              put(a, c, v);
              if (r) put(a + " " + r, c, v);
            }
          }
        }
      }
    }
  return T;
}

const fmtN = (v, c, d) => {
  const a = Math.abs(v),
    dp = d ?? (Number.isInteger(v) ? 0 : a >= 1000 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3);
  return `${v < 0 ? "-" : ""}${c?.pre || ""}${a.toLocaleString(c?.loc || "en-US", { maximumFractionDigits: dp })}${c?.post || ""}`;
};
const pct = (v) => `${Math.abs(v) < 10 ? +v.toFixed(1) : Math.round(v)}%`;
const OPS = {
  max: set("highest most max maximum best top largest biggest peak greatest busiest strongest longest"),
  min: set("lowest least min minimum worst smallest fewest weakest quietest bottom cheapest shortest"),
  avg: set("average mean avg typical typically"),
  median: set("median middle"),
  trend: set(
    "trend grow grew growth change changed rise rose fall fell drop dropped progress evolve time increase increased decrease decreased",
  ),
  compare: set("compare compared comparison versus vs against difference differ than bigger larger better worse stronger"),
  share: set("share percent percentage proportion fraction"),
  list: set("list show give display"),
  sum: set("total sum altogether overall combined"),
};
const FILL = set(
  "different unique distinct separate a an the is are was were be been do does did has have had in on at of for from to with and or by per each every across what what's which who whose whom where when how much many number count there their they them it its it's this that these those i me my we our you your can could would should will please tell show give find get see out about all any some more less than then now only just but so as if up down over under above below between during within into not no yes same again also too row rows line lines record records entry entries value values table file data column columns field fields sheet one ones make made sell sold go went come came take kind type types come happen happened look like exactly roughly across single whole entire hey hi okay ok thanks thank",
);
const PREP = set("in for from at of during on near"),
  CUE = set("and also same now then but just only what"),
  NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const SYN = [
  ["revenue", "sale", "turnover", "income", "takings", "earning", "money"],
  ["order", "purchas"],
  ["cost", "spend", "expens", "price"],
  ["return", "refund"],
  ["employe", "staff", "worker"],
  ["member", "user", "subscrib"],
  ["city", "town"],
  ["phone", "telephon", "number"],
  ["quantity", "qty", "unit"],
  ["date", "day"],
].map((g) => g.map(stem));

const bigNum = (w, nx) => {
  let m = /^(\d[\d,]*(?:\.\d+)?)(k|m|%)?$/.exec(w);
  if (!m && /^\d/.test(w)) m = /^(\d[\d.,]*)(k|m)$/.exec(w);
  if (!m) return null;
  let v = +m[1].replace(/,/g, "");
  if (Number.isNaN(v)) return null;
  if (m[2] === "k") v *= 1e3;
  if (m[2] === "m") v *= 1e6;
  const s = own({ thousand: 1e3, lakh: 1e5, lakhs: 1e5, million: 1e6, crore: 1e7, crores: 1e7 }, nx || "");
  return { v: v * (s || 1), two: !!s };
};

function parse(T, q, extra) {
  const w = words(q),
    st = w.map(stem),
    used = w.map(() => 0),
    P = { w, st, nums: [], dims: [], bools: [], filters: new Map(), nf: [], ops: new Set(), unknown: [] };
  // column names, longest first
  const hits = [];
  for (const c of T.cols) {
    const k = c.stems.length;
    if (!k) continue;
    for (let i = 0; i + k <= w.length; i++)
      if (c.stems.every((s, j) => s === st[i + j])) {
        hits.push({ c, i, k });
        break;
      }
  }
  hits.sort((a, b) => b.k - a.k);
  const take = (h) => {
    for (let j = 0; j < h.k; j++) if (used[h.i + j]) return;
    for (let j = 0; j < h.k; j++) used[h.i + j] = 1;
    P.cols.push(h);
  };
  P.cols = [];
  hits.forEach(take);
  // values from the file
  for (let k = Math.min(5, w.length); k; k--)
    for (let i = 0; i + k <= w.length; i++) {
      if (used.slice(i, i + k).some(Boolean)) continue;
      const key = w
          .slice(i, i + k)
          .join(" ")
          .replace(/'s$/, ""),
        L = T.index.get(key);
      if (!L) continue;
      if (k === 1 && (FILL.has(key) || Object.values(OPS).some((o) => o.has(key))) && !PREP.has(w[i - 1])) continue;
      const h = L.find((x) => x.c.virtual || x.c.month) || L[0];
      for (let j = 0; j < k; j++) used[i + j] = 1;
      const f = P.filters.get(h.c) || { v: new Set(), said: [] };
      h.v.forEach((x) => f.v.add(x));
      f.said.push({ i, v: h.v });
      P.filters.set(h.c, f);
    }
  // other words for a column, one-word parts of a column name, then typing slips
  for (let i = 0; i < w.length; i++)
    if (!used[i]) {
      const n = bigNum(w[i], w[i + 1]);
      if (n) {
        used[i] = 2;
        n.i = i;
        P.nums.push(n);
        if (n.two) used[i + 1] = 2;
        continue;
      }
      for (const o in OPS)
        if (OPS[o].has(w[i])) {
          P.ops.add(o);
          used[i] = 1;
        }
      if (used[i] || FILL.has(w[i]) || own(NUMW, w[i])) continue;
      if (extra?.has(st[i])) {
        used[i] = 1;
        P.noun = true;
        continue;
      }
      const g = SYN.find((x) => x.includes(st[i]));
      let c = g && T.cols.find((x) => x.stems.some((s) => g.includes(s)));
      if (!c && /^(daily|monthly|yearly|annual)/.test(w[i]))
        c = T.dims.find((x) => x.type === "time" && x.stems.includes({ d: "date", m: "month", y: "year", a: "year" }[w[i][0]]));
      c ||= T.cols.find((x) => x.stems.length > 1 && x.stems.includes(st[i])) || T.cols.find((x) => x.stems.some((s) => near(s, st[i])));
      if (c) {
        used[i] = 1;
        P.cols.push({ c, i, k: 1 });
        continue;
      }
      let hit = null;
      if (w[i].length > 4) {
        let k = 0;
        for (const [key, L] of T.index) {
          if (k++ > 3000) break;
          if (near(key, w[i])) {
            hit = L[0];
            break;
          }
        }
      }
      if (hit) {
        used[i] = 1;
        const f = P.filters.get(hit.c) || { v: new Set(), said: [] };
        hit.v.forEach((x) => f.v.add(x));
        f.said.push({ i, v: hit.v });
        P.filters.set(hit.c, f);
        continue;
      }
      P.unknown.push({ w: w[i], i });
    }
  P.cols.sort((a, b) => a.i - b.i);
  P.used = used;
  return P;
}

const CMP = [
  [/^(over|above|more|greater|exceeds?|exceeding|higher|after)$/, ">"],
  [/^(under|below|less|fewer|lower|before)$/, "<"],
];
const rowsFor = (T, q, skip) => {
  const o = [];
  for (let r = 0; r < T.n; r++) {
    let ok = true;
    for (const [c, v] of q.filters)
      if (c !== skip && !v.has(c.val[r])) {
        ok = false;
        break;
      }
    if (ok && !q.having)
      for (const f of q.nf) {
        const x = f.c.num[r];
        if (
          x === null ||
          !(f.op === ">" ? x > f.v : f.op === "<" ? x < f.v : f.op === ">=" ? x >= f.v : f.op === "<=" ? x <= f.v : x === f.v)
        ) {
          ok = false;
          break;
        }
      }
    if (ok) o.push(r);
  }
  return o;
};
const agg = (c, rows, how) => {
  const v = [];
  for (const r of rows) if (c.num[r] !== null) v.push(c.num[r]);
  if (!v.length) return null;
  if (how === "median") {
    v.sort((a, b) => a - b);
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }
  const s = v.reduce((a, b) => a + b, 0),
    x = how === "avg" ? s / v.length : s;
  return Math.abs(x) < 1e15 ? +x.toPrecision(14) : x;
};
const groups = (T, d, rows, f) => {
  const m = new Map();
  for (const r of rows) {
    const k = d.val[r];
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  let g = [...m].map(([l, r]) => ({ l, r, v: f(r) })).filter((x) => x.v !== null);
  if (d.order) g.sort((a, b) => d.order.get(a.l) - d.order.get(b.l));
  return g;
};
const where = (q) => {
  const o = [];
  for (const [c, v] of q.filters) {
    const L = [...v],
      s = L.length > 3 ? `${L.length} ${c.show} values` : join(L.map((x) => cut(x, 40)));
    if (q.range?.c === c) {
      o.push(q.range.t);
      continue;
    }
    o.push((c.type === "time" ? "in " : c.type === "bool" ? `where ${c.show} is ` : "for ") + s);
  }
  if (!q.having)
    for (const f of q.nf)
      o.push(
        `with ${f.c.show} ${{ ">": "over", "<": "under", ">=": "at least", "<=": "at most", "=": "equal to" }[f.op]} ${fmtN(f.v, f.c)}`,
      );
  return o.join(" ");
};
const chart = (g, c, title, hi) => {
  const time = c.time,
    L = time ? g : [...g].sort((a, b) => b.v - a.v),
    max = time ? 100 : 7;
  return {
    type: time ? "cols" : "bars",
    title,
    items: L.slice(0, max).map((x) => ({ l: cut(x.l, 40), v: x.v, t: fmtN(x.v, c.m), hi: hi ? hi.has(x.l) : false })),
    more: Math.max(0, L.length - max),
  };
};

function askTable(T, text, prev, extra) {
  const P = parse(T, text, extra),
    { w, ops } = P,
    has = (s) => w.some((x) => s.has(x)),
    q = { filters: new Map(), nf: [], n: 1 };
  const bad = (t, more) => ({ fail: true, text: t, ...more }),
    colNames = () =>
      join(
        T.cols
          .filter((c) => !c.virtual)
          .slice(0, 8)
          .map((c) => cut(c.name, 30)),
      );
  if (w.includes("why")) return bad(say`I can work out what happened, but not why. Try asking for the change over time.`);
  if (has(set("predict forecast future tomorrow guess")))
    return bad(say`I only work with what is in the file, so I can’t predict what comes next.`);
  if (!T.n) return bad(say`This table has headers but no rows, so there is nothing to work out.`);
  // Numbers: "over 400", "top 3", "between 10 and 20"
  const mcols = P.cols.filter((h) => h.c.type === "num"),
    dcols = P.cols.filter((h) => h.c.type !== "num" && h.c.type !== "bool");
  let measure = mcols[0]?.c || null,
    minPos = 1e9;
  for (const n of P.nums) {
    const a = w.slice(Math.max(0, n.i - 3), n.i),
      b1 = w[n.i - 1],
      c = [...mcols].reverse().find((h) => h.i < n.i)?.c || mcols[0]?.c;
    if (ops.has("max") || ops.has("min"))
      if (
        own({ top: 1, bottom: 1, best: 1, worst: 1, highest: 1, lowest: 1, biggest: 1, largest: 1 }, b1) ||
        (n.i + 1 < w.length && (OPS.max.has(w[n.i + 1]) || OPS.min.has(w[n.i + 1])))
      ) {
        q.n = Math.max(1, Math.min(20, Math.round(n.v)));
        continue;
      }
    const target = c || (prev?.measure ?? T.main);
    if (!target) continue;
    let op = null;
    if (a.includes("between")) op = ">=";
    else if (w[n.i - 1] === "and" && w.includes("between")) op = "<=";
    else if (a.join(" ").endsWith("at least")) op = ">=";
    else if (a.join(" ").endsWith("at most")) op = "<=";
    else for (const x of a) for (const [re, o] of CMP) if (re.test(x)) op = o;
    if (!op && (b1 === "exactly" || b1 === "equals" || b1 === "is" || b1 === "=")) op = "=";
    if (op) {
      q.nf.push({ c: target, op, v: n.v });
      minPos = Math.min(minPos, n.i);
    } else P.unknown.push({ w: w[n.i], i: n.i });
  }
  if (P.nums.length === 0) {
    const i = w.findIndex((x, k) => own(NUMW, x) && (OPS.max.has(w[k - 1]) || OPS.min.has(w[k - 1])));
    if (i > 0) q.n = NUMW[w[i]];
  }
  if (q.nf.length) {
    ops.delete("compare");
    if (mcols.length > 1) measure = mcols.find((h) => !q.nf.some((f) => f.c === h.c))?.c || measure;
  }
  for (const h of P.cols)
    if (h.c.type === "bool") {
      const no = w.slice(Math.max(0, h.i - 3), h.i).some((x) => /^(no|not|without|don't|doesn't|lack)$/.test(x)),
        v = [...h.c.uniq].filter((x) => /^(true|yes)$/i.test(x) !== no);
      q.filters.set(h.c, new Set(v));
    }
  for (const [c, f] of P.filters) q.filters.set(c, f.v);
  let dim = null;
  const byCol = dcols.find((h) => /^(by|per|each|every|across|which|what)$/.test(w[h.i - 1] || "")) || dcols[0],
    mem = prev?.mem || new Map(),
    backC = dcols.find((h) => /^(that|same|this)$/.test(w[h.i - 1] || "") && mem.has(h.c))?.c,
    focus = backC ? { c: backC, v: mem.get(backC) } : prev?.focus,
    back = w.findIndex((x) => x === "that" || x === "there" || x === "then" || x === "it");
  const pointed = focus && back >= 0 && T.cols.includes(focus.c) && !P.filters.has(focus.c);
  if (pointed) q.filters.set(focus.c, new Set([focus.v]));
  if (byCol && !(pointed && byCol.c === focus.c)) dim = byCol.c;
  if (!dim && P.noun && has(set("which who what")) && T.label) dim = T.label;
  const many = w.includes("many") || w[0] === "count" || (w.includes("number") && w.includes("of")),
    mi = Math.max(w.indexOf("many"), w[0] === "count" ? 0 : -1, w.includes("number") ? w.indexOf("of") : -1),
    after = many ? w.findIndex((x, k) => k > mi && !/^(different|unique|distinct|of|the|other|separate)$/.test(x)) : -1,
    aft = P.cols.find((h) => after >= h.i && after < h.i + h.k)?.c,
    howMany =
      many &&
      (!measure ||
        (after >= 0 &&
          aft?.type !== "num" &&
          (aft || extra?.has(P.st[after]) || /^(rows?|records?|entries|lines?|times)$/.test(w[after])))),
    listy =
      (q.nf.length && /^(rows?|records?|entries|lines?)$/.test(w[0] === "show" || w[0] === "list" ? w[1] : w[0])) ||
      ops.has("list") ||
      (w[0] === "which" && !ops.has("max") && !ops.has("min"));
  if (howMany && aft && aft.type !== "num") dim = aft;
  if (ops.size && w.includes("when") && !dim) dim = T.dims.find((d) => d.type === "time") || null;
  let op =
    ops.has("compare") && [...P.filters.values()].some((f) => f.said.length > 1)
      ? "compare"
      : ops.has("share") && !measure?.stems.includes("percent") && (P.filters.size || dim)
        ? "share"
        : ops.has("median")
          ? "median"
          : ops.has("avg")
            ? "avg"
            : ops.has("max")
              ? "max"
              : ops.has("min")
                ? "min"
                : ops.has("trend")
                  ? "trend"
                  : ops.has("sum")
                    ? "sum"
                    : howMany
                      ? "count"
                      : null;
  if (!op && !measure && ops.has("compare") && dim) op = "by";
  if (!op && [...P.filters.values()].some((f) => f.said.length > 1) && (w.includes("or") || w.includes("more"))) op = "compare";
  // "between March and May", "from March to May": take everything in between.
  if (op !== "compare" && (w.includes("between") || (w.includes("from") && w.includes("to"))))
    for (const [c, f] of P.filters)
      if (c.type === "time" && f.said.length === 2) {
        const L = [...(c.order ? new Map([...c.order].sort((a, b) => a[1] - b[1])).keys() : new Set(c.val))].filter(Boolean),
          at = f.said.map((x) => [...x.v].map((v) => L.indexOf(v))).flat(),
          a = Math.min(...at),
          b = Math.max(...at);
        q.filters.set(c, new Set(L.slice(a, b + 1)));
        q.range = { c, t: `from ${L[a]} to ${L[b]}` };
      }
  const oi = w.findIndex((x) => /^(oldest|earliest|newest|latest|youngest)$/.test(x));
  if (oi >= 0) {
    P.unknown = P.unknown.filter((u) => u.i !== oi);
    const c = T.cols.find((x) => x.order && !x.virtual);
    if (c) {
      const old = /^(old|earl)/.test(w[oi]),
        rs = rowsFor(T, q)
          .filter((r) => c.val[r])
          .sort((a, b) => (c.order.get(c.val[a]) - c.order.get(c.val[b])) * (old ? 1 : -1));
      if (rs.length) {
        q.op = "lookup";
        q.dim = c;
        q.measure = null;
        q.focus = T.label ? { c: T.label, v: T.label.val[rs[0]] } : null;
        q.mem = mem;
        return {
          text: say`The ${plain(w[oi])} ${plain(T.noun)} is ${T.label ? T.label.val[rs[0]] : `row ${rs[0] + 1}`}${plain(` (${c.show}`)} ${c.val[rs[0]]}).`,
          table: listing(T, rs, q),
          ctx: q,
          read: `Read as: ${w[oi]} by ${c.show}`,
        };
      }
    }
  }
  const perI = w.findIndex((x) => x === "per" || x === "divided");
  if (mcols.length > 1 && perI > mcols[0].i && mcols[1].i > perI) {
    op = "ratio";
    q.over = mcols[1].c;
    measure = mcols[0].c;
  }
  // Follow-up: keep the last question and change only what was said.
  const cue = (CUE.has(w[0]) && !(w[0] === "what" && w[1] !== "about")) || (w[0] === "how" && w[1] === "about"),
    said = P.cols.length || P.filters.size || q.nf.length || op,
    follow = prev && said && (cue || pointed || (!op && !measure && !(dim && q.filters.size)));
  let kept = false;
  if (follow) {
    const had = [op, measure].filter(Boolean).length;
    kept = had < 2 || prev.filters.size > 0;
    for (const [c, v] of prev.filters) if (!q.filters.has(c) && c !== dim && !(pointed && prev.filters.size === 0)) q.filters.set(c, v);
    if (!q.nf.length && prev.op !== "list") q.nf = prev.nf;
    if (!op && pointed) op = measure ? (measure.rate ? "avg" : "sum") : "lookup";
    if (!op) {
      op = prev.op;
      q.over = prev.over;
      q.n = q.n > 1 ? q.n : prev.n;
    }
    measure ||= prev.measure;
    if (op === "count" && measure && mcols.length) op = "sum";
    if (dim && ["sum", "count", "compare"].includes(op) && measure) op = "by";
    if (!dim && prev.dim && op === prev.op && !P.filters.has(prev.dim) && !pointed) dim = prev.dim;
    if (op === "compare" && ![...P.filters.values()].some((f) => f.said.length > 1)) {
      op = measure?.rate ? "avg" : "sum";
      dim = null;
    }
    if (!dim && P.filters.size && ["max", "min", "by", "trend", "compare", "list", "lookup"].includes(op) && prev.op === op && measure)
      op = [...P.filters.values()].some((f) => f.v.size > 1 && f.said.length > 1) ? "compare" : measure.rate ? "avg" : "sum";
  }
  // Words that match nothing: refuse if they matter.
  const un = P.unknown.filter((u) => u.w.length > 1 || /\d/.test(u.w)),
    matter = un.filter((u) => PREP.has(w[u.i - 1]) || (w[u.i - 1] === "the" && PREP.has(w[u.i - 2])) || !measure || /\d/.test(u.w));
  if (matter.length) {
    const b = P.filters.size || T.cols.every((c) => c.type === "num") ? null : T.dims.find((d) => d.uniq?.size <= 12 || d.virtual);
    return bad(
      say`I can’t find ${cut(matter[0].w, 40)} in this file. Its columns are ${plain(colNames())}.${plain(
        b && PREP.has(w[matter[0].i - 1])
          ? ` For ${b.show} it has ${join(
              [...new Set(b.val)]
                .filter(Boolean)
                .slice(0, 12)
                .map((x) => cut(x, 20)),
            )}.`
          : "",
      )}`,
    );
  }
  if (!said && !measure) {
    if (has(set("what tell describe summary summarise summarize overview about columns")) || !w.length) return describe(T);
    return bad(say`I couldn’t match that to anything in this file. Its columns are ${plain(colNames())}.`);
  }
  if (has(set("describe summary summarise summarize overview")) && !measure && !dim && !q.filters.size) return describe(T);
  if (op === "avg" && dim && !q.filters.has(dim) && byCol && /^(per|a|each|every)$/.test(w[byCol.i - 1] || "") && !measure?.rate)
    q.per = true;
  const textCol = dcols.filter((h) => !q.filters.has(h.c)).map((h) => h.c);
  if ((!op || op === "lookup") && P.noun && dim === T.label && q.filters.size && !textCol.length) op = "list";
  if (!op && !measure && textCol.length && q.filters.size) op = "lookup";
  let guessed = false;
  const needs = !["count", "lookup", "list"].includes(op);
  if (!op) op = measure && dim && !q.nf.length ? "by" : measure && !listy ? (measure.rate ? "avg" : "sum") : "list";
  if (op === "list" && q.nf.length && dim) q.having = dim !== T.label || dim.uniq.size < T.n;
  if (op === "count" && q.nf.length && dim) q.having = true;
  if (!measure && needs && op !== "list") {
    measure = T.main;
    guessed = true;
    if (!measure) {
      if ((op === "max" || op === "min" || op === "by") && dim) op = "most";
      else return bad(say`There is no column of numbers here, so I can only count, list and look things up.`);
    }
  }
  if (op === "trend" && !(dim?.type === "time")) {
    dim = T.dims.find((d) => d.type === "time" && !q.filters.has(d)) || dim;
    if (!dim) return bad(say`There is no date or month column here, so I can’t show a change over time.`);
  }
  if (op === "share" && !q.filters.size && dim) op = "by";
  if (["sum", "avg"].includes(op) && dim && !q.filters.has(dim)) {
    q.how = op;
    op = "by";
  }
  Object.assign(q, { op, measure, dim });
  const how = q.per ? "sum" : q.how || (measure?.rate ? "avg" : "sum"),
    rows = rowsFor(T, q),
    at = where(q),
    sp = at ? " " + at : "",
    F = (v) => fmtN(v, measure),
    nm =
      measure &&
      (measure.rate && how === "avg" && /^average|^mean|^avg/.test(measure.show)
        ? ""
        : how === "avg" || op === "avg"
          ? "average "
          : op === "median"
            ? "median "
            : "total ") + measure.show,
    f = (r) => agg(measure, r, how),
    done = (t, o = {}) => {
      const s = un.length ? [...t, ` I skipped the word “${cut(un[0].w, 30)}”.`] : t;
      const ex =
        measure?.skip && op !== "count" && op !== "list"
          ? [` ${measure.skip} ${measure.skip === 1 ? "cell was" : "cells were"} not a number and left out.`]
          : [];
      q.focus = o.focus || null;
      q.mem = new Map(follow ? mem : []);
      if (q.focus) q.mem.set(q.focus.c, q.focus.v);
      return { text: [...s, ...ex], ...o, ctx: q, read: readAs(q, kept, guessed) };
    };
  if (!rows.length) return bad(say`No ${plain(T.noun)} matches ${plain(at)}.`);
  const sing = (s) => s.replace(/([^s])s$/, "$1"),
    one = (n, s) =>
      `${n.toLocaleString("en-US")} ${n === 1 ? s : /y$/.test(s) ? s.slice(0, -1) + "ies" : /(s|x|ch|sh)$/.test(s) ? s + "es" : s + "s"}`,
    tv = (g) => ({ head: [dim.show, nm], rows: g.slice(0, 100).map((x) => [x.l, F(x.v)]) }),
    opt = (d) => ({ time: d.type === "time", m: measure }),
    Tl = cap(nm || "") + ` by ${dim?.show}`;
  const G = (d) => groups(T, d, rows, f);
  switch (op) {
    case "count": {
      if (q.having) {
        const m = q.nf[0].c,
          g = groups(T, dim, rows, (r) => agg(m, r, m.rate ? "avg" : "sum")),
          k = g.filter((x) => test(x.v, q.nf));
        return done(
          say`${one(k.length, dim.show)} of ${g.length} had ${plain(m.show)} ${plain(limits(q))}${plain(k.length && k.length < 9 ? `: ${join(k.map((x) => cut(x.l, 30)))}` : "")}.`,
          {
            chart: chart(g, { time: dim.type === "time", m }, `${cap(m.show)} by ${dim.show}`, new Set(k.map((x) => x.l))),
            table: { head: [dim.show, m.show], rows: g.map((x) => [x.l, fmtN(x.v, m)]) },
          },
        );
      }
      if (dim && !q.filters.has(dim) && !(P.noun && dim === T.label) && !(ops.size === 0 && w[w.indexOf(w[dcols[0]?.i]) - 1] === "by")) {
        const g = groups(T, dim, rows, (r) => r.length);
        return done(
          say`There ${plain(g.length === 1 ? "is" : "are")} ${one(g.length, dim.show)}${plain(sp)}${plain(g.length <= 12 ? `: ${join(g.map((x) => cut(x.l, 30)))}` : "")}.`,
          {
            chart: chart(g, { time: dim.type === "time" }, `${cap(T.noun)}s for each ${dim.show}`),
            table: { head: [dim.show, T.noun + "s"], rows: g.slice(0, 100).map((x) => [x.l, String(x.v)]) },
          },
        );
      }
      const all = T.n;
      return done(
        at ? say`${one(rows.length, T.noun)} of ${all}${plain(sp)}.` : say`There are ${one(all, T.noun)}.`,
        rows.length <= 8 && T.label && at ? { table: listing(T, rows, q) } : {},
      );
    }
    case "lookup":
    case "list": {
      if (q.having) {
        const m = q.nf[0].c,
          g = groups(T, dim, rows, (r) => agg(m, r, m.rate ? "avg" : "sum")),
          k = g.filter((x) => test(x.v, q.nf));
        return done(
          k.length
            ? say`${one(k.length, dim.show)} had ${plain(m.show)} ${plain(limits(q))}: ${join(k.slice(0, 12).map((x) => cut(x.l, 30)))}.`
            : say`No ${plain(dim.show)} had ${plain(m.show)} ${plain(limits(q))}.`,
          {
            chart: chart(g, { time: dim.type === "time", m }, `${cap(m.show)} by ${dim.show}`, new Set(k.map((x) => x.l))),
            table: { head: [dim.show, m.show], rows: g.map((x) => [x.l, fmtN(x.v, m)]) },
          },
        );
      }
      const c = op === "lookup" ? textCol[0] || dim : null;
      if (c) {
        const v = [...new Set(rows.map((r) => c.val[r]).filter(Boolean))];
        if (!v.length) return bad(say`The ${plain(c.show)} is blank${plain(sp)}.`);
        return done(
          say`${plain(cap(c.show))}${plain(sp)}: ${join(v.slice(0, 8).map((x) => cut(x, 90)))}${plain(v.length > 8 ? ` and ${v.length - 8} more` : "")}.`,
          { table: listing(T, rows, q), quiet: true, focus: v.length === 1 && T.index.size ? { c, v: v[0] } : null },
        );
      }
      const L = T.label && (P.noun || dim === T.label) && rows.length <= 12 ? [...new Set(rows.map((r) => T.label.val[r]))] : null;
      return done(
        L
          ? say`${one(rows.length, T.noun)}${plain(sp)}: ${join(L.map((x) => cut(x, 40)))}.`
          : say`${one(rows.length, T.noun)}${plain(sp)}.${plain(rows.length > 8 ? " Here are the first 8." : "")}`,
        { table: listing(T, rows, q), show: "table" },
      );
    }
    case "most": {
      const g = groups(T, dim, rows, (r) => r.length).sort((a, b) => (P.ops.has("min") ? a.v - b.v : b.v - a.v));
      return done(
        say`${cut(g[0].l, 50)} appears in ${one(g[0].v, T.noun)}${plain(sp)}, ${plain(P.ops.has("min") ? "the fewest" : "the most")}.`,
        {
          chart: chart(g, { time: false }, `${cap(T.noun)}s for each ${dim.show}`, new Set([g[0].l])),
          focus: { c: dim, v: g[0].l },
          table: { head: [dim.show, T.noun + "s"], rows: g.map((x) => [x.l, String(x.v)]) },
        },
      );
    }
    case "ratio": {
      const a = agg(measure, rows, "sum"),
        b = agg(q.over, rows, "sum");
      if (!b) return bad(say`The total ${plain(q.over.show)} is zero, so I can’t divide by it.`);
      const d = dim || T.dims.find((x) => !q.filters.has(x)),
        o = { ...measure, rate: true },
        r = (x) => {
          const m = agg(q.over, x, "sum"),
            k = agg(measure, x, "sum");
          return m ? k / m : null;
        },
        g = d ? groups(T, d, rows, r) : [];
      return done(
        say`${plain(cap(measure.show))} per ${plain(sing(q.over.show))}${plain(sp)} is ${fmtN(a / b, o, 2)}. ${plain(dim && g.length > 1 ? ((z) => `${z[0].l} is highest at ${fmtN(z[0].v, o, 2)}. ${z.at(-1).l} is lowest at ${fmtN(z.at(-1).v, o, 2)}.`)([...g].sort((x, y) => y.v - x.v)) : `That is ${F(a)} divided by ${fmtN(b, q.over)}.`)}`,
        g.length > 1
          ? {
              chart: chart(g, { time: d.type === "time", m: o }, `${cap(measure.show)} per ${sing(q.over.show)}, by ${d.show}`),
              table: { head: [d.show, "ratio"], rows: g.map((x) => [x.l, fmtN(x.v, o, 2)]) },
            }
          : {},
      );
    }
    case "compare": {
      const [c, fl] = [...P.filters].find(([, v]) => v.said.length > 1) || [];
      if (!c)
        return bad(say`Tell me the two things to compare, for example two names from the ${plain(T.dims[0]?.show || "first")} column.`);
      const s = fl.said.map((x) => {
          const v = [...x.v],
            r = rows.filter((k) => x.v.has(c.val[k]));
          return { l: v[0], v: f(r) ?? 0 };
        }),
        [a, b] = s,
        d = a.v - b.v,
        hi = d >= 0 ? a : b,
        lo = d >= 0 ? b : a;
      q.dim = c;
      const rest = new Map([...q.filters].filter(([k]) => k !== c)),
        aw = where({ filters: rest, nf: q.nf });
      return done(
        d === 0
          ? say`${a.l} and ${b.l} are level on ${plain(nm)}${plain(aw ? " " + aw : "")}, at ${F(a.v)}.`
          : say`${hi.l} is ahead on ${plain(nm)}${plain(aw ? " " + aw : "")}: ${F(hi.v)} against ${F(lo.v)} for ${lo.l}. The gap is ${F(Math.abs(d))}${plain(lo.v > 0 ? `, or ${pct((hi.v / lo.v - 1) * 100)} more` : "")}.`,
        {
          chart: {
            type: "bars",
            title: `${cap(nm)} by ${c.show}`,
            items: s.map((x) => ({ l: cut(x.l, 40), v: x.v, t: F(x.v), hi: x === hi })),
            more: 0,
          },
          focus: { c, v: hi.l },
          table: { head: [c.show, nm], rows: s.map((x) => [x.l, F(x.v)]) },
        },
      );
    }
    case "trend": {
      const g = G(dim);
      if (g.length < 2) return bad(say`There is only one ${plain(dim.show)} here, so there is no change to show.`);
      const a = g[0],
        b = g.at(-1),
        up = g.reduce((x, y) => (y.v > x.v ? y : x)),
        lo = g.reduce((x, y) => (y.v < x.v ? y : x)),
        r = a.v > 0 ? (b.v / a.v - 1) * 100 : null;
      return done(
        say`${plain(cap(nm))}${plain(sp)} ${plain(b.v > a.v ? "rose" : b.v < a.v ? "fell" : "ended level,")} from ${F(a.v)} in ${plain(a.l)} to ${F(b.v)} in ${plain(b.l)}${r === null || !r ? "" : [", ", { b: `${b.v > a.v ? "up" : "down"} ${pct(Math.abs(r))}` }]}. ${plain(up === b ? "That is the peak." : `The peak was ${up.l} at ${F(up.v)}.`)} The low was ${plain(lo.l)} at ${plain(F(lo.v))}.`,
        { chart: chart(g, opt(dim), Tl, new Set([up.l])), focus: { c: dim, v: up.l }, table: tv(g) },
      );
    }
    case "by": {
      const g = G(dim);
      if (q.per && g.length > 1) {
        const av = g.reduce((a, x) => a + x.v, 0) / g.length;
        return done(
          say`The average ${plain(dim.show)} has ${F(av)} ${plain(measure.show)}${plain(sp)}. That is ${F(agg(measure, rows, "sum"))} spread over ${one(g.length, dim.show)}.`,
          { chart: chart(g, opt(dim), Tl), table: tv(g) },
        );
      }
      if (!g.length) return bad(say`There are no numbers to add up${plain(sp)}.`);
      const s = [...g].sort((a, b) => b.v - a.v),
        t = agg(measure, rows, "sum"),
        a = s[0],
        z = s.at(-1);
      return done(
        g.length === 1
          ? say`${plain(cap(nm))}${plain(sp)} is ${F(a.v)}, all from ${a.l}.`
          : say`${a.l} leads on ${plain(nm)}${plain(sp)} with ${F(a.v)}${plain(how === "sum" && t > 0 && z.v >= 0 ? `, ${pct((a.v / t) * 100)} of the total` : "")}. ${z.l} is lowest with ${F(z.v)}.`,
        { chart: chart(g, opt(dim), Tl, new Set([a.l])), focus: { c: dim, v: a.l }, table: tv(g) },
      );
    }
    case "max":
    case "min": {
      const mx = op === "max",
        word =
          measure.rate || measure.pre || MONEY.some((m) => measure.stems.includes(stem(m)))
            ? mx
              ? "highest"
              : "lowest"
            : mx
              ? "most"
              : "fewest";
      if (!dim || dim.uniq?.size === T.n) {
        const s = rows
            .filter((r) => measure.num[r] !== null)
            .sort((a, b) => (mx ? measure.num[b] - measure.num[a] : measure.num[a] - measure.num[b])),
          k = s.slice(0, q.n);
        if (!s.length) return bad(say`There are no numbers in ${plain(measure.show)}${plain(sp)}.`);
        const who = (r) => {
            const L = [dim || T.label, ...T.dims].filter((c, i, a) => c && !q.filters.has(c) && a.indexOf(c) === i).slice(0, 2);
            return L.map((c) => cut(c.val[r], 40))
              .filter(Boolean)
              .join(", ");
          },
          v = measure.num[s[0]],
          ties = s.filter((r) => measure.num[r] === v).length,
          D = dim || (T.label?.uniq.size === T.n && T.label);
        const ch = D
          ? chart(
              s.map((r) => ({ l: D.val[r], v: measure.num[r] })),
              { time: false, m: measure },
              `${cap(measure.show)} by ${D.show}`,
              new Set(k.map((r) => D.val[r])),
            )
          : null;
        if (ch && !mx) {
          const it = s.slice(0, 7).map((r) => ({ l: cut(D.val[r], 40), v: measure.num[r], t: F(measure.num[r]), hi: k.includes(r) }));
          ch.items = it;
        }
        return done(
          q.n > 1
            ? say`The ${k.length} ${plain(mx ? "highest" : "lowest")} for ${plain(measure.show)}${plain(sp)} are ${join(k.map((r) => `${who(r)} (${F(measure.num[r])})`))}.`
            : D
              ? say`${D.val[s[0]]} has the ${plain(word)} ${plain(measure.show)}${plain(sp)}: ${F(v)}.${s[1] === undefined ? "" : [` ${ties > 1 ? "Level with it" : "Next"} is `, plain(cut(D.val[s[1]], 40)), plain(` with ${F(measure.num[s[1]])}.`)]}`
              : say`The ${plain(mx ? "highest" : "lowest")} ${plain(measure.show)}${plain(D ? "" : ` in one ${T.noun}`)}${plain(sp)} is ${F(v)}${who(s[0]) ? [", from ", { b: who(s[0]) }] : ""}.${plain(ties > 1 ? ` ${ties} rows share it.` : "")}`,
          {
            chart: ch,
            table: listing(T, k, q),
            focus: D ? { c: D, v: D.val[s[0]] } : T.dims[0] && !q.filters.has(T.dims[0]) ? { c: T.dims[0], v: T.dims[0].val[s[0]] } : null,
          },
        );
      }
      const g = G(dim),
        s = [...g].sort((a, b) => (mx ? b.v - a.v : a.v - b.v)),
        k = s.slice(0, q.n),
        av = g.reduce((a, x) => a + x.v, 0) / g.length;
      if (!s.length) return bad(say`There are no numbers in ${plain(measure.show)}${plain(sp)}.`);
      return done(
        q.n > 1
          ? say`The ${k.length} ${plain(mx ? "highest" : "lowest")} by ${plain(nm)}${plain(sp)} are ${join(k.map((x) => `${cut(x.l, 40)} (${F(x.v)})`))}.`
          : say`${s[0].l} had the ${plain(how === "avg" || word === "highest" || word === "lowest" ? `${mx ? "highest" : "lowest"} ${nm}` : `${word} ${measure.show}`)}${plain(sp)}: ${F(s[0].v)}.${s[1] ? [` Next was ${cut(s[1].l, 40)} with ${F(s[1].v)}. The average ${dim.show} is ${F(av)}.`] : ""}`,
        { chart: chart(g, opt(dim), Tl, new Set(k.map((x) => x.l))), focus: { c: dim, v: s[0].l }, table: tv(s) },
      );
    }
    case "share": {
      const c = [...q.filters.keys()].find((x) => P.filters.has(x)) || [...q.filters.keys()][0],
        all = agg(measure, rowsFor(T, q, c), "sum"),
        a = agg(measure, rows, "sum");
      if (!all) return bad(say`The total is zero, so there is no share to work out.`);
      const g = groups(T, c, rowsFor(T, q, c), (r) => agg(measure, r, "sum"));
      return done(say`${plain(cap(measure.show))}${plain(sp)} is ${pct((a / all) * 100)} of the total: ${F(a)} out of ${F(all)}.`, {
        chart: chart(g, { time: c.type === "time", m: measure }, `${cap(measure.show)} by ${c.show}`, q.filters.get(c)),
        table: { head: [c.show, measure.show], rows: g.map((x) => [x.l, F(x.v)]) },
        focus: q.filters.get(c).size === 1 ? { c, v: [...q.filters.get(c)][0] } : null,
      });
    }
    default: {
      // sum, avg, median
      const v = agg(measure, rows, op);
      if (v === null) return bad(say`There are no numbers in ${plain(measure.show)}${plain(sp)}.`);
      const c = [...q.filters.keys()].find((x) => P.filters.has(x)) || [...q.filters.keys()][0],
        d = c || T.dims.find((x) => x.type === "cat") || T.dims[0],
        g = d ? groups(T, d, rowsFor(T, q, c), (r) => agg(measure, r, op)) : [],
        all = c && op === "sum" ? agg(measure, rowsFor(T, q, c), "sum") : 0,
        ns = rows.map((r) => measure.num[r]).filter((x) => x !== null),
        lo = ns.reduce((a, b) => Math.min(a, b)),
        hi = ns.reduce((a, b) => Math.max(a, b));
      return done(
        say`${plain(cap(nm))}${plain(sp)} is ${F(v)}${plain(ns.length > 1 ? `, from ${one(ns.length, T.noun)}` : "")}.${plain(all > 0 && v >= 0 ? ` That is ${pct((v / all) * 100)} of all ${measure.show}${q.filters.size > 1 || q.nf.length ? " " + where({ ...q, filters: new Map([...q.filters].filter(([k]) => k !== c)) }) : ""}.` : op !== "sum" && ns.length > 1 ? ` The values run from ${F(lo)} to ${F(hi)}.` : "")}`,
        {
          chart:
            g.length > 1 ? chart(g, { time: d.type === "time", m: measure }, `${cap(nm)} by ${d.show}`, c ? q.filters.get(c) : null) : null,
          table: g.length > 1 ? { head: [d.show, nm], rows: g.slice(0, 100).map((x) => [x.l, F(x.v)]) } : null,
          focus: c && q.filters.get(c).size === 1 ? { c, v: [...q.filters.get(c)][0] } : null,
        },
      );
    }
  }
}
const test = (x, nf) =>
    nf.every((f) => (f.op === ">" ? x > f.v : f.op === "<" ? x < f.v : f.op === ">=" ? x >= f.v : f.op === "<=" ? x <= f.v : x === f.v)),
  limits = (q) =>
    q.nf
      .map((f) => `${{ ">": "over", "<": "under", ">=": "of at least", "<=": "of at most", "=": "of" }[f.op]} ${fmtN(f.v, f.c)}`)
      .join(" and ");
const listing = (T, rows, q) => {
  const c = [...new Set([T.label, q.dim, q.measure, ...q.nf.map((f) => f.c), ...q.filters.keys(), ...T.cols])]
    .filter((x) => x && !(x.virtual && T.cols.includes(x.src)))
    .slice(0, 5);
  return {
    head: c.map((x) => cut(x.show, 24)),
    rows: rows.slice(0, 8).map((r) => c.map((x) => cut(x.val[r], 60))),
    more: Math.max(0, rows.length - 8),
  };
};
function readAs(q, kept, guessed) {
  const h = {
      sum: "total",
      avg: "average",
      median: "median",
      max: "highest",
      min: "lowest",
      by: q.how === "avg" ? "average" : "total",
      trend: "change in",
      compare: "compare",
      share: "share of",
      count: "count",
      list: "rows",
      lookup: "look up",
      most: "most common",
      ratio: "divide",
    }[q.op],
    a = [h + (q.measure && q.op !== "count" && q.op !== "lookup" ? " " + q.measure.show : "")];
  if (q.over) a[0] += ` by ${q.over.show}`;
  if (q.dim && q.op !== "compare" && q.op !== "list") a.push(`${q.op === "lookup" ? "" : "by "}${q.dim.show}`);
  const w = where(q);
  if (w) a.push(w);
  if (q.having) a.push(limits(q));
  return (
    (kept ? "Read with your last question as: " : "Read as: ") +
    a.join(", ") +
    (guessed && q.measure ? `. You named no column, so I used ${q.measure.show}` : "")
  );
}
function describe(T) {
  const c = T.cols.filter((x) => !x.virtual),
    m = T.main,
    d = T.dims[0];
  const s = say`${T.name} has ${T.n.toLocaleString("en-US")} ${plain(T.n === 1 ? T.noun : T.noun === "row" ? "rows" : "entries")} and ${c.length} columns: ${plain(join(c.slice(0, 10).map((x) => cut(x.name, 30))))}.`;
  if (m) {
    const v = m.num.filter((x) => x !== null);
    s.push(
      ` ${cap(m.show)} runs from ${fmtN(
        v.reduce((a, b) => Math.min(a, b)),
        m,
      )} to ${fmtN(
        v.reduce((a, b) => Math.max(a, b)),
        m,
      )}.`,
    );
  }
  const q = { op: "list", filters: new Map(), nf: [], measure: null, dim: null, n: 1 };
  return {
    text: s,
    table: listing(T, [...Array(Math.min(3, T.n)).keys()], q),
    show: "table",
    read: "Read as: describe the file",
    ctx: m && d ? { op: "by", filters: new Map(), nf: [], measure: m, dim: d, n: 1, focus: null } : null,
  };
}
const tableAsks = (T, ctx) => {
  const m = T.main,
    d = T.dims.find((x) => x.type === "time"),
    c = T.dims.find((x) => x.type === "cat" && x !== d) || (T.label !== d ? T.label : null),
    o = [],
    other = T.nums.find((x) => x !== m),
    vals = (x) => [...new Set(x.val)].filter((v) => v && v.length < 24);
  if (ctx?.measure && ["sum", "avg", "median", "max", "min", "share", "trend"].includes(ctx.op) && !ctx.range) {
    const f = [...ctx.filters.keys()][0],
      x = f || ctx.dim;
    if (x && x.type !== "bool") {
      const cur = f ? ctx.filters.get(f) : new Set([ctx.focus?.v]),
        v = vals(x),
        i = v.findIndex((y) => cur.has(y)),
        nx = v[(i + 1) % v.length];
      if (nx && !cur.has(nx)) o.push(`and ${x.type === "time" ? "in" : "for"} ${nx}?`);
    }
  } else if (ctx?.op === "by" && ctx.dim) {
    const v = vals(ctx.dim);
    if (v.length > 1) o.push(`Compare ${v[0]} and ${v[1]}`);
  }
  if (ctx?.focus && other && ctx.measure !== other && ctx.focus.c.type === "time" && !ctx.focus.c.attr)
    o.push(`${/[^s]s$/.test(other.show) ? "How many" : "What was the"} ${other.show} in that ${ctx.focus.c.show}?`);
  if (m && d) o.push(`How did ${m.show} change by ${d.show}?`, `Which ${d.show} had the most ${(T.nums.at(-1) || m).show}?`);
  if (m && c) o.push(m.rate ? `Average ${m.show} by ${c.show}` : `Total ${m.show} by ${c.show}`);
  if (other && m && !m.rate && !other.rate) o.push(`${cap(m.show)} per ${other.show.replace(/([^s])s$/, "$1")}`);
  if (m && !d) o.push(`Which ${(c || T.label)?.show || "row"} has the highest ${m.show}?`, `Average ${m.show}`);
  if (c) o.push(`How many different ${c.show}s?`);
  o.push("What is in this file?");
  return o;
};

/* ---------- JSON ---------- */
function makeJson(v, name) {
  const S = { kind: "json", name, tables: [], leaves: [], lists: [], keys: 0 };
  let budget = 200000;
  const flat = (m, p, o, d) => {
    for (const [k, x] of m) {
      const key = p ? `${p} ${k}` : k;
      if (x instanceof Map && d < 2) flat(x, key, o, d + 1);
      else
        o.set(
          key,
          Array.isArray(x)
            ? x.every((y) => typeof y !== "object" || y instanceof Num)
              ? x
                  .slice(0, 8)
                  .map((y) => (y instanceof Num ? y.t : String(y)))
                  .join(", ")
              : `${x.length} items`
            : x instanceof Map
              ? `${x.size} fields`
              : x === null
                ? ""
                : x instanceof Num
                  ? x
                  : String(x),
        );
    }
    return o;
  };
  const walk = (x, path, d) => {
    if (budget-- < 0 || d > 40) return;
    if (Array.isArray(x)) {
      const maps = x.filter((y) => y instanceof Map),
        nm = path.at(-1) || name.replace(/\.[^.]*$/, "");
      if (maps.length && maps.length === x.length) {
        const heads = new Map(),
          rows = maps.slice(0, 20000).map((m) => flat(m, "", new Map(), 0));
        for (const r of rows.slice(0, 500)) for (const k of r.keys()) if (heads.size < 60 && !heads.has(k)) heads.set(k, heads.size);
        const w = words(nm),
          noun = w.length
            ? w
                .at(-1)
                .replace(/(ch|sh|ss|x)es$/, "$1")
                .replace(/ies$/, "y")
                .replace(/([^s])s$/, "$1")
            : "item";
        const T = makeTable(
          nm,
          [...heads.keys()],
          rows.map((r) => [...heads.keys()].map((k) => r.get(k) ?? "")),
          noun,
        );
        T.words = new Set(words(nm.replace(/[_-]/g, " ")).map(stem));
        T.total = x.length;
        S.tables.push(T);
      } else {
        S.lists.push({ nm, words: words(nm.replace(/[_-]/g, " ")).map(stem), x });
        if (!maps.length) return;
      }
      maps.slice(0, 200).forEach((m) => {
        for (const [k, y] of m) if (typeof y === "object" && y && !(y instanceof Num)) walk(y, [...path, k], d + 1);
      });
    } else if (x instanceof Map) {
      S.keys += x.size;
      for (const [k, y] of x) walk(y, [...path, k], d + 1);
    } else if (path.length && S.leaves.length < 5000)
      S.leaves.push({
        path,
        v: x === null ? "null" : x instanceof Num ? x.t : String(x),
        stems: path.flatMap((k) => words(k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ")).map(stem)),
        last: words(
          String(path.at(-1))
            .replace(/([a-z])([A-Z])/g, "$1 $2")
            .replace(/[_-]/g, " "),
        ).map(stem),
      });
  };
  walk(v, [], 0);
  S.top = v instanceof Map ? [...v.keys()] : null;
  S.size = Array.isArray(v) ? v.length : 1;
  S.tables.sort((a, b) => b.n - a.n);
  S.scalar = !(v instanceof Map) && !Array.isArray(v) ? (v instanceof Num ? v.t : String(v)) : null;
  return S;
}
function askJson(S, q, prev) {
  const w = words(q),
    st = w.map(stem),
    sig = st.filter((s, i) => !FILL.has(w[i]) && !Object.values(OPS).some((o) => o.has(w[i]))),
    W = new Set(sig),
    many = w.includes("many") || w.includes("count");
  if (S.scalar !== null) return { text: say`This file holds a single value: ${cut(S.scalar, 200)}.` };
  const pathOf = (p) =>
    cap(
      p
        .map((x) =>
          cut(
            String(x)
              .replace(/([a-z])([A-Z])/g, "$1 $2")
              .replace(/[_-]+/g, " ")
              .trim(),
            30,
          ),
        )
        .join(", "),
    );
  const lv = S.leaves
      .map((l) => ({
        l,
        s:
          l.last.length && l.last.every((s) => W.has(s))
            ? 2 + l.stems.filter((s) => W.has(s)).length
            : l.last.some((s) => W.has(s))
              ? 1 + l.stems.filter((s) => W.has(s)).length * 0.5
              : 0,
      }))
      .filter((x) => x.s)
      .sort((a, b) => b.s - a.s),
    top = lv[0],
    tb = S.tables
      .map((T) => {
        const P = parse(T, q, T.words);
        return { T, s: (P.noun ? 2 : 0) + P.cols.length * 2 + P.filters.size * 2 + (prev?.table === T ? 0.5 : 0) - P.unknown.length };
      })
      .sort((a, b) => b.s - a.s)[0];
  if (many) {
    const L = S.lists.find((l) => l.words.some((s) => W.has(s)));
    if (L && !(tb && tb.s > 1.9))
      return {
        text: say`There are ${L.x.length} items in ${cut(L.nm, 40)}${plain(L.x.length < 9 ? `: ${join(L.x.map((y) => cut(y instanceof Num ? y.t : typeof y === "object" && y ? "…" : String(y), 40)))}` : "")}.`,
        read: `Read as: count ${cut(L.nm, 40)}`,
      };
  }
  if (top && !many && (!tb || top.s > tb.s || (top.s >= 3 && top.s >= tb.s))) {
    const same = lv.filter((x) => x.s === top.s).slice(0, 5);
    return {
      text:
        same.length === 1
          ? say`${plain(pathOf(top.l.path))}: ${cut(top.l.v, 200)}.`
          : say`I found ${same.length} matches: ${join(same.map((x) => `${pathOf(x.l.path)} is ${cut(x.l.v, 60)}`))}.`,
      read: `Read as: look up ${pathOf(top.l.path)}`,
      ctx: prev,
    };
  }
  const Ls = S.lists.find((l) => l.words.length && l.words.every((s) => W.has(s)));
  if (Ls && (!tb || tb.s < 2))
    return {
      text: say`${plain(cap(Ls.nm))} has ${Ls.x.length} items: ${join(Ls.x.slice(0, 8).map((y) => cut(y instanceof Num ? y.t : typeof y === "object" && y ? "…" : String(y), 40)))}.`,
      read: `Read as: list ${cut(Ls.nm, 40)}`,
    };
  if (!sig.length && !(prev && w.length < 5 && w[0] === "and") && !S.tables.some((T) => parse(T, q, T.words).ops.size))
    return describeJson(S);
  const T = tb && tb.s > -0.5 ? tb.T : prev?.table || S.tables[0];
  if (!T)
    return {
      fail: true,
      text: say`I can’t find that in this file. Its top level has ${plain(S.top ? join(S.top.slice(0, 10).map((x) => cut(x, 30))) || "nothing" : `${S.size} items`)}.`,
    };
  const r = askTable(T, q, prev?.table === T ? prev.q : null, T.words);
  if (r.ctx) r.ctx = { q: r.ctx, table: T };
  return r;
}
const describeJson = (S) => ({
  text: say`${S.name} has ${plain(S.top ? `${S.top.length} top-level ${S.top.length === 1 ? "key" : "keys"}: ${join(S.top.slice(0, 10).map((x) => cut(x, 30)))}` : `a list of ${S.size} items`)}.${plain(S.tables[0] ? ` The largest list is ${cut(S.tables[0].name, 40)}, with ${S.tables[0].total} entries and ${S.tables[0].cols.filter((c) => !c.virtual).length} fields each.` : "")}`,
  read: "Read as: describe the file",
});

/* ---------- text ---------- */
const TW = set(
  "a an the is are was were be been do does did has have had in on at of for from to with and or by what what's which who whose where when how much many there their they them it its it's this that these those i me my we our you your can could would should will please tell about say says said mention mentioned note file text document any some if then so but as he she his her him than day days into out up get got happen happened happening long",
);
const TS = [
  ["cost", "pric", "quot", "pay", "charg", "amount", "spend", "fee"],
  ["start", "open", "launch"],
  ["collect", "fetch", "pick"],
  ["end", "finish", "complet", "done"],
  ["like", "prefer", "want", "favourit"],
  ["buy", "purchas"],
  ["call", "phon", "ring", "contact"],
  ["job", "work"],
  ["arrive", "deliv", "come"],
].map((g) => [...g, ...g.map(stem)]);
function split(t) {
  const o = [],
    ABB = set("mr mrs ms dr st no vs etc eg ie prof inc ltd jr sr approx");
  for (const line of t.split(/\r?\n/)) {
    let a = 0;
    for (let i = 0; i < line.length && o.length < 20000; i++) {
      const c = line[i];
      if ((c === "." || c === "!" || c === "?") && (line[i + 1] === " " || line[i + 1] === '"' || line[i + 1] === "”")) {
        let k = i - 1;
        while (k >= a && line[k] !== " ") k--;
        const wd = line.slice(k + 1, i).toLowerCase();
        if (c === "." && (ABB.has(wd) || (wd.length === 1 && /[a-z]/.test(wd)))) continue;
        const s = line.slice(a, i + 1 + (line[i + 1] !== " ")).trim();
        if (s) o.push(s);
        a = i + 1 + (line[i + 1] !== " ");
      }
    }
    const s = line.slice(a).trim();
    if (s && o.length < 20000) o.push(s);
  }
  return o;
}
function makeText(t, name) {
  const full = t.length,
    cutAt = 1e6,
    body = full > cutAt ? t.slice(0, cutAt) : t,
    S = split(body.replace(/^\uFEFF/, "")),
    df = new Map(),
    toks = S.map((s) => {
      const x = (
        s
          .slice(0, 2000)
          .toLowerCase()
          .match(/[\p{L}\p{N}]+(?:[.,:]\p{N}+)*/gu) || []
      ).map(stem);
      for (const k of new Set(x)) df.set(k, (df.get(k) || 0) + 1);
      return x;
    });
  return {
    kind: "text",
    name,
    S,
    toks,
    df,
    body,
    clipped: full > cutAt,
    count: (body.match(/[\p{L}\p{N}]+(?:['’.,:-][\p{L}\p{N}]+)*/gu) || []).length,
  };
}
const MRE =
    "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?",
  DAYS = "(?:mon|tues|wednes|thurs|fri|satur|sun)days?";
const KIND = {
  when: [
    new RegExp(
      `\\b(?:\\d{1,2}(?:st|nd|rd|th)? (?:${MRE})(?: \\d{4})?|(?:${MRE}) \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?|\\d{4}-\\d\\d-\\d\\d|${DAYS}(?: (?:morning|afternoon|evening|night)s?)?|(?:${MRE}) \\d{4}|\\d{1,2}(?::\\d\\d| ?[ap]m)|(?:19|20)\\d\\d|today|tomorrow|yesterday|midnight|noon)\\b(?: at \\d{1,2}(?::\\d\\d)?(?: ?[ap]m)?)?`,
      "i",
    ),
  ],
  much: [
    /[₹$€£] ?\d[\d,.]*\d|[₹$€£] ?\d|\b\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\b|\b\d+(?:\.\d+)?(?: ?(?:pounds|dollars|euros|rupees|percent))?\b|\d+(?:\.\d+)?%/i,
  ],
  many: [
    /\b(?:\d[\d,.]*\d|\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty)\b(?:(?: [a-z]+)? (?:minutes?|hours?|days?|weeks?|months?|years?)\b| [a-z]+)?/i,
  ],
  who: [/\b(?!The |A |An |It |We |If |In |On |At |All |No |This |That |There |Please |Old |Ask |Paint )[A-Z][a-z]+(?: [A-Z][a-z]+)*\b/],
};
function askText(D, q, prev) {
  const w = words(q),
    st = w.map(stem),
    n = D.S.length;
  if (!n) return { fail: true, text: say`This file has no readable text.` };
  const long = D.clipped ? " This covers the first million characters." : "";
  if (w.includes("words") && w.includes("many"))
    return {
      text: say`${plain(D.name)} has ${D.count.toLocaleString("en-US")} ${plain(D.count === 1 ? "word" : "words")} in ${n.toLocaleString("en-US")} ${plain(n === 1 ? "sentence or line" : "sentences or lines")}.${plain(long)}`,
      read: "Read as: count the words",
    };
  if (/\b(how long|reading time|long to read)\b/.test(w.join(" ")) && (w.includes("read") || (w.length < 6 && w.includes("this"))))
    return {
      text: say`About ${Math.max(1, Math.round(D.count / 230))} min to read, at 230 words a minute. It has ${D.count.toLocaleString("en-US")} words.`,
      read: "Read as: reading time",
    };
  if (w.includes("times") || (w[0] === "count" && w.length < 5)) {
    const skip = set(
        "how many times does do is are the word appear appears mentioned mention used use come up count of say said in it this file text note",
      ),
      k = w.filter((x) => !skip.has(x)).at(0);
    if (k) {
      const s = stem(k),
        c = D.toks.map((t) => t.filter((x) => x === s).length),
        t = c.reduce((a, b) => a + b, 0);
      return {
        text: say`${k} appears ${t === 1 ? "once" : `${t.toLocaleString("en-US")} times`}, counting close forms of the word.${plain(long)}`,
        read: `Read as: count “${cut(k, 30)}”`,
        chart:
          t && n > 1 && n <= 100
            ? {
                type: "cols",
                bare: true,
                title: "Where it appears, first line to last",
                items: c.map((v, i) => ({ l: String(i + 1), v, t: String(v), hi: v > 0 })),
              }
            : null,
      };
    }
  }
  const idf = (s) => Math.log(1 + n / (D.df.get(s) || 0.5)),
    content = st.filter((s, i) => !TW.has(w[i]) && s.length > 1);
  if (w.some((x) => /^(summary|summari[sz]e|overview|gist|main|key)$/.test(x)) || (/^what('s)?$/.test(w[0] || "") && !content.length)) {
    const deg = D.toks.map((t, i) => {
        const u = new Set(t.filter((x) => !TW.has(x) && x.length > 2));
        let s = 0;
        for (const x of u) if ((D.df.get(x) || 0) > 1) s += Math.log(1 + D.df.get(x));
        return {
          i,
          s:
            u.size < 4
              ? 0
              : s / Math.sqrt(u.size) + (/\d/.test(D.S[i]) ? 0.4 : 0) - (/^(he|she|it|they|this|that|these|we) /i.test(D.S[i]) ? 0.6 : 0),
        };
      }),
      top = deg
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .filter((x) => x.s)
        .sort((a, b) => a.i - b.i);
    if (!top.length) return { text: say`The file starts: ${{ q: cut(D.S[0], 300) }}`, read: "Read as: summary" };
    return {
      text: say`These ${top.length} sentences share the most words with the rest of the file.${top.map((x) => ({ q: cut(D.S[x.i], 300) }))}`,
      read: "Read as: pick the main sentences",
    };
  }
  const cue = CUE.has(w[0]) && !(w[0] === "what" && w[1] !== "about"),
    fol = prev && (cue || w.some((x) => ["it", "they", "that", "there", "them", "he", "she", "his", "her"].includes(x)) || !content.length),
    kind =
      w.includes("when") || w.includes("date") || w.includes("day") || (w.includes("what") && w.includes("time"))
        ? "when"
        : w.includes("who") || w.includes("whose")
          ? "who"
          : w.includes("much") || w.some((x) => /^(cost|price|total|amount)$/.test(x))
            ? "much"
            : w.includes("many") || (w[0] === "how" && w[1] === "long")
              ? "many"
              : fol && !content.length
                ? prev.kind
                : null;
  const terms = new Map();
  for (const s of content) terms.set(s, 1);
  if (fol) for (const s of prev.terms) if (!terms.has(s)) terms.set(s, 0.75);
  if (!terms.size) return { fail: true, text: say`I match the words in your question to the file, so I need one to look for.` };
  const seen = (s) => D.df.has(s),
    alt = (s) => TS.find((g) => g.includes(s))?.filter(seen) || [],
    close = new Map();
  for (const s of terms.keys())
    if (!seen(s) && !alt(s).length && s.length > 4) {
      let k = 0;
      for (const x of D.df.keys()) {
        if (k++ > 8000) break;
        if (near(s, x)) {
          close.set(s, x);
          break;
        }
      }
    }
  let tot = 0;
  for (const [s, k] of terms) {
    const a = seen(s) ? s : alt(s)[0] || close.get(s);
    tot += k * (a ? idf(a) : k < 1 ? 0 : 3.2);
  }
  const score = D.toks.map((t, i) => {
    const u = new Set(t);
    let s = 0;
    for (const [x, k] of terms) {
      if (u.has(x)) s += k * idf(x);
      else if (close.has(x) && u.has(close.get(x))) s += k * idf(close.get(x)) * 0.9;
      else {
        const a = alt(x).find((y) => u.has(y));
        if (a) s += k * idf(a) * 0.7;
      }
    }
    s /= tot || 1;
    if (s > 0.15 && kind && KIND[kind][0].test(D.S[i].slice(0, 600))) s += 0.22;
    return s;
  });
  const best = score.reduce((b, s, i) => (s > score[b] ? i : b), 0),
    miss = [...terms].filter(([s, k]) => k === 1 && !seen(s) && !alt(s).length && !close.has(s)).map((x) => x[0]);
  if (score[best] < 0.34)
    return {
      fail: true,
      text: miss.length
        ? say`I can’t find anything about ${cut(w.find((x) => stem(x) === miss[0]) || miss[0], 40)} in this file.`
        : say`No sentence matches that well enough to answer from.`,
    };
  const s = D.S[best],
    m = kind && KIND[kind][0].exec(s.slice(0, 600)),
    second = score.reduce(
      (b, x, i) => (i !== best && D.S[i] !== s && x > 0.55 && x > score[best] * 0.82 && (b < 0 || x > score[b]) ? i : b),
      -1,
    );
  const chartS =
    n > 2 && n <= 100
      ? {
          type: "cols",
          bare: true,
          title: "How well each sentence matches",
          items: score.map((v, i) => ({
            l: String(i + 1),
            v: Math.round(v * 100),
            t: `${Math.min(100, Math.round(v * 100))}`,
            hi: i === best,
          })),
        }
      : null;
  return {
    text: [
      ...(m
        ? say`${cap(m[0].trim().replace(/[.,]$/, ""))}. The file says: `
        : kind
          ? say`This is the closest sentence, though I can’t pick out the exact answer: `
          : say`The file says: `),
      { q: cut(s, 500) },
      ...(second >= 0 ? ["It also says: ", { q: cut(D.S[second], 300) }] : []),
    ],
    chart: chartS,
    read: `${fol && prev ? "Read with your last question as" : "Read as"}: find ${[...terms.keys()].slice(0, 6).join(", ")}`,
    ctx: { terms: [...new Set([...content, ...(fol ? prev.terms : D.toks[best].filter((x) => terms.has(x)))])].slice(0, 6), kind },
  };
}

/* ---------- pictures: only what can be measured ---------- */
const PLACE = [
  ["top left", 0],
  ["top right", 2],
  ["bottom left", 6],
  ["bottom right", 8],
  ["top", 1],
  ["bottom", 7],
  ["left", 3],
  ["right", 5],
  ["middle", 4],
  ["centre", 4],
  ["center", 4],
];
const COL = ["black", "white", "grey", "red", "orange", "brown", "yellow", "green", "teal", "blue", "navy", "purple", "pink", "cream"];
export function nameColour(r, g, b) {
  const M = Math.max(r, g, b),
    m = Math.min(r, g, b),
    c = M - m,
    l = (M + m) / 510;
  let h = c ? (M === r ? ((g - b) / c + 6) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60 : 0;
  const s = c / 255;
  if (l < 0.1 && s < 0.2) return "black";
  if (s < 0.1) return l > 0.9 ? "white" : l < 0.16 ? "black" : "grey";
  if (h >= 25 && h < 70 && l > 0.84) return "cream";
  if (h < 14 || h >= 345) return l > 0.75 ? "pink" : "red";
  if (h < 45) return l < 0.4 || (s < 0.35 && l < 0.7) ? "brown" : "orange";
  if (h < 70) return l < 0.3 ? "brown" : "yellow";
  if (h < 160) return "green";
  if (h < 192) return "teal";
  if (h < 256) return l < 0.27 ? "navy" : "blue";
  if (h < 292) return "purple";
  return "pink";
}
// px: RGBA bytes of a small copy of the picture, w by h.
export function measure(px, w, h) {
  const m = new Map(),
    cells = Array.from({ length: 9 }, () => ({ n: 0, r: 0, g: 0, b: 0, m: new Map() }));
  let lum = 0,
    clear = 0,
    n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] < 128) {
        clear++;
        continue;
      }
      const r = px[i],
        g = px[i + 1],
        b = px[i + 2],
        k = nameColour(r, g, b),
        c = cells[Math.min(2, ((y * 3) / h) | 0) * 3 + Math.min(2, ((x * 3) / w) | 0)];
      let o = m.get(k);
      if (!o) m.set(k, (o = { k, n: 0, r: 0, g: 0, b: 0 }));
      o.n++;
      o.r += r;
      o.g += g;
      o.b += b;
      c.n++;
      c.r += r;
      c.g += g;
      c.b += b;
      c.m.set(k, (c.m.get(k) || 0) + 1);
      lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      n++;
    }
  const hex = (o) =>
    "#" +
    [o.r, o.g, o.b]
      .map((v) =>
        Math.round(v / o.n)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  return {
    colours: [...m.values()].sort((a, b) => b.n - a.n).map((o) => ({ k: o.k, p: (o.n / n) * 100, hex: hex(o) })),
    cells: cells.map((c) =>
      c.n
        ? { hex: hex(c), k: [...c.m].sort((a, b) => b[1] - a[1])[0][0], l: (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / c.n / 2.55 }
        : null,
    ),
    light: n ? lum / n / 2.55 : 0,
    clear: (clear / (w * h)) * 100,
  };
}
const kb = (b) =>
  b < 1024 ? `${b} bytes` : b < 1048576 ? `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB` : `${(b / 1048576).toFixed(1)} MB`;
export { kb };
function askImage(I, q, prev) {
  const w = words(q),
    t = ` ${w.join(" ")} `,
    has = (s) => w.some((x) => set(s).has(x)),
    sw = (L) => ({
      type: "swatch",
      title: "Share of the picture",
      items: L.map((c) => ({ l: c.k, v: c.p, t: pct(c.p), hex: c.hex, hi: true })),
    });
  if (!I.m) return { fail: true, text: say`This picture could not be opened here, so there is nothing to measure.` };
  const place = PLACE.find(([p]) => t.includes(` ${p} `)),
    col = COL.find((c) => w.includes(c) || (c === "grey" && w.includes("gray"))),
    fol = prev && (CUE.has(w[0]) || w.length < 4),
    g = (a, b) => {
      while (b) [a, b] = [b, a % b];
      return a;
    };
  if (col && !has("brightest darkest")) {
    const c = I.m.colours.find((x) => x.k === col);
    return {
      text: c
        ? say`${c.p < 0.1 ? "Under 0.1%" : pct(c.p)} of the picture is ${plain(col)}. Its average shade is ${c.hex}.`
        : say`None of it. I found no ${col} here.`,
      chart: sw(I.m.colours.slice(0, 6).map((x) => x)),
      read: `Read as: measure ${col}`,
      ctx: { op: "col" },
    };
  }
  if (has("brightest lightest darkest")) {
    const dk = w.includes("darkest"),
      L = I.m.cells
        .map((c, i) => ({ c, i }))
        .filter((x) => x.c)
        .sort((a, b) => (dk ? a.c.l - b.c.l : b.c.l - a.c.l))[0],
      nm = ["top left", "top middle", "top right", "middle left", "centre", "middle right", "bottom left", "bottom middle", "bottom right"][
        L.i
      ];
    return {
      text: say`The ${plain(dk ? "darkest" : "brightest")} part is the ${nm}, at ${pct(L.c.l)} brightness. The whole picture averages ${pct(I.m.light)}.`,
      read: "Read as: compare nine parts of the picture",
      ctx: { op: "place" },
    };
  }
  if (place && (has("colour color colours colors shade") || fol)) {
    const c = I.m.cells[place[1]];
    return c
      ? {
          text: say`The ${plain(place[0])} is mostly ${c.k}, with an average shade of ${c.hex}.`,
          chart: { type: "swatch", title: "Average shade there", items: [{ l: c.k, v: 100, t: c.hex, hex: c.hex }] },
          read: `Read as: colour at the ${place[0]}`,
          ctx: { op: "place" },
        }
      : { fail: true, text: say`That part of the picture is see-through.` };
  }
  if (has("colour color colours colors palette shade shades")) {
    const L = I.m.colours.filter((c) => c.p >= 1).slice(0, 6);
    return {
      text: say`The main colour is ${L[0].k}, covering ${pct(L[0].p)}.${plain(L.length > 1 ? ` Then ${join(L.slice(1, 4).map((c) => `${c.k} at ${pct(c.p)}`))}.` : "")}`,
      chart: sw(L),
      read: "Read as: main colours",
      ctx: { op: "col" },
    };
  }
  if (has("dark bright light brightness dim"))
    return {
      text: say`Its average brightness is ${pct(I.m.light)}, so it is ${plain(I.m.light < 35 ? "dark" : I.m.light < 65 ? "in the middle" : "bright")}.`,
      read: "Read as: average brightness",
      ctx: { op: "place" },
    };
  if (has("transparent transparency"))
    return { text: say`${I.m.clear < 0.05 ? "None" : pct(I.m.clear)} of the picture is see-through.`, read: "Read as: see-through area" };
  if (/ (file size|how heavy|kb|mb) /.test(t) || (has("file") && has("big large size")))
    return { text: say`The file is ${kb(I.size)}, stored as ${I.type.slice(6).toUpperCase()}.`, read: "Read as: file size" };
  if (
    has(
      "size big large dimensions dimension resolution wide width tall height pixels pixel shape orientation portrait landscape square ratio megapixels",
    )
  ) {
    const d = g(I.w, I.h),
      a = I.w / d,
      b = I.h / d;
    return {
      text: say`It is ${`${I.w.toLocaleString("en-US")} by ${I.h.toLocaleString("en-US")}`} pixels, or ${+((I.w * I.h) / 1e6).toFixed(2)} megapixels. That is ${plain(I.w > I.h ? "landscape" : I.w < I.h ? "portrait" : "square")}${plain(a < 40 && b < 40 && a !== b ? `, ${a} to ${b}` : "")}. The file is ${kb(I.size)}.`,
      read: "Read as: size",
    };
  }
  return {
    fail: true,
    text: say`I can measure a picture, but I can’t tell what it shows. The AI model in the real app can. Here, ask me about its colours, size or brightness.`,
  };
}

/* ---------- one door for all kinds ---------- */
export function open(p, img) {
  if (p.kind === "table") {
    const [h = [], ...b] = p.rows;
    return {
      kind: "table",
      name: p.name,
      cut: p.cut,
      T: makeTable(
        p.name,
        h,
        (p.cut ? b.slice(0, 100) : b).filter((r) => r.some((x) => x.trim())),
      ),
    };
  }
  if (p.kind === "json") return makeJson(p.value, p.name);
  if (p.kind === "text") return makeText(p.body, p.name);
  if (p.kind === "image") return { kind: "image", name: p.name, size: p.size, type: p.type, ...img };
  return { kind: p.kind, name: p.name, error: p.error, note: p.note };
}
export function ask(S, q, prev) {
  let r;
  q = String(q).slice(0, 300);
  if (!S) r = { fail: true, text: say`There is no file in this chat yet. Pick an example or open your own file, then ask about it.` };
  else if (/^\s*(hi|hello|hey|help|thanks|thank you|good (morning|evening))\b[\s!.]*$/i.test(q))
    r = { text: say`Hello. Ask me about ${S.name}, or pick a question below.` };
  else if (S.kind === "bad")
    r = { fail: true, text: say`The server could not read this file, so there is nothing to answer from. It says: ${S.error}` };
  else if (S.kind === "unread") r = { fail: true, text: say`${plain(S.note)}` };
  else
    r =
      S.kind === "table"
        ? askTable(S.T, q, prev)
        : S.kind === "json"
          ? askJson(S, q, prev)
          : S.kind === "text"
            ? askText(S, q, prev)
            : askImage(S, q, prev);
  if (S?.cut && !r.fail) r.text = [...r.text, " This covers the first 100 rows, because the server sends no more than that."];
  r.ctx = r.ctx ?? prev ?? null;
  r.said = r.text
    .map((x) => (x.q ? `“${x.q}” ` : textOf([x])))
    .join("")
    .trim();
  return r;
}
export function suggest(S, ctx, asked = []) {
  if (!S || S.kind === "bad" || S.kind === "unread") return [];
  let o;
  if (S.kind === "table") o = tableAsks(S.T, ctx);
  else if (S.kind === "json") {
    const T = S.tables[0],
      l = S.leaves.find((x) => x.last.length && x.path.length > 1) || S.leaves[0];
    o = T ? [...(ctx?.table === T ? tableAsks(T, ctx.q).slice(0, 1) : []), `How many ${T.name}?`, ...tableAsks(T, null).slice(0, 2)] : [];
    if (l)
      o.push(
        `What is the ${
          l.last.length
            ? words(
                String(l.path.at(-1))
                  .replace(/([a-z])([A-Z])/g, "$1 $2")
                  .replace(/[_-]/g, " "),
              ).join(" ")
            : l.path.at(-1)
        }?`,
      );
    o.push("What is in this file?");
  } else if (S.kind === "image")
    o = [
      ...(ctx?.op === "place" ? ["and the bottom right?"] : []),
      "What are the main colours?",
      "How much of it is orange?",
      "Where is the brightest part?",
      "How big is it?",
      "What does it show?",
    ];
  else {
    const top = [...S.df].filter(([k, n]) => n > 1 && k.length > 4 && !TW.has(k) && !/\d/.test(k)).sort((a, b) => b[1] - a[1])[0]?.[0];
    o = [
      ...(ctx?.terms?.includes("deposit") && S.ask ? ["and when was it paid?"] : []),
      ...(S.ask || []),
      "What are the main points?",
      ...(top ? [`How many times does ${top} appear?`] : []),
      "How many words?",
    ];
  }
  return [...new Set(o)].filter((x) => !asked.includes(x) && x.length < 70).slice(0, 3);
}
export { chars };
