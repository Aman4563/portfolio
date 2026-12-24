// Small helpers shared by the demo and its Overview loop.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"),
  pc = (x) => Math.round(x * 100) + "%";
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>',
  CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const kind = (x) => (x.pass ? (x.real ? "ok" : "ch") : "no"),
  SAY = { ok: "solved", ch: "passed without solving it", no: "failed" };
const order = (rows, last) =>
  [...rows].sort((a, b) => b.on - a.on || b.t.rate - a.t.rate || last.indexOf(a.k) - last.indexOf(b.k)).map((r) => r.k);
// One clock that stops when the demo is off screen or the page is hidden.
function clock(root, frame) {
  let raf = 0,
    last = 0,
    seen = false;
  const st = { on: false },
    live = () => st.on && seen && !document.hidden;
  const tick = (t) => {
      raf = 0;
      if (!live()) return;
      const dt = Math.max(0, Math.min(0.05, (t - last) / 1000));
      last = t;
      frame(dt);
      kick();
    },
    kick = () => {
      if (!raf && live()) raf = requestAnimationFrame(tick);
    };
  st.go = () => {
    last = performance.now();
    kick();
  };
  new IntersectionObserver(
    (e) => {
      seen = e.at(-1).isIntersecting;
      st.go();
    },
    { threshold: 0.15 },
  ).observe(root);
  document.addEventListener("visibilitychange", st.go);
  return st;
}

export { esc, pc, TICK, CROSS, kind, SAY, order, clock };
