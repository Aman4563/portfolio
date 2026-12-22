import { defineConfig, devices } from "@playwright/test";

const port = 4321;
// SITE_URL points the run at a deployed site and runs only the smoke test (tests/e2e/smoke.spec.ts), with no local
// server. Without it, the normal suite runs against a local preview build and the smoke test is skipped.
const siteUrl = process.env.SITE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  ...(siteUrl ? { testMatch: "smoke.spec.ts" } : { testIgnore: "smoke.spec.ts" }),
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: siteUrl ?? `http://localhost:${port}`, trace: "on-first-retry" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Headless Chromium has no GPU: pin WebGL2 to ANGLE's SwiftShader backend (Playwright already passes
        // --enable-unsafe-swiftshader), so the galaxy's WebGL path renders the same way locally and in CI.
        launchOptions: { args: ["--use-angle=swiftshader"] },
      },
    },
  ],
  webServer: siteUrl
    ? undefined
    : {
        command: `${process.env.CI ? "" : "npm run build && "}npm run preview -- --port ${port}`,
        url: `http://localhost:${port}`,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
