import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

// The production origin, kept here only: the canonical link, Open Graph and JSON-LD URLs, the sitemap, robots.txt
// (src/pages/robots.txt.ts) and the link check (scripts/linkcheck.ts) all read it.
export const SITE = "https://aman-yadav-ai.vercel.app";

export default defineConfig({
  site: SITE,
  // The stylesheets go into the HTML instead of render-blocking requests. Measured with Lighthouse 13.9 mobile (lhci):
  // once /404 and /og exist Astro splits the CSS into two files, and inlining them takes FCP and LCP from about 1055 ms
  // to about 960 ms, with the hero h1 painted in the first frame in every run.
  build: { inlineStylesheets: "always" },
  // /og exists only to be screenshotted into public/og.png (scripts/og.ts).
  integrations: [react(), sitemap({ filter: (page) => new URL(page).pathname !== "/og/" })],
  vite: {
    plugins: [tailwindcss()],
    // three.js (about 540 kB, 130 kB gzipped) is its own chunk, imported only after load by the galaxy island.
    build: { chunkSizeWarningLimit: 600 },
  },
});
