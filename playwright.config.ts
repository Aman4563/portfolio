import { defineConfig, devices } from "@playwright/test";

const port = 4321;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${port}`, trace: "on-first-retry" },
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
  webServer: {
    command: `${process.env.CI ? "" : "npm run build && "}npm run preview -- --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
