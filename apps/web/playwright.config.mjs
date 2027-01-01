import { createHash } from "node:crypto";
import { defineConfig } from "@playwright/test";

// The empty values keep a real server from .env.local out of the tests.
const env = { NEXT_DIST_DIR: ".next-e2e", NEXT_PUBLIC_BLACKBOX_SERVER: "", NEXT_PUBLIC_BLACKBOX_KEY: "" };
// E2E_REUSE=1 uses servers that are already running, for quick repeats. They must be running the latest code.
const reuseExistingServer = Boolean(process.env.E2E_REUSE);

/* The browser tests have their own server, with keys that work nowhere else. */
export const SERVER = "http://localhost:3130";
export const PUBLIC_KEY = "public-e2e";
export const ADMIN_KEY = "admin-e2e";
const store = "--persist-to .wrangler/e2e";
const keys = `--var PUBLIC_KEY:${PUBLIC_KEY} --var ADMIN_KEY_HASH:${createHash("sha256").update(ADMIN_KEY).digest("hex")}`;

export default defineConfig({
  testDir: "./e2e",
  // Each worker plays real video. More than two starve a laptop and make timings unreliable.
  workers: 2,
  fullyParallel: true,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3126",
    // Real Chrome: Playwright's bundled Chromium can't play H.264 video.
    channel: "chrome",
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "npx next build && npx next start -p 3126", url: "http://localhost:3126", timeout: 300_000, env, reuseExistingServer },
    {
      command: `npx wrangler d1 migrations apply DB --local ${store} && npx wrangler dev --port 3130 ${store} ${keys}`,
      cwd: "../server",
      url: `${SERVER}/health`,
      timeout: 120_000,
      reuseExistingServer,
      env: { CI: "1", WRANGLER_SEND_METRICS: "false" },
    },
  ],
});
