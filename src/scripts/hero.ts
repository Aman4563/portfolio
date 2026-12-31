// The top of the page: a cloud of points that rebuilds itself as each of three jobs on wide screens, and a short live
// test on narrow ones and where there is no WebGL. Each is its own file, fetched only where it is used.
import { all, byId, flat, one, query } from "./env.ts";

const TURN = 8600; // ms on each job before the next one

export async function hero() {
  const root = byId("hero");
  const scene = byId("scene");
  const wide = matchMedia("(min-width: 900px)");
  const buttons = all<HTMLButtonElement>(root, ".jobs button");
  const big = byId("ra");
  const small = byId("rb");
  let forms: Awaited<ReturnType<(typeof import("./forms.ts"))["forms"]>> | undefined;
  let passed: (typeof import("./forms.ts"))["passed"];
  let run: ReturnType<(typeof import("./live-test.ts"))["liveTest"]> | undefined;
  let frame = 0;
  let last = 0;
  let seen = true;
  let spent = 0;
  let job = 0;
  let held = false;

  type State = { i: number; k: number; x: number; c: number };
  const reading: ((s: State) => [string, string])[] = [
    (s) => (s.k < 1 ? ["64 tasks", "and an agent about to try them"] : [`${passed(s.k)} of 64`, `tasks solved after ${s.k === 1 ? "one try" : `${s.k} tries`}`]),
    () => ["Sealed", "The agent’s attempts bounce off. The hidden tests stay inside."],
    (s) => [`${Math.round(s.c * 100)}% cheat`, s.x < 0.5 ? "when the agent can see every test" : "when some tests are hidden"],
  ];
  const put = (s: State) => {
    const [a, b] = reading[s.i](s);
    if (big.textContent !== a) big.textContent = a;
    if (small.textContent !== b) small.textContent = b;
  };
  const go = (i: number, byVisitor: boolean) => {
    job = i;
    held = byVisitor;
    spent = 0;
    forms?.go(i);
    buttons.forEach((b, n) => {
      b.classList.remove("on", "hold");
      b.setAttribute("aria-pressed", String(n === i));
      if (n !== i) return;
      void b.offsetWidth; // restarts the progress line
      b.classList.add(byVisitor ? "hold" : "on");
    });
  };
  const kick = () => {
    if (!frame && seen && !document.hidden && wide.matches && forms && !flat) frame = requestAnimationFrame(step);
  };
  function step(t: number) {
    frame = 0;
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    put(forms!.step(dt));
    spent += dt * 1000;
    if (!held && spent > TURN) go((job + 1) % 3, false);
    kick();
  }
  const settle = () => put(forms!.step(0.01, 20));
  const flatten = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    forms = undefined;
    root.classList.add("no3d");
    return mode();
  };
  const plain = () => !wide.matches || root.classList.contains("no3d");

  async function mode(): Promise<void> {
    if (plain()) {
      run ??= (await import("./live-test.ts")).liveTest(one(byId("runs"), "div"));
      if (plain()) run.play(0, flat);
      return;
    }
    run?.stop();
    if (!forms) {
      try {
        const m = await import("./forms.ts");
        passed = m.passed;
        forms = m.forms(scene, { flat, onLost: () => void flatten() });
      } catch {
        return flatten();
      }
    }
    forms.size();
    go(Number(query.get("j") ?? 0) % 3, flat);
    if (flat) {
      settle();
      settle();
    }
    last = performance.now();
    kick();
  }

  wide.addEventListener("change", () => void mode());
  new IntersectionObserver((e) => {
    seen = e.at(-1)!.isIntersecting;
    last = performance.now();
    kick();
  }).observe(root);
  document.addEventListener("visibilitychange", () => {
    last = performance.now();
    kick();
  });
  addEventListener("resize", () => {
    if (!wide.matches || !forms) return;
    forms.size();
    if (flat) settle();
  });
  buttons.forEach((b, i) =>
    b.addEventListener("click", () => {
      go(i, true);
      if (flat && forms) settle();
    }),
  );
  root.addEventListener("pointermove", (e) => {
    if (wide.matches) forms?.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / root.clientHeight) * 2 - 1);
  });
  root.addEventListener("pointerleave", () => forms?.pointer(3, 3));
  root.addEventListener("pointerdown", (e) => {
    if (!forms || !wide.matches || (e.target as Element).closest("button,a,h1,p")) return;
    let x = e.clientX;
    root.classList.add("drag");
    const stop = new AbortController();
    const { signal } = stop;
    addEventListener(
      "pointermove",
      (m) => {
        forms?.spin(m.clientX - x); // the graphics can be lost during a drag
        x = m.clientX;
      },
      { signal },
    );
    const up = () => {
      root.classList.remove("drag");
      stop.abort();
    };
    addEventListener("pointerup", up, { signal });
    addEventListener("pointercancel", up, { signal });
  });
  await mode();
}
