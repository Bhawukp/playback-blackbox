// Measures what the recorder costs. Start the website first (npm run dev), then: node packages/recorder/measure.mjs
import { chromium } from "@playwright/test";
import { readReport } from "playback-blackbox/format";
import { Memory } from "./src/memory.ts";

const url = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
// Times every half-second reading, the only work that repeats.
await page.addInitScript(() => {
  const set = window.setInterval;
  window.readings = [];
  window.setInterval = (fn, ms, ...rest) =>
    set(ms !== 500 ? fn : () => {
      const start = performance.now();
      fn();
      window.readings.push(performance.now() - start);
    }, ms, ...rest);
});
const cdp = await page.context().newCDPSession(page);
await page.goto(`${url}/zoo`);
await page.getByRole("button", { name: "Nothing is wrong" }).click();
await page.waitForFunction(() => document.querySelector("video").currentTime > 1);
// Normal and slowed speed take turns, so that a busy moment on this computer can't favour one of them.
const times = { 1: [], 4: [] };
for (let round = 0; round < 3; round++) {
  for (const rate of [1, 4]) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    await page.evaluate(() => {
      const video = document.querySelector("video");
      if (video.currentTime > 25) video.currentTime = 6;
      window.readings.length = 0;
    });
    await page.waitForTimeout(6000);
    times[rate].push(...(await page.evaluate(() => window.readings)));
  }
}
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
const middle = (list) => +list.sort((a, b) => a - b)[list.length >> 1].toFixed(2);
const mean = (list) => +(list.reduce((a, b) => a + b, 0) / list.length).toFixed(2);

await page.getByRole("button", { name: "Report a problem now" }).click();
await page.waitForURL(/\/r#from=/);
// The Bug Zoo's pretend server keeps the report in this browser.
const packed = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await (await fetch(decodeURIComponent(location.hash.slice(6)))).arrayBuffer()))));
const { notes } = await readReport(new Blob([packed]));
const minutes = (notes.at(-1).t - notes[0].t) / 60_000;
const raw = notes.reduce((sum, note) => sum + JSON.stringify(note).length + 1, 0);
await browser.close();

global.gc?.();
const before = process.memoryUsage().heapUsed;
const memory = new Memory();
for (let t = 0; t < 40_000; t++) memory.add({ t, k: "sample", pos: t / 1000, buf: 8.25, paused: false, res: 536, br: 1600000, bw: 23456789, dropped: 0, decoded: t });
global.gc?.();
const full = (process.memoryUsage().heapUsed - before) / 1e6;

console.log({
  "ms per reading": { middle: middle(times[1]), mean: mean(times[1]) },
  "ms per reading, 4x slower processor": { middle: middle(times[4]), mean: mean(times[4]) },
  "KB per minute in memory": +(raw / 1024 / minutes).toFixed(1),
  "KB per minute in the file": +(packed.length / 1024 / minutes).toFixed(1),
  "MB when memory is completely full": global.gc ? +full.toFixed(1) : "run node with --expose-gc",
  "bytes kept": memory.read().join("").length,
});
