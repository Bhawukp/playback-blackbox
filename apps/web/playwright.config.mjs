import { defineConfig } from "@playwright/test";

const env = { NEXT_DIST_DIR: ".next-e2e" };

export default defineConfig({
  testDir: "./e2e",
  workers: 2,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3126",
    // Real Chrome: Playwright's bundled Chromium can't play H.264 video.
    channel: "chrome",
    trace: "retain-on-failure",
  },
  webServer: { command: "npx next build && npx next start -p 3126", url: "http://localhost:3126", timeout: 300_000, env },
});
