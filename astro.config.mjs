import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: "https://aman-yadav-ai.vercel.app",
  integrations: [react(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
    // three.js (about 540 kB, 130 kB gzipped) is its own chunk, imported only after load by the galaxy island.
    build: { chunkSizeWarningLimit: 600 },
  },
});
