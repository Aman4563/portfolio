/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// Astro's Vite pipeline, so tests/component can render .astro components with the container API. Plain unit tests run
// the same way they did under a bare Vitest config.
export default getViteConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/component/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
  },
});
