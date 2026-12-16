import { defineConfig, devices } from "@playwright/test";

// Takes the README screenshots:  npm run screenshots
// Needs: docker compose up, seed data, the worker running, and at least one finished scan
// (run `npm run e2e` once, or start a scan by hand).
export default defineConfig({
  testDir: "tests/screenshots",
  timeout: 120_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3417", viewport: { width: 1440, height: 900 } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3417/api/health",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
