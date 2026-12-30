// The package alone, from a script tag, on an empty page. No website code is involved.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { readReport } from "playback-blackbox/format";

const path = fileURLToPath(new URL("../../../packages/recorder/dist/legacy.js", import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.route("**/empty", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Empty</title>" }));
  await page.goto("/empty");
  await page.addScriptTag({ path });
  await page.evaluate(() => {
    window.fakePlayer = () =>
      Object.assign(new EventTarget(), { getMediaElement: () => null, getStats: () => ({}), isBuffering: () => false, isLive: () => false });
    window.readStore = async (name) => {
      // Opening a database that isn't there would create it, empty.
      if (!(await indexedDB.databases()).some((db) => db.name === "playback-blackbox")) return [];
      return new Promise((ok) => {
        const request = indexedDB.open("playback-blackbox");
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => (db.close(), ok(all.result));
        };
      });
    };
  });
});

test("a mistake of ours never reaches the player", async ({ page }) => {
  const errors = [];
  const warnings = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
  const survived = await page.evaluate(async () => {
    const boom = () => {
      throw new Error("boom");
    };
    const player = Object.assign(new EventTarget(), { getMediaElement: () => null, getStats: boom, isBuffering: boom, isLive: boom });
    const box = PlaybackBlackbox.createBlackbox();
    const detach = box.attach(player);
    let heard = 0;
    player.addEventListener("loaded", () => heard++);
    player.dispatchEvent(new Event("loaded"));
    player.dispatchEvent(new Event("downloadcompleted"));
    for (const bad of [{}, { getMediaElement: boom, getStats: boom }, null, undefined]) box.attach(bad)();
    await new Promise((ok) => setTimeout(ok, 1200));
    detach();
    return heard;
  });
  expect(survived).toBe(1);
  expect(errors).toEqual([]);
  expect(warnings.length).toBeGreaterThan(0);
  expect(warnings.length).toBeLessThan(5); // it doesn't fill the console
});

test("detaching leaves nothing behind", async ({ page }) => {
  const left = await page.evaluate(() => {
    let listening = 0;
    let timers = 0;
    for (const target of [window, document]) {
      const { addEventListener: add, removeEventListener: remove } = target;
      target.addEventListener = (...a) => (listening++, add.apply(target, a));
      target.removeEventListener = (...a) => (listening--, remove.apply(target, a));
    }
    const { setInterval: set, clearInterval: clear } = window;
    window.setInterval = (...a) => (timers++, set(...a));
    window.clearInterval = (...a) => (timers--, clear(...a));
    const video = document.createElement("video");
    const { addEventListener: add, removeEventListener: remove } = video;
    video.addEventListener = (...a) => (listening++, add.apply(video, a));
    video.removeEventListener = (...a) => (listening--, remove.apply(video, a));

    const box = PlaybackBlackbox.createBlackbox();
    const first = box.attach(video);
    const during = { listening, timers };
    const second = box.attach(video); // React attaches twice in development
    first(); // an old detach must not stop the new recording
    const still = { listening, timers };
    second();
    second();
    return { during, still, after: { listening, timers } };
  });
  expect(left.during.timers).toBe(1);
  expect(left.during.listening).toBeGreaterThan(5);
  expect(left.still).toEqual(left.during);
  expect(left.after).toEqual({ listening: 0, timers: 0 });
});

test("off writes nothing, and on-demand keeps notes but no reports", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const run = async (mode) => {
      const player = fakePlayer();
      const box = PlaybackBlackbox.createBlackbox({ mode });
      const detach = box.attach(player);
      const error = Object.assign(new Event("error"), { detail: { code: 3016, category: 3, severity: 2 } });
      player.dispatchEvent(error);
      if (mode === "off") await box.report();
      detach();
      await new Promise((ok) => setTimeout(ok, 500));
      return [(await readStore("notes")).length, (await readStore("reports")).length];
    };
    return { off: await run("off"), onDemand: await run("on-demand") };
  });
  expect(result.off).toEqual([0, 0]);
  expect(result.onDemand[0]).toBeGreaterThan(0);
  expect(result.onDemand[1]).toBe(0);
});

test("automatic saves a serious error at once, then what followed, and stops at five a day", async ({ page }) => {
  test.setTimeout(60_000);
  const result = await page.evaluate(async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const crash = (player) => player.dispatchEvent(Object.assign(new Event("error"), { detail: { code: 3016, category: 3, severity: 2 } }));
    const player = fakePlayer();
    const box = PlaybackBlackbox.createBlackbox({ mode: "automatic" });
    box.attach(player);
    crash(player);
    crash(player); // the same trouble, not a second report
    await wait(600);
    const first = await readStore("reports");
    await wait(2000);
    player.dispatchEvent(Object.assign(new Event("buffering"), { buffering: false }));
    await wait(8500);
    const later = await readStore("reports");
    for (let i = 0; i < 7; i++) {
      const next = fakePlayer();
      const stop = PlaybackBlackbox.createBlackbox({ mode: "automatic" }).attach(next);
      crash(next);
      await wait(200);
      stop();
      await wait(100);
    }
    return { first: first.map((r) => r.text), later: later.map((r) => r.text), total: (await readStore("reports")).length };
  });
  expect(result.first.length).toBe(1);
  expect(result.later.length).toBe(1);
  expect(JSON.parse(result.first[0].split("\n")[0]).trigger.type).toBe("error");
  expect(result.later[0].length).toBeGreaterThan(result.first[0].length);
  expect(result.later[0]).toContain('"paused"');
  expect(result.total).toBe(5);
});

test("a paused video doesn't fill the memory, and a frozen one is still written down", async ({ page }) => {
  const count = await page.evaluate(async () => {
    const kept = async (paused) => {
      const video = Object.assign(new EventTarget(), { currentTime: 5, buffered: { length: 0 }, paused, readyState: 0, currentSrc: "" });
      const stop = PlaybackBlackbox.createBlackbox().attach(video);
      const before = (await readStore("notes")).flatMap((part) => part.lines).filter((line) => line.k === "sample").length;
      await new Promise((ok) => setTimeout(ok, 3200));
      stop();
      await new Promise((ok) => setTimeout(ok, 300));
      return (await readStore("notes")).flatMap((part) => part.lines).filter((line) => line.k === "sample").length - before;
    };
    return { paused: await kept(true), frozen: await kept(false) };
  });
  expect(count.paused).toBe(1);
  expect(count.frozen).toBeGreaterThanOrEqual(5);
});

test("the very last note before a reload is kept, once", async ({ page }) => {
  await page.evaluate(() => {
    const player = fakePlayer();
    PlaybackBlackbox.createBlackbox().attach(player);
    // The reload starts in the same moment, before anything can be written to the database.
    player.dispatchEvent(new Event("gapjumped"));
    location.reload();
  });
  await page.waitForFunction(() => !window.PlaybackBlackbox);
  await page.waitForLoadState();
  await page.addScriptTag({ path });
  const waiting = page.waitForEvent("download");
  await page.evaluate(() => {
    const player = Object.assign(new EventTarget(), { getMediaElement: () => null, getStats: () => ({}), isBuffering: () => false, isLive: () => false });
    const box = PlaybackBlackbox.createBlackbox();
    box.attach(player);
    return box.report();
  });
  const { notes, problems } = await readReport(new Blob([await readFile(await (await waiting).path())]));
  expect(problems).toEqual([]);
  expect(notes.map((note) => note.k)).toEqual(["gap", "page", "report"]);
});
