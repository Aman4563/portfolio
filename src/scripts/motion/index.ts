// The motion layer. Everything here is an enhancement over complete server HTML: nothing starts hidden, and with
// reduced motion this returns before touching the page. Loaded after load, at idle (src/layouts/Base.astro).
import { prefersReducedMotion } from "../../lib/motion-pref.ts";
import { start } from "./loop.ts";
import { init as reveal } from "./reveal.ts";
import { init as countup } from "./countup.ts";
import { init as decode } from "./decode.ts";
import { init as traces } from "./traces.ts";
import { init as rail } from "./rail.ts";
import { init as spotlight } from "./spotlight.ts";
import { init as magnetic } from "./magnetic.ts";

export function initMotion(root: Document): () => void {
  if (prefersReducedMotion()) return () => {};
  const html = root.documentElement;
  const stop = start();
  // Ambient CSS loops (the glow) hold still while the tab is hidden.
  const onVisibility = () => html.toggleAttribute("data-motion-paused", root.hidden);
  root.addEventListener("visibilitychange", onVisibility);
  // One module per task: each start is a few milliseconds, so the layer never holds up a frame (the hero galaxy keeps
  // animating while it starts). Order matters only in that the start states go on before anything else.
  const queue = [reveal, countup, decode, traces, rail, spotlight, magnetic];
  const cleanups: (() => void)[] = [];
  let timer = 0;
  const next = () => {
    const init = queue.shift();
    if (!init) {
      html.dataset.motion = "on";
      return;
    }
    cleanups.push(init(root));
    timer = window.setTimeout(next, 0);
  };
  next();
  return () => {
    clearTimeout(timer);
    queue.length = 0;
    cleanups.forEach((c) => c());
    root.removeEventListener("visibilitychange", onVisibility);
    stop();
    delete html.dataset.motion;
    html.removeAttribute("data-motion-paused");
  };
}
