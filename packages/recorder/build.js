// Builds the files we ship, and stops the build if the package grows past its size limit.
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const LIMIT_KB = 8; // PLAN.md, Phase 1
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const common = { entryPoints: ["src/index.ts"], bundle: true, minify: true, sourcemap: true, define: { __VERSION__: JSON.stringify(version) } };

await Promise.all([
  // For apps with a bundler (Next.js, Vite and so on).
  build({ ...common, format: "esm", target: "es2020", outfile: "dist/index.js" }),
  // Reads report files. Used by the report page, never by viewers.
  build({ ...common, entryPoints: ["src/format.ts"], format: "esm", target: "es2022", outfile: "dist/format.js" }),
  // For a plain <script> tag and old TV browsers. Adds one global: PlaybackBlackbox.
  build({ ...common, format: "iife", globalName: "PlaybackBlackbox", target: "es2017", outfile: "dist/legacy.js" }),
]);

for (const file of ["dist/index.js", "dist/legacy.js"]) {
  const kb = gzipSync(await readFile(file)).length / 1024;
  console.log(`${file}: ${kb.toFixed(2)} KB compressed (limit ${LIMIT_KB} KB)`);
  if (kb > LIMIT_KB) throw new Error(`${file} is over the ${LIMIT_KB} KB limit`);
}
