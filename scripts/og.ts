// Takes the picture of the share card (/og, src/pages/og.astro) into public/og.png, and draws the home screen icon from
// the favicon. `npm run og` builds first; this script only serves dist/. Commit the results.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";

const PORT = 4329;
const URL = `http://localhost:${PORT}/og/`;
const OUT = "public/og.png";
const ICON = "public/icon-180.png";

if (!existsSync("dist/og/index.html")) {
  console.error("dist/og/index.html is missing: run npm run build first (npm run og does).");
  process.exit(1);
}

// A foreground preview server of our own (--ignore-lock: not tracked by `astro preview stop`), stopped at the end.
const server = spawn(process.execPath, ["node_modules/astro/bin/astro.mjs", "preview", "--port", String(PORT), "--ignore-lock"], {
  stdio: "ignore",
});

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(URL)).ok) return;
    } catch {
      // not listening yet
    }
    await sleep(250);
  }
  throw new Error(`no answer from ${URL}`);
}

try {
  await waitForServer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    });
    await page.goto(URL, { waitUntil: "load" });
    // Every face on the card must be the real web font, not a fallback: load() resolves to [] for an unknown family.
    const faces = ["400 30px 'Hanken Grotesk'", "600 23px 'Hanken Grotesk'", "700 104px 'Hanken Grotesk'"];
    const missing = await page.evaluate(async (list) => {
      const out: string[] = [];
      for (const f of list) if ((await document.fonts.load(f, "Making 98%")).length === 0) out.push(f);
      await document.fonts.ready;
      return out;
    }, faces);
    if (missing.length) throw new Error(`fonts did not load: ${missing.join(", ")}`);
    await page.locator("[data-og-card]").screenshot({ path: OUT });
    const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
    // Phones cut the corners themselves, so the square is filled.
    const svg = readFileSync("public/favicon.svg", "utf8").replace(' rx="7"', "");
    await icon.setContent(`<style>body{margin:0}svg{display:block;width:180px}</style>${svg}`);
    await icon.screenshot({ path: ICON });
    console.log(`wrote ${OUT} and ${ICON}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
