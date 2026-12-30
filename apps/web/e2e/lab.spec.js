// The whole path, as a customer would live it: a real player, a real failure, a real file.
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { readReport } from "playback-blackbox/format";

const open = async (page) => {
  await page.goto("/lab");
  await expect(page.getByRole("button", { name: "Slow down the internet" })).toBeEnabled({ timeout: 20_000 });
};
const playedFor = (page, seconds) => page.waitForFunction((s) => document.querySelector("video").currentTime > s, seconds, { timeout: 30_000 });
/* A second and a half without a new picture, before the film is over. */
const frozen = (page) =>
  page.waitForFunction(() => {
    const { currentTime } = document.querySelector("video");
    const same = window.lastTime === currentTime;
    window.lastTime = currentTime;
    return same && currentTime > 0 && !document.querySelector("video").ended;
  }, null, { polling: 1500, timeout: 40_000 });

async function report(page) {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Report a problem" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^playback-[\d-]+\.blackbox$/);
  const path = await download.path();
  const bytes = await readFile(path);
  const result = await readReport(new Blob([bytes]));
  expect(result.problems).toEqual([]);
  expect(result.header.trigger).toMatchObject({ type: "report", note: "It froze" });
  expect(JSON.stringify(result)).not.toContain("demo-secret");
  return { ...result, path, bytes, kinds: new Set(result.notes.map((n) => n.k)) };
}
const states = (notes) => notes.filter((n) => n.k === "state").map((n) => n.s);

/** Opens the file on the report page, and returns the answer. */
async function read(page, path) {
  await page.getByRole("link", { name: "Go to the report page" }).click();
  await page.getByLabel("Choose a file").setInputFiles(path);
  await expect(page.getByRole("heading", { name: "How we know" })).toBeVisible();
  return page.getByRole("heading", { level: 1 });
}
async function choose(page, name, fault) {
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("button", { name: fault })).toBeEnabled({ timeout: 20_000 });
}

test("Shaka: missing pieces are in the report", async ({ page }) => {
  await open(page);
  await playedFor(page, 8);
  await page.getByRole("button", { name: "Delete pieces of the video" }).click();
  await frozen(page);
  await page.waitForTimeout(1500);
  const { header, notes, path, bytes } = await report(page);

  expect(header.player.name).toBe("shaka");
  expect(notes.some((n) => n.k === "net" && n.status === 404 && /\/film\/(hi|lo)\/\d+\.mp4$/.test(n.url))).toBe(true);
  expect(notes.some((n) => n.k === "net" && n.type === "video" && n.status === 200)).toBe(true);
  expect(states(notes)).toEqual(expect.arrayContaining(["loading", "playing", "buffering"]));
  // It keeps writing while the picture is frozen.
  const froze = notes.findLast((n) => n.k === "state" && n.s === "buffering").t;
  expect(notes.filter((n) => n.k === "sample" && n.t > froze).length).toBeGreaterThan(1);
  console.log(`Shaka report: ${notes.length} notes, ${bytes.length} bytes, ${Math.round(notes.at(-1).t / 1000)} s`);

  // The same file, on the report page.
  await expect(await read(page, path)).toHaveText("The video froze because a piece of it is missing on the server");
  await expect(page.getByText("4 of 4 checks agree.")).toBeVisible();
  await expect(page.getByText(/^Video piece \d+ wasn’t found \(404\)/).first()).toBeVisible();
});

test("Shaka: a lost connection is in the report", async ({ page }) => {
  await open(page);
  await playedFor(page, 8);
  await page.getByRole("button", { name: "Cut the internet" }).click();
  await frozen(page);
  const { notes, path } = await report(page);
  // No answer at all is status 0, which is different from "not found".
  expect(notes.some((n) => n.k === "net" && n.status === 0 && n.err)).toBe(true);
  expect(notes.some((n) => n.k === "net" && n.status === 404)).toBe(false);
  await expect(await read(page, path)).toHaveText("The video froze because the internet connection was lost");
});

test("Shaka: slow internet is recognised", async ({ page }) => {
  await open(page);
  await playedFor(page, 8);
  await page.getByRole("button", { name: "Slow down the internet" }).click();
  await frozen(page);
  await page.waitForTimeout(9000); // long enough for one slow piece to arrive
  const { path } = await report(page);
  await expect(await read(page, path)).toHaveText(/because the internet was too slow for it$/);
});

test("a live channel that stops is recognised", async ({ page }) => {
  await open(page);
  await choose(page, "Live channel", "Stop the live playlist");
  await page.waitForTimeout(6000);
  await page.getByRole("button", { name: "Stop the live playlist" }).click();
  await frozen(page);
  await page.waitForTimeout(2000);
  const { path } = await report(page);
  await expect(await read(page, path)).toHaveText("The video froze because the live channel stopped sending new pieces");
});

test("a refused licence is recognised, and the same film plays with one", async ({ page }) => {
  await open(page);
  await choose(page, "Copy-protected film", "Refuse the licence");
  await playedFor(page, 2);
  await page.getByRole("button", { name: "Refuse the licence" }).click();
  await page.waitForTimeout(5000);
  const { path } = await report(page);
  await expect(await read(page, path)).toHaveText("The video never started because its copy protection licence was refused");
});

test("plain <video>: a slow connection is in the report", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Film in a plain <video>" }).click();
  await expect(page.getByRole("button", { name: "Slow down the internet" })).toBeEnabled({ timeout: 20_000 });
  await playedFor(page, 2);
  await page.getByRole("button", { name: "Slow down the internet" }).click();
  await frozen(page);
  await page.waitForTimeout(1500);
  const { header, notes, path } = await report(page);

  expect(header.player.name).toBe("video");
  expect(states(notes)).toEqual(expect.arrayContaining(["playing", "buffering"]));
  expect(notes.findLast((n) => n.k === "sample")).toMatchObject({ paused: false });
  expect(notes.findLast((n) => n.k === "sample").buf).toBeLessThan(2); // Chrome waits for a little more than nothing
  await expect(await read(page, path)).toHaveText(/because it arrived too slowly$/);
});

test("notes survive a reload, on one timeline", async ({ page }) => {
  await open(page);
  await playedFor(page, 9);
  await page.reload();
  await expect(page.getByRole("button", { name: "Slow down the internet" })).toBeEnabled({ timeout: 20_000 });
  await playedFor(page, 7);
  const { notes } = await report(page);

  const reload = notes.find((n) => n.k === "page" && n.a === "reload").t;
  expect(notes.some((n) => n.k === "sample" && n.t < reload && n.pos > 8)).toBe(true);
  expect(notes.some((n) => n.k === "sample" && n.t > reload)).toBe(true);
});

for (const width of [390, 760, 1280]) {
  test(`the test page fits at ${width} px`, async ({ page }, info) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath(`lab-${width}.png`), fullPage: true });
  });
}
