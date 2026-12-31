// How the package sends reports, against a pretend server that misbehaves on command.
import { expect, test } from "@playwright/test";
import { readReport } from "playback-blackbox/format";
import { openEmpty } from "./empty.js";

/** Answers with each status in turn, then with the last one for ever. "down" means no answer at all. */
async function serve(page, ...statuses) {
  const got = [];
  await page.unroute("**/box/v1/reports");
  await page.route("**/box/v1/reports", async (route) => {
    const request = route.request();
    got.push({ id: request.headers()["x-blackbox-id"], key: request.headers()["x-blackbox-key"], body: request.postDataBuffer() });
    const status = statuses.length > 1 ? statuses.shift() : statuses[0];
    if (status === "down") return route.abort();
    return route.fulfill({ status, json: { share: "x" } });
  });
  return got;
}
/** Attaches a pretend player and leaves the parts on `window`. */
const start = (page, options = {}) =>
  page.evaluate((options) => {
    window.player = fakePlayer();
    window.box = PlaybackBlackbox.createBlackbox({ server: "/box/", key: "pub", ...options });
    window.detach = box.attach(player);
    window.crash = () => player.dispatchEvent(Object.assign(new Event("error"), { detail: { code: 3016, category: 3, severity: 2 } }));
  }, options);
const report = (page) => page.evaluate(() => box.report({ note: "It froze" }));
const kept = (page) => page.evaluate(async () => (await readStore("reports")).map(({ text, auto }) => ({ empty: !text, auto })));
/** An error, and then the page's player goes away, which finishes the report at once. */
const crashAndFinish = async (page) => {
  await page.evaluate(() => crash());
  await page.waitForTimeout(300);
  await page.evaluate(() => detach());
};

test("a report arrives complete, with the public key, and isn't kept", async ({ page }) => {
  await openEmpty(page);
  const got = await serve(page, 201);
  await start(page);
  await report(page);
  await expect.poll(() => got.length).toBe(1);
  expect(got[0].key).toBe("pub");
  const { header, problems } = await readReport(new Blob([got[0].body]));
  expect(problems).toEqual([]);
  expect(header.trigger.note).toBe("It froze");
  await expect.poll(() => kept(page)).toEqual([]);
});

test("on-demand sends nothing until somebody reports", async ({ page }) => {
  await openEmpty(page);
  const got = await serve(page, 201);
  await start(page);
  await crashAndFinish(page);
  await page.waitForTimeout(800);
  expect(got.length).toBe(0);
  expect(await kept(page)).toEqual([]);
});

test("a busy server gets it later, with the same id", async ({ page }) => {
  await openEmpty(page);
  const got = await serve(page, 503, 429, 201);
  await start(page);
  await report(page);
  await expect.poll(() => got.length, { timeout: 25_000 }).toBe(3);
  expect(new Set(got.map((g) => g.id)).size).toBe(1);
  await expect.poll(() => kept(page)).toEqual([]);
  await page.waitForTimeout(1000);
  expect(got.length).toBe(3);
});

test("without internet it waits on the device, and goes when the internet is back", async ({ page, context }) => {
  await openEmpty(page);
  const got = await serve(page, "down", 201);
  await start(page);
  await context.setOffline(true);
  await report(page); // it is safe now, so this doesn't wait for the internet
  expect((await kept(page)).length).toBe(1);
  const before = got.length;
  await page.waitForTimeout(300);
  await context.setOffline(false);
  await expect.poll(() => got.length, { timeout: 3000 }).toBeGreaterThan(before);
  await expect.poll(() => kept(page), { timeout: 15_000 }).toEqual([]);
});

test("closing the page doesn't lose it: the next visit sends it", async ({ page }) => {
  await openEmpty(page);
  const lost = await serve(page, "down");
  await start(page);
  await report(page);
  await expect.poll(() => lost.length).toBeGreaterThan(0);
  await openEmpty(page);
  const got = await serve(page, 201);
  await start(page);
  await expect.poll(() => got.length).toBe(1);
  expect(got[0].id).toBe(lost[0].id);
  await expect.poll(() => kept(page)).toEqual([]);
});

test("a report for one server never goes to another", async ({ page }) => {
  await openEmpty(page);
  await serve(page, "down");
  await start(page);
  await report(page);
  await openEmpty(page);
  const other = [];
  await page.route("**/other/**", (route) => (other.push(1), route.fulfill({ status: 201, json: {} })));
  await start(page, { server: "/other" });
  await page.waitForTimeout(1000);
  expect(other.length).toBe(0);
});

test("a refused report isn't tried for ever, and the developer is told", async ({ page }) => {
  await openEmpty(page);
  const warnings = [];
  page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
  const got = await serve(page, 401);
  await start(page);
  await report(page);
  await expect.poll(() => warnings.join()).toContain("Check the public key");
  await expect.poll(() => kept(page)).toEqual([]);
  expect(got.length).toBe(1);
});

test("it still sends when the browser stores nothing", async ({ page }) => {
  await openEmpty(page);
  await page.evaluate(() => (IDBFactory.prototype.open = () => { throw new Error("blocked"); }));
  const got = await serve(page, 201);
  await start(page);
  await report(page);
  await expect.poll(() => got.length).toBe(1);
});

test("automatic sends once per trouble, and five a day at most", async ({ page }) => {
  await openEmpty(page);
  const got = await serve(page, 201);
  for (let i = 0; i < 7; i++) {
    await start(page, { mode: "automatic" });
    await crashAndFinish(page);
    await page.waitForTimeout(300);
  }
  await expect.poll(() => got.length).toBe(5);
  expect(new Set(got.map((g) => g.id)).size).toBe(5);
  // Only empty shells are left, for counting. A viewer's own report isn't limited by them.
  await expect.poll(() => kept(page)).toEqual(Array(5).fill({ empty: true, auto: true }));
  await start(page, { mode: "automatic" });
  await report(page);
  await expect.poll(() => got.length).toBe(6);
});

test("a viewer who leaves during a freeze still gets their report through", async ({ page }) => {
  await openEmpty(page);
  const got = await serve(page, 201);
  await start(page, { mode: "automatic" });
  await page.evaluate(() => crash());
  await page.waitForTimeout(500);
  expect(got.length).toBe(0); // not finished yet
  await openEmpty(page);
  await start(page, { mode: "automatic" });
  // The next visit waits 15 seconds, in case the first page is still busy with it in another tab.
  await expect.poll(() => got.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(new Set(got.map((g) => g.id)).size).toBe(1); // twice is fine, because the server knows it by its id
});

test("a one-viewer code switches on this device only, and lasts", async ({ page }) => {
  let left = 3_600_000;
  const asked = [];
  await page.route("**/box/v1/codes/*", (route) => {
    asked.push([route.request().url().split("/").pop(), route.request().headers()["x-blackbox-key"]]);
    return left ? route.fulfill({ json: { left } }) : route.fulfill({ status: 404, json: {} });
  });
  const until = () => page.evaluate(() => Number(localStorage.getItem("blackbox:until")));
  const got = await serve(page, 201);

  // Off is off, also with a code.
  await openEmpty(page, "?blackbox=ABC234");
  await start(page, { mode: "off" });
  await page.waitForTimeout(300);
  expect(asked).toEqual([]);

  await start(page);
  await expect.poll(until).toBeGreaterThan(0);
  expect(asked).toEqual([["ABC234", "pub"]]);
  await crashAndFinish(page);
  await expect.poll(() => got.length).toBe(1);

  // The next visit has no code in its address.
  await openEmpty(page);
  await start(page);
  await crashAndFinish(page);
  await expect.poll(() => got.length).toBe(2);

  // Its time is over.
  await page.evaluate(() => localStorage.setItem("blackbox:until", Date.now() - 1));
  left = 0;
  await openEmpty(page, "?blackbox=OLD234");
  await start(page);
  await crashAndFinish(page);
  await page.waitForTimeout(500);
  expect(got.length).toBe(2);
});
