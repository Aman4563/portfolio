// Section h2s decode from glyphs into their text when they first enter view. The heading's own text never changes: it
// turns transparent while an aria-hidden overlay, one absolutely placed box per word, cycles glyphs and settles on the
// real letters. Each word box sits exactly over its word, so nothing reflows and nothing shifts. Once the letters
// settle, a band of light sweeps once across the italic words (.em-sweep in src/styles/motion.css).
import { add, belowNow, type Below } from "./loop.ts";

const DURATION = 600;
const GLYPHS = "0123456789<>/+=*"; // no letters: a passing frame can never spell a word
const FLIP = 50; // ms between glyph changes, so it reads as a decode rather than flicker
const SWEEP = 1300; // ms, the length of the em-sweep animation in motion.css; the timer ends it if it never ran

interface Word {
  box: HTMLSpanElement;
  text: string;
  start: number; // index of the word's first character in the whole heading
}

function overlay(h2: HTMLElement): { layer: HTMLSpanElement; words: Word[]; total: number } {
  const origin = h2.getBoundingClientRect();
  const layer = document.createElement("span");
  layer.className = "decode";
  layer.setAttribute("aria-hidden", "true");
  const words: Word[] = [];
  let total = 0;
  const walker = document.createTreeWalker(h2, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const em = !!n.parentElement?.closest("em");
    for (const m of (n.textContent ?? "").matchAll(/\S+/g)) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r) continue;
      const box = document.createElement("span");
      box.className = em ? "decode-w decode-em" : "decode-w";
      box.style.cssText = `left:${r.left - origin.left}px;top:${r.top - origin.top}px;width:${r.width}px;height:${r.height}px;line-height:${r.height}px`;
      words.push({ box, text: m[0], start: total });
      total += m[0].length;
      layer.append(box);
    }
  }
  return { layer, words, total };
}

function decode(h2: HTMLElement, done: () => void) {
  const { layer, words, total } = overlay(h2);
  // Each character settles at its own moment, left to right with a little jitter, all within DURATION.
  const settleAt = Array.from({ length: total }, (_, i) => (i / Math.max(1, total)) * 0.6 * DURATION + Math.random() * 0.35 * DURATION);
  const glyph = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];
  const paint = (t: number) => {
    for (const w of words) {
      let s = "";
      for (let i = 0; i < w.text.length; i++) s += t >= settleAt[w.start + i] ? w.text[i] : glyph();
      w.box.textContent = s;
    }
  };
  paint(0);
  h2.append(layer);
  h2.classList.add("decoding");
  let t0 = 0;
  let flipped = -1;
  const finish = () => {
    layer.remove();
    h2.classList.remove("decoding");
    removeEventListener("resize", finish);
    done();
  };
  addEventListener("resize", finish, { once: true });
  add((now) => {
    if (!layer.isConnected) return false;
    t0 ||= now;
    const t = now - t0;
    if (t >= DURATION) {
      finish();
      return false;
    }
    const slot = Math.floor(t / FLIP);
    if (slot !== flipped) {
      flipped = slot;
      paint(t);
    }
    return true;
  });
}

/** Runs the light band across the heading's italic words once, then puts the heading back as it was. */
function sweep(h2: HTMLElement, done: () => void) {
  if (!h2.querySelector("em")) return done();
  h2.classList.add("em-sweep");
  const end = () => {
    clearTimeout(timer);
    h2.removeEventListener("animationend", onEnd);
    h2.classList.remove("em-sweep");
    done();
  };
  const onEnd = (e: AnimationEvent) => e.animationName === "em-sweep" && end();
  const timer = setTimeout(end, SWEEP + 200);
  h2.addEventListener("animationend", onEnd);
}

export const FOLD = ".section > h2";

export function init(root: Document, below: Below = belowNow): () => void {
  // In high-contrast mode the forced palette would paint the transparent heading text, so the glyphs would sit on
  // top of the real words: no decode there.
  if (matchMedia("(forced-colors: active)").matches) return () => {};
  const heads = [...root.querySelectorAll<HTMLElement>(FOLD)].filter(below);
  if (!heads.length) return () => {};
  const running = new Set<HTMLElement>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const h2 = e.target as HTMLElement;
        io.unobserve(h2);
        running.add(h2);
        decode(h2, () => sweep(h2, () => running.delete(h2)));
      }
    },
    { threshold: 0.6, rootMargin: "0px 0px -10% 0px" },
  );
  for (const h of heads) io.observe(h);
  return () => {
    io.disconnect();
    for (const h2 of running) {
      h2.querySelector(":scope > .decode")?.remove();
      h2.classList.remove("decoding", "em-sweep");
    }
    running.clear();
  };
}
