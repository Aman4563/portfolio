// The commit signal's moving layer, on a canvas over the server-rendered static frame: twisted strands that fill each
// band exactly to its real envelope, a playhead that sweeps the year, today's pulse, and a hover and keyboard readout.
// The loop runs only while the field is on screen and the tab is visible; under reduced motion it draws one frame,
// synchronously, and stops (also when reduced motion is switched on mid-session).
import { busiestOn, envelope, level, readoutAt, valueText, type Signal } from "./signal.ts";
import { dayAtX, lanes, pickChannel, strand, VB_H } from "./signal-geometry.ts";
import { intro, INTRO_MS, playhead, pulse, slowRaster, SLOW_WINDOW } from "./signal-time.ts";

interface Data {
  start: string;
  n: number;
  max: number;
  ch: { repo: string; c: [number, number][] }[];
}

const PER_DAY = 2; // canvas samples per day: under 2 px apart on a desktop, smooth at the twist and the crests
const K = 12; // strands per band
const TWIST = (Math.PI * 2) / 26; // radians per day: one turn every 26 days
const FLOW = 0.00042; // radians per ms: the twist travels toward today
const PAD = 44; // px of canvas right of today, for the pulse rings

function daysFrom(start: string, n: number): string[] {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
}

/** Sample ranges [a, b] where a band is open, one quiet sample either side. */
function runs(env: Float32Array): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < env.length; i++) {
    if (env[i] <= 0) continue;
    let j = i;
    while (j + 1 < env.length && env[j + 1] > 0) j++;
    out.push([Math.max(0, i - 1), Math.min(env.length - 1, j + 1)]);
    i = j;
  }
  return out;
}

const rgb = (css: string): [number, number, number] => {
  const m = css.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return [125, 211, 252];
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

export function initSignal(root: HTMLElement) {
  if (root.dataset.signalMode) return;
  const plot = root.querySelector<HTMLElement>("[data-signal-plot]");
  const raw = root.querySelector("[data-signal-data]")?.textContent;
  const ctx2d = document.createElement("canvas").getContext("2d");
  if (!plot || !raw || !ctx2d) {
    root.dataset.signalMode = "none";
    return;
  }
  const data = JSON.parse(raw) as Data;
  const n = data.n;
  const sig: Signal = {
    days: daysFrom(data.start, n),
    max: data.max,
    channels: data.ch.map(({ repo, c }) => {
      const counts = new Array<number>(n).fill(0);
      for (const [d, v] of c) counts[d] = v;
      return { repo, counts, total: counts.reduce((a, b) => a + b, 0), peak: Math.max(0, ...counts) };
    }),
  };
  const envs = sig.channels.map((c) => envelope(c.counts.map((v) => level(v, sig.max)), PER_DAY));
  const spans = envs.map(runs);
  const firstSample = Math.min(...spans.flatMap((s) => s.map(([a]) => a)), (n - 1) * PER_DAY);
  const lastActive = sig.days.reduce((a, _, d) => (sig.channels.some((c) => c.counts[d] > 0) ? d : a), n - 1);
  const L = lanes(sig.channels.length);

  const canvas = ctx2d.canvas;
  canvas.className = "sig-canvas";
  canvas.setAttribute("aria-hidden", "true");
  plot.appendChild(canvas);
  const ctx = ctx2d;
  const scrub = root.querySelector<HTMLElement>("[data-signal-scrub]")!;
  const readout = root.querySelector<HTMLElement>("[data-signal-readout]")!;
  const head = root.querySelector<HTMLElement>("[data-signal-head]")!;
  // The axis labels that start each month (data-m = month start, as a day index): the playhead lights the one it is in.
  const monthMarks = [...root.querySelectorAll<HTMLElement>("[data-m]")].map((el) => ({ el, d: Number(el.dataset.m) }));

  // Geometry, in CSS px: the plot spans the window from its left edge (first day) to its right edge (today); the
  // canvas starts where the first band opens.
  let W = 0;
  let H = 0;
  let left = 0; // canvas left, in plot px
  let dpr = 1;
  const xOf = (sample: number) => (sample / PER_DAY / (n - 1)) * W - left;
  const yOf = (vb: number) => (vb / VB_H) * H;

  let colors = sig.channels.map(() => [125, 211, 252] as [number, number, number]);
  let additive = true;
  const readColors = () => {
    const cs = getComputedStyle(root);
    colors = sig.channels.map((_, i) => rgb(cs.getPropertyValue(`--sig-c${i % 4}`)));
    additive = cs.getPropertyValue("--sig-blend").trim() !== "source-over";
  };

  const reduceQuery = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = reduceQuery.matches;
  let inView = true;
  let raf = 0;
  let looping = false;
  let t0 = 0; // loop clock origin
  let lastT = 0; // the loop's last frame time
  let hover: { day: number; ch: number } | null = null;
  // Adaptive quality: once written on, if most frames come slower than 24 a second (software raster, a weak phone),
  // the loop draws every other strand at half the samples, without the glow pass: the same picture for about a third
  // of the work. A display-paced GPU never trips it.
  let lite = false;
  let lastNow = 0;
  const intervals: number[] = [];

  /** Sizes the canvas to the plot. False, and the canvas untouched, when nothing changed: resizing clears it. */
  const fit = () => {
    const r = plot.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, 2);
    if (r.width === W && r.height === H && d === dpr) return false;
    W = r.width;
    H = r.height;
    if (!W || !H) return false;
    left = Math.max(0, Math.floor((firstSample / PER_DAY / (n - 1)) * W) - 24);
    dpr = d;
    const cw = W - left + PAD;
    canvas.style.left = `${left}px`;
    canvas.style.width = `${cw}px`;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(H * dpr);
    return true;
  };

  const draw = (t: number, still: boolean) => {
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, W - left + PAD, H);
    ctx.globalCompositeOperation = additive ? "lighter" : "source-over";
    ctx.lineJoin = "round";
    const written = still ? 1 : intro(t);
    const cut = firstSample + written * ((n - 1) * PER_DAY - firstSample);
    const flow = still ? 0 : t * FLOW;
    const twist = TWIST / PER_DAY;
    sig.channels.forEach((_, c) => {
      const [r, g, b] = colors[c];
      const env = envs[c];
      const base = L.base[c];
      const amp = L.amp;
      const phase = flow + c * 1.9;
      // Each strand is split by depth: the half of the twist in front is bright, the half behind is faint, so a band
      // reads as a lit, turning ribbon. In dark, a wide faint pass under the front halves is the glow.
      const glow = additive && !lite ? new Path2D() : null;
      const step = lite ? 2 : 1;
      for (let k = 0; k < K; k += step) {
        const front = new Path2D();
        const back = new Path2D();
        for (const [a, bEnd] of spans[c]) {
          if (a > cut) break;
          const end = Math.min(bEnd, Math.floor(cut));
          let px = 0;
          let py = 0;
          let side = -1;
          for (let i = a; i <= end; i = i < end && i + step > end ? end : i + step) {
            const st = strand(k, K, i * twist - phase);
            const x = xOf(i);
            const y = yOf(base + amp * env[i] * st.off);
            const s2 = st.depth >= 0.5 ? 1 : 0;
            const path = s2 ? front : back;
            if (side !== s2) {
              path.moveTo(side < 0 ? x : px, side < 0 ? y : py);
              if (s2 && glow) glow.moveTo(side < 0 ? x : px, side < 0 ? y : py);
            }
            path.lineTo(x, y);
            if (s2 && glow) glow.lineTo(x, y);
            side = s2;
            px = x;
            py = y;
          }
        }
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${r},${g},${b},${additive ? 0.16 : 0.13})`;
        ctx.stroke(back);
        ctx.strokeStyle = `rgba(${r},${g},${b},${additive ? 0.62 : 0.5})`;
        ctx.stroke(front);
      }
      if (glow) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = `rgba(${r},${g},${b},0.07)`;
        ctx.stroke(glow);
      }
    });
    // Today's point on every baseline: a steady dot and a ring that grows and fades.
    const tx = xOf((n - 1) * PER_DAY);
    const p = pulse(still ? 0 : t);
    sig.channels.forEach((_, c) => {
      const [r, g, b] = colors[c];
      const y = yOf(L.base[c]);
      ctx.fillStyle = `rgba(${r},${g},${b},0.95)`;
      ctx.beginPath();
      ctx.arc(tx, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (!still) {
        ctx.strokeStyle = `rgba(${r},${g},${b},${0.7 * p.alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(tx, y, 3 + 15 * p.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    // Hover or keyboard cursor: a hairline on the day and a dot on the chosen band's crest.
    if (hover) {
      const s = hover.day * PER_DAY;
      const x = xOf(s);
      ctx.globalCompositeOperation = "source-over";
      const [r, g, b] = colors[hover.ch];
      const grad = ctx.createLinearGradient(0, yOf(80), 0, yOf(920));
      grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
      grad.addColorStop(0.5, `rgba(${r},${g},${b},0.6)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x - 0.5, yOf(80), 1, yOf(840));
      const y = yOf(L.base[hover.ch] - L.amp * envs[hover.ch][s]);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // The playhead lives in the DOM (a hairline and a beam) and moves by transform.
  let lit: HTMLElement | null = null;
  const light = (el: HTMLElement | null) => {
    if (el === lit) return;
    lit?.classList.remove("is-lit");
    el?.classList.add("is-lit");
    lit = el;
  };
  const moveHead = (t: number, still: boolean) => {
    const show = !still && !hover && t >= INTRO_MS;
    const ph = playhead(t - INTRO_MS);
    // Hidden behind the copy: it fades in where the baselines do (the static frame's mask, 0.42 to 0.68).
    const open = Math.min(1, Math.max(0, (ph.pos - 0.42) / 0.26));
    head.style.opacity = show ? (ph.alpha * open).toFixed(3) : "0";
    if (!show) return light(null);
    head.style.transform = `translate3d(${(ph.pos * W).toFixed(1)}px,0,0)`;
    const day = ph.pos * (n - 1);
    let mark: HTMLElement | null = null;
    for (const m of monthMarks) if (m.d <= day) mark = m.el;
    light(open > 0.5 && ph.alpha > 0.5 ? mark : null);
  };

  const frame = (now: number) => {
    raf = 0;
    if (!t0) t0 = now;
    const t = now - t0;
    if (!lite && lastNow && t > INTRO_MS) {
      intervals.push(now - lastNow);
      if (intervals.length > SLOW_WINDOW) intervals.shift();
      if (slowRaster(intervals)) {
        lite = true;
        root.dataset.signalQuality = "lite";
      }
    }
    lastNow = now;
    lastT = t;
    draw(t, false);
    moveHead(t, false);
    if (looping) raf = requestAnimationFrame(frame);
  };
  const still = () => {
    draw(0, true);
    moveHead(0, true);
  };
  const update = () => {
    const run = !reduced && inView && !document.hidden;
    if (run === looping) return;
    looping = run;
    if (run) {
      if (!raf) raf = requestAnimationFrame(frame);
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      lastNow = 0; // a pause is not a slow frame
      // Paused off screen or hidden: the clock waits with it. Reduced motion: one complete, still frame now.
      t0 = 0;
      if (reduced) still();
    }
  };
  /** Repaints now (after a resize, a theme change or a readout move), so the canvas is never left blank for a frame. */
  const redraw = () => {
    if (looping) draw(lastT, false);
    else still();
  };

  // Readout: the day under the pointer (or the keyboard's day) and the chosen channel's raw count.
  const showReadout = () => {
    if (!hover) {
      readout.hidden = true;
      redraw();
      return;
    }
    const r = readoutAt(sig, hover.day, hover.ch);
    readout.replaceChildren();
    const dot = document.createElement("i");
    dot.className = `c${hover.ch % 4}`;
    readout.append(dot, r.text);
    readout.hidden = false;
    const x = (hover.day / (n - 1)) * W;
    const crest = yOf(L.base[hover.ch] - L.amp * envs[hover.ch][hover.day * PER_DAY]);
    const w = readout.offsetWidth;
    const rx = Math.min(Math.max(x - w / 2, x - w + 10), W + PAD - w);
    readout.style.transform = `translate3d(${Math.round(rx)}px,${Math.round(Math.max(4, crest - 40))}px,0)`;
    redraw();
  };
  const setDay = (day: number, ch = busiestOn(sig, day)) => {
    hover = { day, ch };
    scrub.setAttribute("aria-valuenow", String(day));
    scrub.setAttribute("aria-valuetext", valueText(sig, day));
    showReadout();
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const r = plot.getBoundingClientRect();
    const day = dayAtX(e.clientX - r.left, 0, r.width, n);
    const yvb = ((e.clientY - r.top) / r.height) * VB_H;
    const ch = pickChannel(
      yvb,
      envs.map((e2) => e2[day * PER_DAY]),
      L,
    );
    if (!hover || hover.day !== day || hover.ch !== ch) setDay(day, ch);
  };
  const onLeave = () => {
    if (document.activeElement === scrub) return;
    hover = null;
    showReadout();
  };
  scrub.addEventListener("pointermove", onMove);
  scrub.addEventListener("pointerleave", onLeave);
  scrub.addEventListener("focus", () => setDay(hover?.day ?? lastActive));
  scrub.addEventListener("blur", () => {
    hover = null;
    showReadout();
  });
  scrub.addEventListener("keydown", (e) => {
    const d = hover?.day ?? lastActive;
    const next: Record<string, number> = {
      ArrowRight: d + 1,
      ArrowUp: d + 1,
      ArrowLeft: d - 1,
      ArrowDown: d - 1,
      PageUp: d + 7,
      PageDown: d - 7,
      Home: 0,
      End: n - 1,
    };
    if (!(e.key in next)) return;
    e.preventDefault();
    setDay(Math.min(n - 1, Math.max(0, next[e.key])));
  });
  // Only now that it reads out is it a slider (the server renders a plain, unfocusable box).
  scrub.setAttribute("role", "slider");
  scrub.tabIndex = 0;
  scrub.setAttribute("aria-valuemin", "0");
  scrub.setAttribute("aria-valuemax", String(n - 1));
  scrub.setAttribute("aria-valuenow", String(lastActive));
  scrub.setAttribute("aria-valuetext", valueText(sig, lastActive));

  readColors();
  fit();
  new ResizeObserver(() => {
    if (fit()) {
      if (hover) showReadout();
      redraw();
    }
  }).observe(plot);
  new MutationObserver(() => {
    readColors();
    redraw();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    update();
  }).observe(plot);
  document.addEventListener("visibilitychange", update);
  reduceQuery.addEventListener("change", (e) => {
    reduced = e.matches;
    update();
    if (!reduced) t0 = 0;
  });

  if (reduced) still();
  else draw(0, false); // the first frame now, so the canvas is never empty when it fades in
  root.dataset.signalMode = reduced ? "static" : "2d";
  root.dataset.signalQuality = "full";
  root.dataset.signalReady = "";
  update();
}
