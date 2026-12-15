import { defineConfig, devices } from "@playwright/test";

const PORT = 3417; // same unusual port as the dev server

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000, // a scan can take a while
  expect: { timeout: 10_000 },
  workers: 1, // the tests share one database and run in file-name order
  fullyParallel: false,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Starts the web app if it is not running yet. The WORKER must already be running
  // (python -m cloudsentinel.worker), because scans are done by the worker.
  webServer: {
    command: "npm run dev",
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
