// Pictures, charts, tables and the clock, shared by the demo and its Overview loop.
import { measure } from "./cha-engine.js";
import { draw } from "./cha-data.js";

// Every class gets a k- prefix, so nothing on the page can restyle the demo.
const K = (c) =>
    c
      .split(" ")
      .filter(Boolean)
      .map((x) => "k-" + x)
      .join(" "),
  E = (t, c, x) => {
    const e = document.createElement(t);
    if (c) e.className = K(c);
    if (x != null) e.textContent = x;
    return e;
  },
  N = (n) => n.toLocaleString("en-US"),
  MODEL_LINE = "Answers come from code in this page. The real app sends the same text to an AI model.";
const add = (p, ...k) => {
    p.append(...k.filter(Boolean));
    return p;
  },
  btn = (c, x, f) => {
    const b = E("button", c, x);
    b.type = "button";
    b.onclick = f;
    return b;
  };

// One clock for every timed thing. It stops when the demo is off screen or the tab is hidden, and when nothing is waiting.
function clock(el, flat) {
  let q = [],
    t = 0,
    last = 0,
    raf = 0,
    vis = false;
  const kick = () => {
    if (!raf && vis && !document.hidden && q.length) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };
  const tick = (now) => {
    raf = 0;
    t += Math.min(80, now - last);
    last = now;
    const due = q.filter((x) => x.at <= t).sort((a, b) => a.at - b.at);
    q = q.filter((x) => x.at > t);
    due.forEach((x) => {
      if (!x.off) x.f();
    });
    if (q.length && vis && !document.hidden) raf = requestAnimationFrame(tick);
  };
  new IntersectionObserver((e) => {
    vis = e.at(-1).isIntersecting;
    if (!vis && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    kick();
  }).observe(el);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else kick();
  });
  return {
    after(ms, f) {
      if (flat) {
        f();
        return () => {};
      }
      const x = { at: t + ms, f };
      q.push(x);
      kick();
      return () => {
        x.off = true;
        q = q.filter((y) => y !== x);
      };
    },
  };
}

/* ---------- pictures ---------- */
function headSize(b) {
  // width and height from the file header, so a huge picture is never unpacked
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength),
    L = b.length;
  if (L < 30) return null;
  if (v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  if (v.getUint32(0) === 0x47494638) return [v.getUint16(6, true), v.getUint16(8, true)];
  if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
    const k = v.getUint32(12);
    if (k === 0x56503858) return [1 + (v.getUint32(24, true) & 0xffffff), 1 + ((v.getUint32(26, true) >>> 8) & 0xffffff)];
    if (k === 0x5650384c) {
      const x = v.getUint32(21, true);
      return [1 + (x & 0x3fff), 1 + ((x >>> 14) & 0x3fff)];
    }
    return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
  }
  if (v.getUint16(0) === 0xffd8)
    for (let i = 2; i + 9 < L && b[i] === 0xff;) {
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
      i += 2 + v.getUint16(i + 2);
    }
  return null;
}
function shrink(src, w, h) {
  const k = Math.min(1, 160 / Math.max(w, h)),
    c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, c.width, c.height);
  return { m: measure(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height), thumb: c, w, h };
}
async function readImage(bytes, type) {
  const s = headSize(bytes);
  if (!s || s[0] * s[1] > 6e7) return {};
  try {
    const b = await createImageBitmap(new Blob([bytes], { type })),
      r = shrink(b, b.width, b.height);
    b.close();
    return r;
  } catch {
    return {};
  }
}
const picture = () => {
  const c = document.createElement("canvas");
  draw(c.getContext("2d"));
  return c;
};
async function exampleBytes(f) {
  if (!f.draw) return new TextEncoder().encode(f.text);
  const b = await new Promise((r) => picture().toBlob(r, "image/png"));
  return new Uint8Array(await b.arrayBuffer());
}

/* ---------- parts of a reply ---------- */
function drawChart(c) {
  const f = E("figure", "cht " + c.type),
    t = E("figcaption", "", c.title),
    max = Math.max(...c.items.map((i) => i.v), 1e-9),
    g = E("div", "pl");
  g.setAttribute("role", "img");
  g.setAttribute(
    "aria-label",
    `${c.title}. ${c.items
      .slice(0, 14)
      .map((i) => `${i.l}: ${i.t}`)
      .join(", ")}`,
  );
  if (c.type === "cols") {
    const n = c.items.length,
      top = c.items.reduce((a, b) => (b.v > a.v ? b : a)),
      lab = c.items.filter((i) => i.hi).length > 3 ? null : c.items.find((i) => i.hi) || top;
    if (n > 40) f.classList.add("k-many");
    c.items.forEach((i, k) => {
      const d = E("div", i.hi ? "hi" : ""),
        s = E("i");
      s.style.height = `${Math.max(1.5, (i.v / max) * 100)}%`;
      if (i === lab && !c.bare) {
        const b = E("b", k < n * 0.1 ? "l" : k >= n * 0.9 ? "r" : "", i.t);
        b.style.bottom = s.style.height;
        add(d, b);
      }
      add(d, s);
      d.onpointerenter = () => {
        t.textContent = `${i.l}: ${i.t}`;
      };
      add(g, d);
    });
    g.onpointerleave = () => {
      t.textContent = c.title;
    };
    add(f, t, g);
    if (!c.bare) {
      const x = E("div", "ax");
      const st = n <= 12 ? 1 : Math.ceil(n / 6);
      x.style.setProperty("--n", n);
      x.setAttribute("aria-hidden", "true");
      c.items.forEach((i, k) => {
        const l = i.l.length > 3 && /^[A-Z][a-z]+( \d{4})?$/.test(i.l) ? i.l.slice(0, 3) : i.l,
          s = E("span", k % st ? "no" : k % 3 ? "alt" : "", l);
        add(x, s);
      });
      if (n > 12) x.classList.add("k-sp");
      add(f, x);
    }
    return f;
  }
  c.items.forEach((i) => {
    const d = E("div", i.hi ? "hi" : ""),
      s = E("i"),
      b = E("em");
    s.style.width = `${Math.max(0.6, (i.v / max) * 100)}%`;
    if (i.hex) {
      s.style.background = i.hex;
    }
    add(b, s);
    add(d, E("span", "", i.l), b, E("strong", "", i.t));
    d.title = `${i.l}: ${i.t}`;
    add(g, d);
  });
  add(f, t, g);
  if (c.more) add(f, E("div", "more", `${c.more} more not drawn`));
  return f;
}
function drawTable(t) {
  const w = E("div", "tb"),
    T = E("table"),
    h = E("tr");
  w.tabIndex = 0;
  w.setAttribute("role", "region");
  w.setAttribute("aria-label", "Numbers as a table");
  t.head.forEach((x) => {
    const c = E("th", "", x);
    c.scope = "col";
    add(h, c);
  });
  add(T, h);
  t.rows.forEach((r) => {
    const tr = E("tr");
    r.forEach((x) => add(tr, E("td", "", x)));
    add(T, tr);
  });
  add(w, T);
  return w;
}
// Split a reply into small pieces, the way a stream delivers it.
const pieces = (r) => {
  const o = [];
  r.text.forEach((s, k) => {
    const t = typeof s === "string" ? s : (s.b ?? s.p ?? s.q),
      w = t.match(/\s*\S+\s*/g) || (t ? [t] : []),
      kind = typeof s === "string" || s.p != null ? "" : s.b != null ? "b" : "q";
    for (let i = 0; i < w.length; i += 2) o.push({ k, kind, t: w.slice(i, i + 2).join("") });
  });
  return o;
};
function writer(el) {
  let k = -1,
    e = null;
  return (p) => {
    if (p.k !== k) {
      k = p.k;
      e = p.kind === "q" ? E("blockquote") : p.kind === "b" ? E("b") : E("span");
      el.append(e);
    }
    e.append(p.t);
  };
}
const plottable = (r) => r.chart && r.chart.items.length && !r.chart.items.some((i) => i.v < 0);

export {
  K,
  E,
  N,
  MODEL_LINE,
  add,
  btn,
  clock,
  headSize,
  shrink,
  readImage,
  picture,
  exampleBytes,
  drawChart,
  drawTable,
  pieces,
  writer,
  plottable,
};
