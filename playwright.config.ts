import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/**
 * Browser tests against the production build (`npm run build` first), with
 * their own throwaway database and upload folder in `.e2e`.
 */
export default defineConfig({
  testDir: "./e2e",
  // The tests share one database, so they run one after another.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", testMatch: "lifecycle.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", testMatch: "phone.spec.ts", use: { ...devices["Galaxy S9+"] } },
  ],
  webServer: {
    command: `rm -rf .e2e && mkdir -p .e2e && npx next start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { DATABASE_URL: ".e2e/test.db", UPLOAD_DIR: ".e2e/uploads" },
    reuseExistingServer: false,
  },
});
