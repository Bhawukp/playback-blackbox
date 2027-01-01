// The whole path, as a customer would live it: a real player, a real failure, a real report.
import { expect, test } from "@playwright/test";
import { readReport } from "playback-blackbox/format";

const headline = (page) => page.getByRole("heading", { level: 1 });
const playedFor = (page, seconds) => page.waitForFunction((s) => document.querySelector("video").currentTime > s, seconds, { timeout: 30_000 });
const states = (notes) => notes.filter((n) => n.k === "state").map((n) => n.s);

async function pick(page, name) {
  await page.goto("/zoo");
  await page.getByRole("button", { name }).click();
}
/** Presses the button as soon as the viewer sees it. The report opens by itself, and we look inside it as well. */
async function report(page, button = "Report a problem") {
  await page.getByRole("button", { name: button, exact: true }).click({ timeout: 50_000 });
  await expect(page).toHaveURL(/\/r#from=/, { timeout: 15_000 });
  await expect(page.getByText("never uploaded")).toBeVisible();
  const bytes = await page.evaluate(async () => {
    const address = decodeURIComponent(location.hash.slice("#from=".length));
    return [...new Uint8Array(await (await fetch(address)).arrayBuffer())];
  });
  const result = await readReport(new Blob([new Uint8Array(bytes)]));
  expect(result.problems).toEqual([]);
  expect(result.header.trigger).toMatchObject({ type: "report", note: "It froze" });
  expect(JSON.stringify(result)).not.toContain("demo-secret");
  return { ...result, size: bytes.length };
}

test("a missing piece", async ({ page }) => {
  await pick(page, /A piece of the film is missing/);
  const { header, notes, size } = await report(page);
  expect(header.player.name).toBe("shaka");
  expect(notes.some((n) => n.k === "net" && n.status === 404 && /\/film\/(hi|lo)\/\d+\.mp4$/.test(n.url))).toBe(true);
  expect(notes.some((n) => n.k === "net" && n.type === "video" && n.status === 200)).toBe(true);
  expect(states(notes)).toEqual(expect.arrayContaining(["loading", "playing", "buffering"]));
  // It keeps writing while the picture is frozen.
  const froze = notes.findLast((n) => n.k === "state" && n.s === "buffering").t;
  expect(notes.filter((n) => n.k === "sample" && n.t > froze).length).toBeGreaterThan(1);
  console.log(`Shaka report: ${notes.length} notes, ${size} bytes, ${Math.round(notes.at(-1).t / 1000)} s`);
  await expect(headline(page)).toHaveText(/because a piece of it is missing on the server$/);
  await expect(page.getByText("4 of 4 checks agree.")).toBeVisible();
});

test("slow internet", async ({ page }) => {
  await pick(page, /The internet is too slow/);
  await report(page);
  await expect(headline(page)).toHaveText(/because (the internet was too slow for it|a piece of it arrived too slowly)$/);
});

test("no internet", async ({ page }) => {
  await pick(page, /The internet goes away/);
  const { notes } = await report(page);
  // No answer at all is status 0, which is different from "not found".
  expect(notes.some((n) => n.k === "net" && n.status === 0 && n.err)).toBe(true);
  expect(notes.some((n) => n.k === "net" && n.status === 404)).toBe(false);
  await expect(headline(page)).toHaveText(/because the internet connection was lost$/);
});

test("a stuck live channel", async ({ page }) => {
  await pick(page, /A live channel gets stuck/);
  await report(page);
  await expect(headline(page)).toHaveText(/because the live channel stopped sending new pieces$/);
});

test("a refused licence", async ({ page }) => {
  await pick(page, /The copy protection says no/);
  await report(page);
  await expect(headline(page)).toHaveText(/never started because its copy protection licence was refused$/);
});

test("slow internet in a plain <video>", async ({ page }) => {
  await pick(page, /plain <video>/);
  const { header, notes } = await report(page);
  expect(header.player.name).toBe("video");
  expect(states(notes)).toEqual(expect.arrayContaining(["playing", "buffering"]));
  expect(notes.findLast((n) => n.k === "sample").buf).toBeLessThan(2); // Chrome waits for a little more than nothing
  await expect(headline(page)).toHaveText(/because it arrived too slowly$/);
});

test("a healthy film stays healthy, also after a broken one", async ({ page }) => {
  await pick(page, /The internet goes away/);
  await expect(page.getByRole("heading", { name: "It’s broken now" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Nothing is wrong/ }).click();
  await playedFor(page, 16); // longer than what was saved ahead
  const { notes } = await report(page, "Report a problem now");
  expect(notes.some((n) => n.k === "net" && n.status !== 200)).toBe(false);
  await expect(headline(page)).toHaveText("The video didn’t freeze");
  await page.getByRole("link", { name: "Break another film" }).click();
  await expect(headline(page)).toHaveText("The Bug Zoo");
});

test("notes survive a reload, on one timeline", async ({ page }) => {
  await pick(page, /Nothing is wrong/);
  await playedFor(page, 9);
  await page.reload();
  await page.getByRole("button", { name: /Nothing is wrong/ }).click();
  await playedFor(page, 7);
  const { notes } = await report(page, "Report a problem now");
  const reload = notes.find((n) => n.k === "page" && n.a === "reload").t;
  expect(notes.some((n) => n.k === "sample" && n.t < reload && n.pos > 8)).toBe(true);
  expect(notes.some((n) => n.k === "sample" && n.t > reload)).toBe(true);
});
