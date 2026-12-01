import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:3100";

export default defineConfig({
  // Hosted runners take longer through populated cross-module flows; assertions
  // keep their normal deadlines and no tests are retried or skipped.
  timeout: process.env.CI ? 60_000 : 30_000,
  testDir: "./e2e",
  workers: 2,
  use: { baseURL: url, browserName: "chromium", locale: "en-US", contextOptions: { reducedMotion: "reduce" }, trace: "retain-on-failure" },
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3100",
    url,
    env: { PORTAL_SUPABASE_URL: "https://agency-portal.example", PORTAL_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_portal_fixture" },
  },
});
