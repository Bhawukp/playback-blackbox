import js from "@eslint/js";
import nextVitals from "eslint-config-next/core-web-vitals";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["**/dist/**", "**/.next/**", "**/.next-e2e/**", "**/.wrangler/**", "**/test-results/**", "**/playwright-report/**", "**/next-env.d.ts", "prototype/**", ".films/**"]),
  js.configs.recommended,
  { rules: { "no-undef": "off" } },
  { files: ["packages/**/*.ts"], extends: [tseslint.configs.recommended] },
  {
    // The package must never pull in a player. Users bring their own.
    files: ["packages/recorder/src/**"],
    rules: { "no-restricted-imports": ["error", { patterns: ["shaka-player*", "hls.js*", "react*"] }] },
  },
  { files: ["apps/web/**/*.{js,mjs}"], extends: [nextVitals], settings: { next: { rootDir: "apps/web" } } },
]);
