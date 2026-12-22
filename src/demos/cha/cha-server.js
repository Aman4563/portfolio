// A port of the chatbot's own server code (Server/main.py and Server/model.py) and the upload rule in its chat window
// (client/Component/Chat.tsx). Checked against the Python with the same files: the text comes out identical.
const MB = 1024 * 1024,
  DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const SERVER_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/tiff",
  "text/plain",
  "text/csv",
  "text/markdown",
  "text/xml",
  "application/json",
  "application/xml",
  "application/pdf",
  "application/msword",
  DOCX,
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/x-python",
  "application/javascript",
  "text/html",
  "text/css",
];
const WINDOW_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/json",
  "application/pdf",
  "application/msword",
  DOCX,
];
export const SYSTEM = `You are an AI assistant with advanced document analysis and vision capabilities. \nWhen analyzing documents:\n- Provide detailed summaries and insights\n- Extract key information, data, and patterns\n- Answer questions about document content accurately\n- For images, describe what you see in detail\n- For data files (CSV, JSON), provide statistical insights when relevant\n- Always be thorough but concise in your analysis`;

// The server's upload route first, then the chat window's narrower list. `by` says whose words the message is.
// Note: in the app today the window sends files straight to /chat, so its own check is the one a user meets.
export function check({ name, type, size }) {
  const mime = type || "application/octet-stream",
    img = mime.startsWith("image/"),
    max = img ? 10 : 50,
    no = (text, by = "Server") => ({ ok: false, text, by });
  if (size > max * MB) return no(`File too large. Maximum size is ${max}MB.`);
  if (!SERVER_TYPES.includes(mime)) return no(`Unsupported file type: ${mime}`);
  if ([".exe", ".bat", ".cmd", ".scr", ".vbs"].some((x) => name.toLowerCase().includes(x))) return no("Executable files are not allowed");
  if (size > 10 * MB) return no(`File ${name} is too large. Maximum size is 10MB.`, "Chat window");
  if (!WINDOW_TYPES.includes(mime)) return no(`File type ${mime} is not supported.`, "Chat window");
  return { ok: true, max: 10 };
}

// Python counts characters by code point.
export const chars = (s) => {
  let n = s.length;
  for (let i = 0; i < s.length - 1; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) {
        n--;
        i++;
      }
    }
  }
  return n;
};
const pySpace = (c) =>
  (c >= 9 && c <= 13) ||
  (c >= 28 && c <= 32) ||
  c === 0x85 ||
  c === 0xa0 ||
  c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 ||
  c === 0x2029 ||
  c === 0x202f ||
  c === 0x205f ||
  c === 0x3000;
export const strip = (s) => {
  let a = 0,
    b = s.length;
  while (a < b && pySpace(s.charCodeAt(a))) a++;
  while (b > a && pySpace(s.charCodeAt(b - 1))) b--;
  return s.slice(a, b);
};

// bytes.decode('utf-8'), with Python's wording when it fails.
export function utf8(b) {
  const hex = (x) => "0x" + x.toString(16).padStart(2, "0");
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(b);
  } catch {
    /* find out where */
  }
  const N = b.length;
  let i = 0;
  const bad = (n, why) => {
    throw new Error(
      n === 1
        ? `'utf-8' codec can't decode byte ${hex(b[i])} in position ${i}: ${why}`
        : `'utf-8' codec can't decode bytes in position ${i}-${i + n - 1}: ${why}`,
    );
  };
  while (i < N) {
    const c = b[i];
    if (c < 0x80) {
      i++;
      continue;
    }
    const need = c >= 0xc2 && c <= 0xdf ? 1 : c >= 0xe0 && c <= 0xef ? 2 : c >= 0xf0 && c <= 0xf4 ? 3 : 0;
    if (!need) bad(1, "invalid start byte");
    for (let k = 1; k <= need; k++) {
      if (i + k >= N) bad(N - i, "unexpected end of data");
      const x = b[i + k],
        lo = k === 1 ? ({ 0xe0: 0xa0, 0xf0: 0x90 }[c] ?? 0x80) : 0x80,
        hi = k === 1 ? ({ 0xed: 0x9f, 0xf4: 0x8f }[c] ?? 0xbf) : 0xbf;
      if (x < lo || x > hi) bad(k, "invalid continuation byte");
    }
    i += need + 1;
  }
  throw new Error("This text could not be decoded.");
}

// csv.reader with its default settings, stopping where the server stops.
export function csvRows(s, max = 101) {
  const out = [],
    N = s.length,
    LIMIT = 131072;
  let i = 0;
  while (i < N && out.length < max) {
    const row = [];
    let f = "",
      st = 0,
      end = false; // 0 record start, 1 field start, 2 in field, 3 quoted, 4 quote inside quoted, 5 after \r
    const put = (c) => {
        if (f.length >= LIMIT) throw new Error("field larger than field limit (131072)");
        f += c;
      },
      save = () => {
        row.push(f);
        f = "";
      };
    while (!end) {
      const c = i < N ? s[i++] : null,
        nl = c === null || c === "\n";
      if (c === null && st === 3) {
        save();
        break;
      }
      switch (st) {
        case 0:
          if (nl) {
            end = true;
            break;
          }
          if (c === "\r") {
            st = 5;
            break;
          } // falls through
        case 1:
          if (c === null) {
            save();
            end = true;
          } else if (c === "\n") {
            save();
            end = true;
          } else if (c === "\r") {
            save();
            st = 5;
          } else if (c === '"') st = 3;
          else if (c === ",") {
            save();
            st = 1;
          } else {
            put(c);
            st = 2;
          }
          break;
        case 2:
          if (nl) {
            save();
            end = true;
          } else if (c === "\r") {
            save();
            st = 5;
          } else if (c === ",") {
            save();
            st = 1;
          } else put(c);
          break;
        case 3:
          if (c === '"') st = 4;
          else put(c);
          break;
        case 4:
          if (c === '"') {
            put(c);
            st = 3;
          } else if (nl) {
            save();
            end = true;
          } else if (c === "\r") {
            save();
            st = 5;
          } else if (c === ",") {
            save();
            st = 1;
          } else {
            put(c);
            st = 2;
          }
          break;
        case 5:
          if (nl) end = true;
          else if (c !== "\r") throw new Error("new-line character seen in unquoted field - do you need to open the file with newline=''?");
      }
    }
    out.push(row);
  }
  return { rows: out, cut: out.length > 100, more: i < N };
}
export function csvText(rows) {
  let o = "CSV Data:\n";
  rows.forEach((r, k) => {
    const n = k + 1,
      j = r.join(" | ");
    o += n === 1 ? `Headers: ${j}\n${"-".repeat(50)}\n` : `Row ${n - 1}: ${j}\n`;
    if (n > 100) o += "\n... (showing first 100 rows, total rows may be more)\n";
  });
  return o;
}

// json.loads and json.dumps(indent=2, ensure_ascii=False). Objects become Maps so key order and odd keys are safe.
export class Num {
  constructor(t, v) {
    this.t = t;
    this.v = v;
  }
}
class Bad extends Error {}
const pyFloat = (v) => {
  if (Number.isNaN(v)) return "NaN";
  if (!Number.isFinite(v)) return v < 0 ? "-Infinity" : "Infinity";
  if (v === 0) return Object.is(v, -0) ? "-0.0" : "0.0";
  let [m, e] = Math.abs(v).toExponential().split("e");
  e = +e;
  const d = m.replace(".", ""),
    g = v < 0 ? "-" : "";
  if (e < -4 || e >= 16)
    return `${g}${d[0]}${d.length > 1 ? "." + d.slice(1) : ""}e${e < 0 ? "-" : "+"}${String(Math.abs(e)).padStart(2, "0")}`;
  return (
    g +
    (e < 0
      ? "0." + "0".repeat(-e - 1) + d
      : d.length <= e + 1
        ? d + "0".repeat(e + 1 - d.length) + ".0"
        : d.slice(0, e + 1) + "." + d.slice(e + 1))
  );
};
export function loads(s) {
  const fail = (m, p) => {
    let line = 1,
      last = -1;
    for (let i = s.indexOf("\n"); i >= 0 && i < p; i = s.indexOf("\n", i + 1)) {
      line++;
      last = i;
    }
    const at = chars(s.slice(0, p));
    throw new Bad(`${m}: line ${line} column ${chars(s.slice(last + 1, p)) + 1} (char ${at})`);
  };
  const ws = (i) => {
      for (let c; (c = s.charCodeAt(i)) === 32 || c === 10 || c === 13 || c === 9;) i++;
      return i;
    },
    dig = (i) => {
      const c = s.charCodeAt(i);
      return c >= 48 && c <= 57;
    };
  if (s.startsWith("\uFEFF")) fail("Unexpected UTF-8 BOM (decode using utf-8-sig)", 0);
  const ESC = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
  function str(i) {
    // i is just after the opening quote
    const begin = i - 1;
    let o = "",
      a = i;
    for (;;) {
      const c = s.charCodeAt(i);
      if (Number.isNaN(c)) fail("Unterminated string starting at", begin);
      if (c === 34) return [o + s.slice(a, i), i + 1];
      if (c < 32) fail("Invalid control character at", i);
      if (c !== 92) {
        i++;
        continue;
      }
      o += s.slice(a, i);
      const e = s[i + 1];
      if (e === undefined) fail("Unterminated string starting at", begin);
      if (e !== "u") {
        if (!Object.hasOwn(ESC, e)) fail("Invalid \\escape", i);
        o += ESC[e];
        i += 2;
      } else {
        const h = s.slice(i + 2, i + 6);
        if (i + 6 >= s.length || !/^[0-9a-fA-F]{4}$/.test(h)) fail("Invalid \\uXXXX escape", i + 1);
        o += String.fromCharCode(parseInt(h, 16));
        i += 6;
      }
      a = i;
    }
  }
  function num(i) {
    const a = i;
    if (s[i] === "-") i++;
    if (s[i] === "0") i++;
    else if (dig(i)) while (dig(i)) i++;
    else return null;
    let fl = false;
    if (s[i] === "." && dig(i + 1)) {
      fl = true;
      i++;
      while (dig(i)) i++;
    }
    if (s[i] === "e" || s[i] === "E") {
      let j = i + 1;
      if (s[j] === "-" || s[j] === "+") j++;
      if (dig(j)) {
        fl = true;
        i = j;
        while (dig(i)) i++;
      }
    }
    const t = s.slice(a, i);
    if (!fl && i - a < 16 && t !== "-0") return [new Num(t, +t), i];
    const n = t.length - (t[0] === "-");
    if (!fl && n > 4300)
      throw new Error(
        `Exceeds the limit (4300 digits) for integer string conversion: value has ${n} digits; use sys.set_int_max_str_digits() to increase the limit`,
      );
    return [new Num(fl ? pyFloat(+t) : t === "-0" ? "0" : t, +t), i];
  }
  function val(i, d) {
    const c = s[i];
    if ((c === "{" || c === "[") && d > 900) throw new Error("This file is nested too deeply to read here.");
    if (c === '"') return str(i + 1);
    if (c === "{") {
      const m = new Map();
      i = ws(i + 1);
      if (s[i] === "}") return [m, i + 1];
      for (;;) {
        if (s[i] !== '"') fail("Expecting property name enclosed in double quotes", i);
        let k, v;
        [k, i] = str(i + 1);
        i = ws(i);
        if (s[i] !== ":") fail("Expecting ':' delimiter", i);
        [v, i] = val(ws(i + 1), d + 1);
        m.set(k, v);
        i = ws(i);
        if (s[i] === "}") return [m, i + 1];
        if (s[i] !== ",") fail("Expecting ',' delimiter", i);
        i = ws(i + 1);
      }
    }
    if (c === "[") {
      const a = [];
      i = ws(i + 1);
      if (s[i] === "]") return [a, i + 1];
      for (;;) {
        let v;
        [v, i] = val(i, d + 1);
        a.push(v);
        i = ws(i);
        if (s[i] === "]") return [a, i + 1];
        if (s[i] !== ",") fail("Expecting ',' delimiter", i);
        i = ws(i + 1);
      }
    }
    if (dig(i) || (c === "-" && s[i + 1] !== "I")) return num(i) || fail("Expecting value", i);
    for (const [w, v] of [
      ["null", null],
      ["true", true],
      ["false", false],
      ["NaN", new Num("NaN", NaN)],
      ["Infinity", new Num("Infinity", Infinity)],
      ["-Infinity", new Num("-Infinity", -Infinity)],
    ])
      if (s.startsWith(w, i)) return [v, i + w.length];
    return num(i) || fail("Expecting value", i);
  }
  const [v, e] = val(ws(0), 0),
    z = ws(e);
  if (z !== s.length) fail("Extra data", z);
  return v;
}
const Q = { '"': '\\"', "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\f": "\\f", "\b": "\\b" };
// eslint-disable-next-line no-control-regex
const RAW = /["\\\u0000-\u001f]/,
  quote = (s) =>
    !RAW.test(s)
      ? '"' + s + '"'
      : '"' + s.replace(/["\\\u0000-\u001f]/g, (c) => Q[c] || "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + '"';
export function dumps(v) {
  const o = [],
    go = (v, p) => {
      if (typeof v === "string") o.push(quote(v));
      else if (v === null) o.push("null");
      else if (typeof v === "boolean") o.push(String(v));
      else if (v instanceof Num) o.push(v.t);
      else if (Array.isArray(v)) {
        if (!v.length) return o.push("[]");
        o.push("[");
        v.forEach((x, i) => {
          o.push(i ? "," : "", "\n", p, "  ");
          go(x, p + "  ");
        });
        o.push("\n", p, "]");
      } else {
        if (!v.size) return o.push("{}");
        o.push("{");
        let i = 0;
        for (const [k, x] of v) {
          o.push(i++ ? "," : "", "\n", p, "  ", quote(k), ": ");
          go(x, p + "  ");
        }
        o.push("\n", p, "}");
      }
    };
  go(v, "");
  return o.join("");
}
// One event of the reply, as json.dumps writes it on the wire.
export const event = (chunk) =>
  'data: {"chunk": ' + quote(chunk).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "}";

// Word files: unzip word/document.xml, then read it the way python-docx does (paragraphs first, then tables).
async function unzip(b, want) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength),
    L = b.length;
  let e = L - 22;
  while (e >= 0 && e > L - 65558 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0 || v.getUint32(e, true) !== 0x06054b50) throw new Error("File is not a zip file");
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n--;) {
    if (p + 46 > L || v.getUint32(p, true) !== 0x02014b50) break;
    const m = v.getUint16(p + 10, true),
      cs = v.getUint32(p + 20, true),
      nl = v.getUint16(p + 28, true),
      name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)),
      h = v.getUint32(p + 42, true);
    if (name === want) {
      const at = h + 30 + v.getUint16(h + 26, true) + v.getUint16(h + 28, true),
        raw = b.subarray(at, at + cs);
      if (!m) return raw;
      const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),
        parts = [];
      let t = 0;
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        t += value.length;
        if (t > 20 * MB) {
          r.cancel();
          throw new Error("This Word file unpacks to more than 20 MB, so this page stops here.");
        }
        parts.push(value);
      }
      const o = new Uint8Array(t);
      let k = 0;
      for (const x of parts) {
        o.set(x, k);
        k += x.length;
      }
      return o;
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error(`There is no item named '${want}' in the archive`);
}
const kids = (e, n) => [...e.children].filter((c) => c.localName === n && c.namespaceURI.includes("wordprocessingml")),
  W = (e, n) => e && [...e.attributes].find((a) => a.localName === n)?.value;
const paraText = (p) => {
  let o = "";
  const run = (r) => {
    for (const c of r.children) {
      const n = c.localName;
      if (n === "t") o += c.textContent;
      else if (n === "tab" || n === "ptab") o += "\t";
      else if (n === "cr") o += "\n";
      else if (n === "noBreakHyphen") o += "-";
      else if (n === "br" && (W(c, "type") ?? "textWrapping") === "textWrapping") o += "\n";
    }
  };
  for (const c of p.children)
    if (c.localName === "r") run(c);
    else if (c.localName === "hyperlink") kids(c, "r").forEach(run);
  return o;
};
export async function docxText(b) {
  const x = new DOMParser().parseFromString(utf8(await unzip(b, "word/document.xml")), "application/xml"),
    body = x.documentElement && kids(x.documentElement, "body")[0];
  if (!body) throw new Error("no readable document body");
  let o = "";
  for (const p of kids(body, "p")) {
    const t = paraText(p);
    if (strip(t)) o += t + "\n";
  }
  for (const t of kids(body, "tbl")) {
    o += "\n--- Table ---\n";
    let up = [];
    for (const tr of kids(t, "tr")) {
      const row = [];
      for (const tc of kids(tr, "tc")) {
        const pr = kids(tc, "tcPr")[0],
          span = +W(pr && kids(pr, "gridSpan")[0], "val") || 1,
          vm = pr && kids(pr, "vMerge")[0],
          cont = vm && W(vm, "val") !== "restart",
          s = strip(kids(tc, "p").map(paraText).join("\n"));
        for (let k = 0; k < Math.min(span, 200); k++) row.push(cont && up[row.length] !== undefined ? up[row.length] : s);
      }
      o += row.join(" | ") + "\n";
      up = row;
    }
  }
  return strip(o) ? strip(o) : "Word document appears to be empty.";
}

// The server's document step: the exact text for the packet, plus what the question code needs.
export async function prepare({ name, type, bytes }) {
  const r = { name, type, size: bytes.length };
  if (type.startsWith("image/")) return { ...r, kind: "image" };
  if (type === "text/plain") {
    try {
      const t = utf8(bytes);
      return { ...r, kind: "text", body: t, text: `Text Document: ${name}\n\nContent:\n${t}` };
    } catch (e) {
      const m = `Error processing document ${name}: ${e.message}`;
      return { ...r, kind: "bad", error: m, text: m };
    }
  }
  if (type === "text/csv") {
    const h = `CSV Document: ${name}\n\n`;
    try {
      const c = csvRows(utf8(bytes));
      return { ...r, kind: "table", rows: c.rows, cut: c.cut && c.more, text: h + csvText(c.rows) };
    } catch (e) {
      const m = `Error processing CSV: ${e.message}`;
      return { ...r, kind: "bad", error: m, text: h + m };
    }
  }
  if (type === "application/json") {
    const h = `JSON Document: ${name}\n\n`;
    try {
      const v = loads(utf8(bytes));
      return { ...r, kind: "json", value: v, text: `${h}JSON Data:\n${dumps(v)}` };
    } catch (e) {
      const m = (e instanceof Bad ? "Invalid JSON format: " : "Error processing JSON: ") + e.message;
      return { ...r, kind: "bad", error: m, text: h + m };
    }
  }
  if (type === DOCX) {
    const h = `Word Document: ${name}\n\nExtracted Content:\n`;
    try {
      const t = await docxText(bytes);
      return { ...r, kind: "text", body: t, text: h + t };
    } catch (e) {
      const m = `Error extracting Word document content: ${e.message}`;
      return { ...r, kind: "bad", error: m, text: h + m };
    }
  }
  if (type === "application/msword")
    return {
      ...r,
      kind: "unread",
      note: "The server does not read old .doc files. It asks for .docx.",
      text: `Legacy Word Document: ${name}\n\n[Legacy .doc format requires additional processing - please convert to .docx format for full analysis]`,
    };
  return {
    ...r,
    kind: "unread",
    pdf: true,
    note: "The real server reads the words in a PDF. This page does not, so try a Word, CSV, JSON or text file.",
    text: `PDF Document: ${name}\n\nExtracted Content:\n`,
  };
}
