// Multi-modal chatbot demo. The chat answers from the file with plain code; the panel beside it shows what the real app would send.
import css from "./cha.css?inline";
import { style } from "../style.js";
import { check, prepare, event, chars, SYSTEM } from "./cha-server.js";
import { open, ask, suggest, kb } from "./cha-engine.js";
import { FILES } from "./cha-data.js";
import {
  K,
  E,
  N,
  MODEL_LINE,
  add,
  btn,
  clock,
  readImage,
  exampleBytes,
  drawChart,
  drawTable,
  pieces,
  writer,
  plottable,
} from "./shared.js";

/* ---------- the demo ---------- */
export function mount(root, { flat } = {}) {
  style(css);
  root.textContent = "";
  const el = E("div", flat ? "still" : ""),
    C = clock(el, flat);
  el.classList.add("d-cha");
  root.append(el);
  const live = E("div", "sr");
  live.setAttribute("aria-live", "polite");
  const head = E("div", "top"),
    H = E("div");
  add(H, E("h4", "", "Ask a file a question"), E("div", "src", MODEL_LINE));
  const fresh = btn("new", "New chat", () => reset(true));
  add(head, H, fresh);
  const grid = E("div", "grid"),
    chat = E("div", "chat"),
    pipe = E("div", "pipe");
  chat.setAttribute("role", "region");
  pipe.setAttribute("role", "region");
  chat.setAttribute("aria-label", "Chat");
  pipe.setAttribute("aria-label", "What the real app would send");
  const files = E("div", "files");
  files.setAttribute("role", "group");
  files.setAttribute("aria-label", "Choose a file");
  const fb = FILES.map((f) => {
    const b = btn("", f.label, () => pick(f));
    b.dataset.id = f.id;
    add(files, b);
    return b;
  });
  const up = E("label", "up", "Your file"),
    inp = E("input");
  inp.type = "file";
  inp.accept = "image/*,.pdf,.doc,.docx,.txt,.json,.csv";
  inp.setAttribute("aria-label", "Open your own file. It stays in this page.");
  add(up, inp);
  add(files, up);
  inp.onchange = () => {
    const f = inp.files[0];
    if (f) own(f);
    inp.value = "";
  };
  const msgs = E("div", "msgs");
  msgs.tabIndex = 0;
  msgs.setAttribute("role", "region");
  msgs.setAttribute("aria-label", "Messages");
  const note = E("div", "note");
  note.hidden = true;
  const sugs = E("div", "sugs");
  sugs.setAttribute("role", "group");
  sugs.setAttribute("aria-label", "Suggested questions");
  const form = E("form", "ask"),
    att = E("div", "att"),
    line = E("div", "ln"),
    box = E("input", "q"),
    go = E("button", "go1", "Ask");
  att.hidden = true;
  box.type = "text";
  box.maxLength = 300;
  box.autocomplete = "off";
  box.placeholder = "Type a question";
  box.setAttribute("aria-label", "Your question");
  go.type = "submit";
  add(line, box, go);
  add(form, att, line);
  add(chat, files, msgs, note, sugs, form);
  const STEPS = ["Check", "Read", "History", "Send", "Stream"],
    back = E("div", "run"),
    ol = E("ol", "steps"),
    li = STEPS.map((s, i) => {
      const l = E("li"),
        d = E("div");
      add(d, E("b", "", s), E("span"));
      add(l, E("i", "", i + 1), d);
      add(ol, l);
      return l;
    }),
    sum = E("div", "sum"),
    cols = E("div", "cols"),
    key = E("div", "key"),
    openB = btn("op", "Open packet", () => show(sends.length - 1));
  cols.setAttribute("role", "group");
  cols.setAttribute("aria-label", "Characters in each packet");
  add(key, E("span", "k1", "New"), E("span", "k2", "Repeated"));
  add(back, E("h5", "", "What the app would send"), ol, sum, cols, add(E("div", "ft"), key, openB));
  const view = E("div", "view");
  view.hidden = true;
  add(pipe, back, view);
  add(grid, chat, pipe);
  const drop = E("div", "drop", "Drop the file to ask about it");
  add(el, head, grid, live, drop);

  let turns,
    sends,
    seen,
    active,
    pending,
    ctx,
    busy,
    opening = false, // the demo is still answering its own first question
    loading = false, // the first file is not open yet; a question asked now waits for it
    early = "",
    job = 0,
    opened = -1,
    asked;
  const step = (i, s, t) => {
    li[i].className = K(s);
    li[i].lastChild.lastChild.textContent = t;
    ol.dataset.at = i;
    li.forEach((l, k) => l.classList.toggle("k-cur", k === i));
    li[i].firstChild.textContent = s === "done" ? "✓" : s === "fail" ? "!" : i + 1;
    if (s === "on") li[i].setAttribute("aria-current", "step");
    else li[i].removeAttribute("aria-current");
  };
  const idle = (from = 0) => {
    for (let i = from; i < 5; i++) step(i, "", ["Type and size", "File to text", "Earlier messages", "Whole packet", "Piece by piece"][i]);
    if (from) {
      li.forEach((l, k) => l.classList.toggle("k-cur", k === from - 1));
      ol.dataset.at = from - 1;
    }
  };
  const tell = (title, quote, tail) => {
    note.textContent = "";
    note.hidden = !title;
    if (!title) return;
    add(note, E("b", "", title), E("q", "", quote), tail && E("span", "", tail));
    live.textContent = `${title} ${quote} ${tail || ""}`;
  };
  const press = () => {
    const s = pending || active;
    fb.forEach((b) => b.setAttribute("aria-pressed", !!s && s.id === b.dataset.id));
  };
  const chip = (s, x) => {
    const d = E("div", "chip");
    if (s.thumb) {
      const c = document.createElement("canvas");
      c.width = s.thumb.width;
      c.height = s.thumb.height;
      c.getContext("2d").drawImage(s.thumb, 0, 0);
      c.setAttribute("aria-hidden", "true");
      add(d, c);
    }
    add(d, E("span", "", s.p.name));
    if (x) {
      const b = btn("x", "Remove", () => {
        pending = null;
        tell();
        att.hidden = true;
        offer();
        press();
        idle();
        if (sends.length) settle(sends.at(-1));
        box.focus({ preventScroll: true });
      });
      b.setAttribute("aria-label", `Remove ${s.p.name}`);
      add(d, b);
    }
    return d;
  };
  const offer = () => {
    sugs.textContent = "";
    if (busy) return;
    const s = pending || active;
    if (!s) return;
    for (const q of suggest(s.src, pending ? null : ctx, asked)) {
      const b = btn("", q, (e) => {
        const kb = e.detail === 0;
        send(q);
        if (kb) go.focus({ preventScroll: true });
      });
      add(sugs, b);
    }
  };
  const bottom = () => {
      msgs.scrollTop = msgs.scrollHeight;
    },
    atEnd = () => msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;

  // 1 and 2: check the file, then turn it into text.
  async function take({ id, name, type, size, bytes }) {
    const me = ++job;
    if (busy) stop();
    tell();
    pending = null;
    att.hidden = true;
    idle();
    step(0, "on", "Checking…");
    const c = check({ name, type, size });
    if (!c.ok) {
      step(0, "fail", c.text);
      tell(`${name} was refused.`, c.text, c.by === "Server" ? "From the server’s upload check." : "From the app’s chat window.");
      offer();
      press();
      return false;
    }
    step(0, "done", `${type.length > 30 ? "Word file" : type}, ${kb(size)}. Limit ${c.max} MB.`);
    step(1, "on", "Reading…");
    if (!flat) await new Promise((r) => setTimeout(r, 60));
    let p,
      img = {};
    try {
      const b = await bytes();
      if (me !== job) return false;
      p = await prepare({ name, type, bytes: b });
      if (p.kind === "image") img = await readImage(b, type);
    } catch {
      if (me !== job) return false;
      step(1, "fail", "The browser could not open it.");
      tell(`${name} could not be opened.`, "The browser could not read this file.");
      offer();
      return false;
    }
    if (!flat && p.size > 5e5) await new Promise((r) => setTimeout(r, 30));
    if (me !== job) return false;
    const src = open(p, img);
    src.ask = FILES.find((f) => f.id === id)?.ask;
    const s = { id, p, src, thumb: img.thumb, n: p.kind === "image" ? 0 : chars(p.text) };
    step(1, p.kind === "bad" || p.kind === "unread" ? "fail" : "done", readLine(s));
    if (p.kind === "bad") tell("The server can’t read this file.", p.error, "The model gets this line instead of the file.");
    if (p.kind === "unread") tell(p.pdf ? "PDFs are not read here." : "This file type is not read.", p.note);
    pending = s;
    att.textContent = "";
    add(att, chip(s, true));
    att.hidden = false;
    press();
    offer();
    if (p.kind !== "bad" && p.kind !== "unread") live.textContent = `${name} is ready. Ask a question.`;
    return true;
  }
  const readLine = (s) =>
    s.p.kind === "image"
      ? `Kept as a picture, ${kb(s.p.size)}`
      : s.p.kind === "bad"
        ? s.p.error
        : s.p.pdf
          ? "The server reads PDFs. This page doesn’t."
          : s.p.kind === "unread"
            ? s.p.note
            : `${N(s.n)} characters of text${s.p.cut ? ", first 100 rows" : ""}`;
  const pick = async (f) => {
    const b = await exampleBytes(f);
    return take({ id: f.id, name: f.name, type: f.type, size: b.length, bytes: async () => b });
  };
  const own = (f) =>
    take({ id: "own", name: f.name, type: f.type, size: f.size, bytes: async () => new Uint8Array(await f.arrayBuffer()) });

  // 3 and 4: the same order the server uses. Each question goes first, then its file, then the reply.
  function pack(upto) {
    const o = [sys];
    turns.slice(0, upto + 1).forEach((t, i) => {
      if (t.parts.q) o.push(t.parts.q);
      if (t.parts.f) o.push(t.parts.f);
      if (i < upto && t.parts.r) o.push(t.parts.r);
    });
    const parts = o.map((p) => ({ p, fresh: !seen.has(p) }));
    o.forEach((p) => seen.add(p));
    const n = (f) => parts.filter(f).reduce((a, x) => a + x.p.n, 0);
    return {
      parts,
      turn: upto,
      total: n(() => true),
      fresh: n((x) => x.fresh),
      pics: o.filter((p) => p.pic).length,
      hist: o.length - 1 - (turns[upto].parts.q ? 1 : 0) - (turns[upto].parts.f ? 1 : 0),
    };
  }
  const sys = { role: "Instructions", text: SYSTEM, n: chars(SYSTEM) };
  const size = (s) => `${N(s.total)} characters${s.pics ? ` and ${s.pics} picture${s.pics > 1 ? "s" : ""}` : ""}`;
  const histLine = (s) => {
    if (!s.hist) return "Nothing earlier to add";
    const n = s.total - sys.n - (turns[s.turn].parts.q?.n || 0) - (turns[s.turn].parts.f?.n || 0);
    return `${s.hist} earlier item${s.hist > 1 ? "s" : ""}, ${N(n)} characters`;
  };
  const sendLine = (s) =>
    `${N(s.total)} characters, an estimated ${N(Math.round(s.total / 4))} tokens${s.pics ? `, plus ${s.pics} picture${s.pics > 1 ? "s" : ""}` : ""}`;
  function settle(s) {
    const t = turns[s.turn];
    step(0, "done", t.file ? "File accepted" : "No new file");
    step(
      1,
      t.file && (t.file.p.kind === "bad" || t.file.p.kind === "unread") ? "fail" : "done",
      t.file ? readLine(t.file) : "Earlier files are read again",
    );
    step(2, "done", histLine(s));
    step(3, "done", sendLine(s));
    step(4, "done", t.stopped ? `Stopped after ${t.got} pieces` : `${t.got} pieces received`);
  }
  function bars() {
    cols.textContent = "";
    key.hidden = !sends.length;
    const L = sends.slice(-Math.max(3, Math.min(6, Math.floor((cols.clientWidth + 6) / 56)))),
      max = Math.max(...L.map((s) => s.total));
    L.forEach((s, k) => {
      const i = sends.length - L.length + k,
        b = btn("", null, () => show(i)),
        a = E("i", "nw"),
        c = E("i", "od"),
        h = E("div");
      a.style.height = `${(s.fresh / max) * 100}%`;
      c.style.height = `${((s.total - s.fresh) / max) * 100}%`;
      add(h, a, c);
      const short = s.total < 1000 ? `${s.total}` : `${(s.total / 1000).toFixed(s.total < 9950 ? 1 : 0)}k`;
      add(b, E("span", "", short), h);
      b.setAttribute("aria-label", `${short}, packet ${i + 1}: ${size(s)}, ${N(s.total - s.fresh)} sent before. Read it.`);
      b.title = `Packet ${i + 1}: ${size(s)}`;
      add(cols, b);
    });
    const all = sends.reduce((a, s) => a + s.total, 0),
      old = all - sends.reduce((a, s) => a + s.fresh, 0);
    sum.textContent = "";
    if (!sends.length) {
      sum.textContent = "Each question sends the whole chat again.";
    } else if (sends.length === 1) add(sum, E("b", "", N(all)), " characters. Ask again and it grows.");
    else add(sum, E("b", "", N(all)), ` characters so far, ${Math.round((old / all) * 100)}% repeated.`);
    openB.disabled = !sends.length;
    key.hidden = !sends.length;
  }

  function bubble(t) {
    const u = E("div", "me1");
    if (t.file) add(u, chip(t.file));
    if (t.q) add(u, E("div", "", t.q));
    const a = E("div", "bot");
    t.el = a;
    add(msgs, u, a);
  }
  function send(q) {
    q = q.trim();
    if (busy || (!q && !pending)) {
      if (!busy) box.focus();
      return;
    }
    if (busy) return;
    const f = pending;
    if (f) {
      active = f;
      ctx = null;
    }
    pending = null;
    att.hidden = true;
    tell();
    box.value = "";
    asked.push(q);
    const t = {
      q,
      file: f,
      src: active,
      before: ctx,
      parts: {
        q: q ? { role: "You", text: q, n: chars(q) } : null,
        f: f
          ? {
              role: f.p.name,
              file: true,
              text: f.p.kind === "image" ? "" : f.p.text,
              n: f.n,
              pic: f.p.kind === "image",
              tail:
                f.p.kind === "image"
                  ? `${kb(f.p.size)} of ${f.p.type} data, sent as a picture. Not counted in characters.`
                  : f.p.pdf
                    ? "In the real app, the words from the PDF go here."
                    : "",
            }
          : null,
      },
    };
    turns.push(t);
    bubble(t);
    bottom();
    deliver(t);
  }
  function deliver(t) {
    const me = {};
    busy = me;
    job++;
    go.textContent = "Stop";
    go.classList.add("k-st");
    offer();
    press();
    t.el.textContent = "";
    t.stopped = false;
    t.got = 0;
    t.parts.r = null;
    msgs.querySelectorAll(".k-re").forEach((b) => b.remove());
    const s = pack(turns.indexOf(t)),
      r = ask(t.src?.src, t.q, t.before),
      P = pieces(r),
      wait = E("div", "wait", "Preparing the packet");
    t.r = r;
    add(t.el, wait);
    idle();
    const on = (f) => () => {
        if (busy === me) f();
      },
      d = t.file ? 240 : 130;
    let at = 0;
    const then = (ms, f) => {
      at += ms;
      C.after(at, on(f));
    };
    sends.push(s);
    const end = atEnd;
    step(0, "on", t.file ? "Checking…" : "No new file");
    then(d, () => {
      step(0, "done", t.file ? "File accepted" : "No new file");
      step(1, "on", t.file ? "Reading…" : "Reading earlier files again");
    });
    then(d, () => {
      const bad = t.file && ["bad", "unread"].includes(t.file.p.kind);
      step(1, bad ? "fail" : "done", t.file ? readLine(t.file) : "Earlier files are read again");
      step(2, "on", "Adding…");
    });
    then(230, () => {
      step(2, "done", histLine(s));
      step(3, "on", sendLine(s));
      bars();
      if (opened >= 0) show(sends.length - 1, true);
    });
    let W, body;
    then(480, () => {
      step(3, "done", sendLine(s));
      wait.remove();
      body = E("div", "tx" + (r.fail ? " no" : ""));
      add(t.el, body);
      W = writer(body);
    });
    P.forEach((p, i) =>
      then(i ? 44 : 60, () => {
        const e = end();
        W(p);
        t.got++;
        t.text = (t.text || "") + p.t;
        step(4, "on", event(p.t));
        if (e) bottom();
      }),
    );
    t.text = "";
    then(120, () => finish(t, false));
  }
  function finish(t, stopped) {
    busy = null;
    opening = false;
    const r = t.r,
      e = atEnd();
    t.stopped = stopped;
    const said = stopped ? t.text : r.said;
    t.parts.r = said ? { role: "Reply", text: said, n: chars(said) } : null;
    if (!stopped) ctx = r.ctx;
    go.textContent = "Ask";
    go.classList.remove("k-st");
    if (stopped) {
      t.el.querySelector(".k-wait")?.remove();
      step(4, "done", `Stopped after ${t.got} pieces`);
    } else {
      step(4, "done", `${t.got} pieces received`);
      const ch = plottable(r) && drawChart(r.chart),
        tb = r.table?.rows.length && drawTable(r.table),
        pics = E("div", "fg");
      if (ch && r.show !== "table") add(pics, ch);
      else if (tb && (r.show === "table" || !ch) && r.table.rows.length > 1) add(pics, tb);
      if (pics.firstChild) add(t.el, pics);
      const act = E("div", "ac");
      if (ch && tb) {
        const b = btn("", "Show table", () => {
          const T = pics.firstChild === ch;
          pics.replaceChildren(T ? tb : ch);
          b.textContent = T ? "Show chart" : "Show table";
        });
        add(act, b);
      }
      add(act, again(t));
      add(t.el, add(E("div", "en"), r.read && E("div", "rd", r.read), act));
    }
    if (stopped) {
      const act = E("div", "ac");
      add(act, again(t));
      add(t.el, add(E("div", "en"), E("div", "rd", "Stopped."), act));
    }
    live.textContent = stopped ? "Reply stopped." : r.said;
    offer();
    bars();
    if (e || !stopped) {
      const q = t.el.previousSibling.offsetTop - 12,
        fig = t.el.querySelector("figure, .k-tb"),
        low = (fig ? fig.offsetTop + fig.offsetHeight : t.el.offsetTop + t.el.offsetHeight) + 6 - msgs.clientHeight;
      msgs.scrollTop = Math.max(q, Math.min(low, t.el.offsetTop - 12));
    }
  }
  const again = (t) =>
    btn("re", "Regenerate", (e) => {
      if (busy || t !== turns.at(-1)) return;
      const k = e.detail === 0;
      ctx = t.before;
      deliver(t);
      if (k) go.focus({ preventScroll: true });
    });
  function stop() {
    const t = turns.at(-1);
    if (busy && t) finish(t, true);
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (loading) {
      early = box.value;
      return;
    }
    const first = opening && document.activeElement === box && box.value.trim(); // Enter: a question does not wait for the demo's own. Stop only stops.
    if (busy) stop();
    else return send(box.value);
    if (first) send(box.value);
  };

  // The packet, word for word.
  function show(i, keep) {
    const s = sends[i];
    if (!s) return;
    opened = i;
    back.hidden = true;
    view.hidden = false;
    view.textContent = "";
    const h = E("div", "vh"),
      x = btn("", "Close", () => {
        opened = -1;
        view.hidden = true;
        back.hidden = false;
        openB.focus({ preventScroll: true });
      });
    add(h, E("h5", "", `Packet ${i + 1}: ${size(s)}`), x);
    const b = E("div", "vb");
    b.tabIndex = 0;
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Packet text");
    let mark;
    s.parts.forEach(({ p, fresh }) => {
      const d = E("div", "pt" + (fresh ? " fr" : "")),
        l = E("div", "pn");
      add(l, E("b", "", p.role), E("span", "", `${p.pic ? "picture" : N(p.n)}${fresh ? ", new" : ", repeated"}`));
      add(d, l);
      if (p.text) {
        const pre = E("pre"),
          M = 12000;
        pre.textContent = p.text.slice(0, M);
        add(d, pre);
        if (p.text.length > M) {
          let n = M;
          const m = btn("", "", () => {
              pre.append(p.text.slice(n, n + 1e5));
              n += 1e5;
              if (n >= p.text.length) m.remove();
              else lab();
            }),
            lab = () => {
              m.textContent = `Show more. ${N(p.text.length - n)} left`;
            };
          lab();
          add(d, m);
        }
      }
      if (p.tail) add(d, E("div", "tl", p.tail));
      add(b, d);
      if (fresh && !mark && i) mark = d;
    });
    add(view, h, b);
    if (mark) b.scrollTop = mark.offsetTop - 8;
    if (!keep) x.focus({ preventScroll: true });
  }
  view.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      view.querySelector("button").click();
    }
  };

  let deep = 0;
  const isFile = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  el.ondragenter = (e) => {
    if (isFile(e)) {
      deep++;
      el.classList.add("k-dg");
    }
  };
  el.ondragleave = (e) => {
    if (isFile(e) && --deep <= 0) {
      deep = 0;
      el.classList.remove("k-dg");
    }
  };
  el.ondragover = (e) => {
    if (isFile(e)) e.preventDefault();
  };
  el.ondrop = (e) => {
    if (!isFile(e)) return;
    e.preventDefault();
    deep = 0;
    el.classList.remove("k-dg");
    const f = e.dataTransfer.files[0];
    if (f) own(f);
  };
  async function reset(user) {
    busy = null;
    opening = false;
    turns = [];
    sends = [];
    seen = new Set();
    active = pending = ctx = null;
    asked = [];
    opened = -1;
    view.hidden = true;
    back.hidden = false;
    msgs.textContent = "";
    go.textContent = "Ask";
    go.classList.remove("k-st");
    att.hidden = true;
    tell();
    idle();
    bars();
    const f = FILES[0];
    early = "";
    loading = true;
    const ready = await pick(f);
    loading = false;
    if (!ready) return;
    if (early.trim()) return send(early);
    if (!user) {
      const draft = box.value; // what the visitor has begun to type stays
      send(f.first);
      box.value = draft;
      opening = !!busy;
      if (flat) {
        send("What was the total in November?");
        send("and for West?");
      }
    }
  }
  reset(false);
}

/* ---------- small self-running version for the Overview ---------- */
