import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: process.env.RESQ_BROWSER_BASE_URL || "http://127.0.0.1:5173",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: process.env.RESQ_BROWSER_SERVER
    ? {
        command: process.env.RESQ_BROWSER_SERVER,
        cwd: "..",
        url: "http://127.0.0.1:8000/api/health",
        timeout: 60000,
        reuseExistingServer: false,
      }
    : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
});
