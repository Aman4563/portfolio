import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { prefersReducedMotion } from "../lib/motion-pref.ts";
import type { Galaxy as GalaxyData, GalaxySource } from "../lib/schema.ts";
import { SOURCES, SOURCE_LABEL, palette, type ColorMode } from "./galaxy-colors.ts";
import { create2DRenderer } from "./galaxy-2d.ts";
import { runScene, type Renderer, type SceneHandle } from "./galaxy-scene.ts";

/** Runs `fn` once the page has loaded and the main thread is idle (timeout fallback where idle callbacks are missing). */
function afterLoadIdle(fn: () => void): () => void {
  let idle: number | undefined;
  let timer: number | undefined;
  const go = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(fn, { timeout: 4000 });
    else timer = setTimeout(fn, 300) as unknown as number; // Safari before 18 has no requestIdleCallback
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
  return () => {
    window.removeEventListener("load", go);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (timer !== undefined) clearTimeout(timer);
  };
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

const TABS: { mode: ColorMode; label: string }[] = [
  { mode: "source", label: "By source" },
  { mode: "topic", label: "By topic" },
];

interface Tip {
  i: number;
  x: number;
  y: number;
}

export default function Galaxy() {
  const [data, setData] = useState<GalaxyData | null>(null);
  const [mode, setMode] = useState<"webgl" | "2d" | null>(null);
  const [color, setColor] = useState<ColorMode>("source");
  const [list, setList] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const [theme, setTheme] = useState(0); // bumps when data-theme changes
  const stageRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const colorRef = useRef(color);
  colorRef.current = color;

  const pal = useMemo(
    () => (data && probeRef.current ? palette(probeRef.current, data.items) : null),
    [data, theme],
  );

  // Fetch the data and (when WebGL works) three.js only after load, in an idle callback.
  useEffect(() => {
    let alive = true;
    const cancel = afterLoadIdle(async () => {
      try {
        const webgl = hasWebGL();
        const [res, three] = await Promise.all([
          fetch("/galaxy.json"),
          webgl ? import("./galaxy-webgl.ts").catch(() => null) : null,
        ]);
        if (!res.ok) throw new Error(`galaxy.json: ${res.status}`);
        const g = (await res.json()) as GalaxyData;
        if (!alive || !stageRef.current || !probeRef.current) return;
        const xyz = Float32Array.from(g.items.flatMap((i) => i.p));
        const rgb = palette(probeRef.current, g.items).rgb(colorRef.current);
        let r: Renderer | null = three ? three.createWebGLRenderer(xyz, rgb) : null;
        const m = r ? "webgl" : "2d";
        r ??= create2DRenderer(xyz, rgb);
        sceneRef.current = runScene(stageRef.current, r, {
          reducedMotion: prefersReducedMotion(),
          onHover: (i, x, y) => setTip(i >= 0 ? { i, x, y } : null),
          onOpen: (i) => window.open(g.items[i].url, "_blank", "noopener"),
        });
        setMode(m);
        setData(g);
      } catch {
        // No data, no galaxy: the slot stays an empty box.
      }
    });
    return () => {
      alive = false;
      cancel();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Recolour on tab or theme change.
  useEffect(() => {
    if (pal) sceneRef.current?.setColors(pal.rgb(color));
  }, [pal, color]);

  useEffect(() => {
    const mo = new MutationObserver(() => setTheme((t) => t + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, k: number) => {
    const next = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const j = (next + TABS.length) % TABS.length;
    setColor(TABS[j].mode);
    tabRefs.current[j]?.focus();
  };

  const toggleList = () => {
    sceneRef.current?.clearHover(); // the canvas hides, so no pointerleave will clear it
    setList((v) => !v);
  };

  const items = data?.items ?? [];
  const bySource = (s: GalaxySource) => items.filter((i) => i.source === s);
  const hovered = tip && data ? data.items[tip.i] : null;
  const activeTab = `galaxy-tab-${color}`;

  return (
    <div
      className="galaxy"
      data-galaxy-mode={mode ?? undefined}
      data-galaxy-color={color}
      data-galaxy-ready={data ? "" : undefined}
    >
      <span ref={probeRef} className="galaxy-probe" aria-hidden="true" />
      {data && (
        <div className="galaxy-bar">
          <div className="galaxy-tabs" role="tablist" aria-label="Colour points">
            {TABS.map((t, k) => (
              <button
                key={t.mode}
                ref={(el) => {
                  tabRefs.current[k] = el;
                }}
                type="button"
                role="tab"
                id={`galaxy-tab-${t.mode}`}
                aria-selected={color === t.mode}
                aria-controls="galaxy-panel"
                tabIndex={color === t.mode ? 0 : -1}
                onClick={() => setColor(t.mode)}
                onKeyDown={(e) => onTabKey(e, k)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" className="galaxy-toggle" aria-pressed={list} onClick={toggleList}>
            List view
          </button>
        </div>
      )}
      <div
        className="galaxy-panel"
        id="galaxy-panel"
        role={data ? "tabpanel" : undefined}
        aria-labelledby={data ? activeTab : undefined}
        tabIndex={data && !list ? 0 : undefined}
      >
        <div className="galaxy-stage" ref={stageRef} hidden={list} aria-hidden="true">
          {hovered && pal && tip && (
            <div
              className="galaxy-tip"
              style={{
                left: tip.x,
                top: tip.y,
                // Open towards the centre so the tooltip stays inside the box.
                transform: `translate(${tip.x > (stageRef.current?.clientWidth ?? 0) / 2 ? "calc(-100% - 14px)" : "14px"}, ${
                  tip.y > (stageRef.current?.clientHeight ?? 0) / 2 ? "calc(-100% - 14px)" : "14px"
                })`,
              }}
            >
              <span className="galaxy-tip-title">{hovered.title}</span>
              <span className="galaxy-tip-meta">
                <i style={{ background: pal.css(hovered, color) }} />
                {SOURCE_LABEL[hovered.source]} · {hovered.topic}
              </span>
            </div>
          )}
        </div>
        {data && pal && !list && (
          <div className="galaxy-legend">
            {color === "source" ? (
              <ul>
                {SOURCES.map((s) => (
                  <li key={s}>
                    <i style={{ background: pal.sourceCss(s) }} />
                    {SOURCE_LABEL[s]} <b>{data.provenance.counts[s]}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                <span
                  className="galaxy-hues"
                  aria-hidden="true"
                  style={{ background: `linear-gradient(90deg, ${pal.topics.map(pal.topicCss).join(", ")})` }}
                />
                {pal.topics.length} topics, one hue each · hover a point for its topic
              </p>
            )}
            <p className="galaxy-caption">
              {items.length} items · bge-small-en-v1.5 embeddings · UMAP to 3D
            </p>
          </div>
        )}
        {data && pal && list && (
          <div className="galaxy-list" data-galaxy-list>
            {SOURCES.map((s) => (
              <div key={s} className="galaxy-group">
                <p id={`galaxy-group-${s}`} className="galaxy-group-title">
                  {SOURCE_LABEL[s]} <b>{bySource(s).length}</b>
                </p>
                <ul aria-labelledby={`galaxy-group-${s}`}>
                  {bySource(s).map((i) => (
                    <li key={i.id}>
                      <i style={{ background: pal.css(i, color) }} aria-hidden="true" />
                      <a href={i.url} target="_blank" rel="noopener">
                        {i.title}
                      </a>
                      <span className="galaxy-topic">{i.topic}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
