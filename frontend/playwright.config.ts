import { defineConfig, devices } from "@playwright/test";

const liveBaseUrl = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "./e2e",

  fullyParallel: !liveBaseUrl,

  forbidOnly: !!process.env.CI,

  retries: process.env.CI ? 2 : 0,

  workers: liveBaseUrl ? 1 : process.env.CI ? 1 : undefined,

  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],

  use: {
    baseURL: liveBaseUrl ?? "http://127.0.0.1:4173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },

  ...(liveBaseUrl
    ? {}
    : {
        webServer: {
          command: "npm run preview -- --host 127.0.0.1 --port 4173",
          url: "http://127.0.0.1:4173",
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      }),

  projects: process.env.PLAYWRIGHT_BROWSER_MATRIX ? [
    { name: "chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "edge", use: { ...devices["Desktop Edge"], channel: "msedge" } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ] : [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
