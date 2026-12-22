import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

// The production origin, kept here only: the canonical link, Open Graph and JSON-LD URLs, the sitemap, robots.txt
// (src/pages/robots.txt.ts) and the link check (scripts/linkcheck.ts) all read it.
export const SITE = "https://aman-yadav-ai.vercel.app";

export default defineConfig({
  site: SITE,
  // The page's own styles are in the HTML, so the first paint waits for no second request.
  build: { inlineStylesheets: "always" },
  // /og exists only to be screenshotted into public/og.png (scripts/og.ts).
  integrations: [sitemap({ filter: (page) => new URL(page).pathname !== "/og/" })],
  vite: {
    // Scripts and fonts are always files, never inlined: the content security policy allows no inline script.
    build: { assetsInlineLimit: 0 },
  },
});
