// The whole way with a real server: the package sends, the server stores, the inbox groups, and the link opens.
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { ADMIN_KEY, PUBLIC_KEY, SERVER } from "../playwright.config.mjs";
import { addPackage } from "./empty.js";

test.describe.configure({ mode: "serial" });

const admin = { Authorization: `Bearer ${ADMIN_KEY}` };
const recordings = new URL("../../../packages/diagnose/tests/recordings/", import.meta.url);
const list = async () => (await (await fetch(`${SERVER}/v1/reports`, { headers: admin })).json()).reports;
const post = async (body) => {
  const answer = await fetch(`${SERVER}/v1/reports`, { method: "POST", body, headers: { "X-Blackbox-Key": PUBLIC_KEY, "X-Blackbox-Id": randomUUID() } });
  expect(answer.status).toBe(201);
};
async function signIn(page, key = ADMIN_KEY) {
  await page.goto("/inbox");
  await page.getByLabel("Address of your server").fill(SERVER.replace("http://", "") + "/");
  await page.getByLabel("Admin key").fill(key);
  await page.getByRole("button", { name: "Open the inbox" }).click();
}

test.beforeEach(async () => {
  for (const { share } of await list()) await fetch(`${SERVER}/v1/reports/${share}`, { method: "DELETE", headers: admin });
});

test("a report from a plain <video> reaches the inbox, and its link opens on another device", async ({ page, browser }) => {
  // A real page: Chrome doesn't let a made-up one call this computer.
  await page.goto("/");
  await addPackage(page);
  await page.evaluate(
    async ([server, key]) => {
      const video = document.body.appendChild(document.createElement("video"));
      const box = PlaybackBlackbox.createBlackbox({ server, key });
      box.attach(video);
      video.src = "/nothing-here.mp4";
      await new Promise((ok) => video.addEventListener("error", ok));
      await box.report({ note: "Nothing <b>plays</b>" });
    },
    [SERVER, PUBLIC_KEY],
  );
  await expect.poll(async () => (await list()).length).toBe(1);

  await signIn(page);
  await expect(page.getByText("“Nothing <b>plays</b>”")).toBeVisible();
  const href = await page.getByRole("link", { name: /^Open report/ }).getAttribute("href");

  // Another device: no key, and the website's own host never learns which report it is.
  const other = await (await browser.newContext()).newPage();
  const asked = [];
  other.on("request", (request) => asked.push(request.url()));
  await other.goto(href);
  await expect(other.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(other.getByText("Nothing <b>plays</b>")).toBeVisible();
  const [{ share }] = await list();
  expect(asked.filter((url) => url.includes(share))).toEqual([`${SERVER}/v1/reports/${share}`]);
});

test("similar reports are together, the newest first, and can be deleted", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const names = await readdir(recordings);
  const missing = names.find((name) => name.includes("missing"));
  const licence = names.find((name) => name.includes("licence"));
  for (const name of [missing, missing, licence]) await post(await readFile(new URL(name, recordings)));
  await post(gzipSync("this isn't a report"));
  // One video froze and the other stopped, but the cause is the same.
  for (const name of names.filter((name) => name.startsWith("connection-lost"))) await post(await readFile(new URL(name, recordings)));

  await signIn(page);
  const groups = page.locator("details");
  await expect(groups).toHaveCount(4);
  await expect(groups.nth(0)).toContainText("internet connection was lost");
  await expect(groups.nth(0)).toContainText("2 reports");
  await expect(groups.nth(1)).toContainText("couldn’t be read");
  await expect(groups.nth(2)).toContainText("1 report");
  await expect(groups.nth(3)).toContainText("a piece of it is missing on the server");
  await expect(groups.nth(3)).toContainText("2 reports");

  await groups.nth(3).locator("summary").click();
  await groups.nth(3).getByRole("button", { name: /^Copy link/ }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/r#from=http.+%2Fv1%2Freports%2F[\w-]{22}$/);

  for (const width of [390, 760, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
  }

  await groups.nth(3).getByRole("button", { name: /^Delete/ }).first().click();
  expect((await list()).length).toBe(6); // it asks first
  await groups.nth(3).getByRole("button", { name: /^Yes, delete/ }).click();
  await expect(groups.nth(3)).toContainText("1 report");
  expect((await list()).length).toBe(5);
});

test("wrong keys, wrong addresses and empty inboxes are explained, and the key can be forgotten", async ({ page }) => {
  const alert = page.getByRole("main").getByRole("alert");
  await signIn(page, "wrong");
  await expect(alert).toContainText("isn’t the admin key");
  await page.getByLabel("Address of your server").fill("http://localhost:1");
  await page.getByRole("button", { name: "Open the inbox" }).click();
  await expect(alert).toContainText("didn’t answer");
  await page.getByLabel("Address of your server").fill("not an address");
  await page.getByRole("button", { name: "Open the inbox" }).click();
  await expect(alert).toContainText("isn’t a web address");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);

  await signIn(page);
  await expect(page.getByRole("heading", { name: "No reports yet" })).toBeVisible();
  await page.reload(); // it is remembered
  await expect(page.getByRole("heading", { name: "No reports yet" })).toBeVisible();
  await page.getByRole("button", { name: "Forget this key" }).click();
  await expect(page.getByLabel("Admin key")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("a link for one viewer switches on their device, and a freeze is sent even as they leave", async ({ page, browser }) => {
  await signIn(page);
  await page.getByLabel("Your page with the video").fill("http://localhost:3126/?film=7");
  await page.getByRole("button", { name: "Make a link" }).click();
  const link = await page.getByText(/blackbox=[A-Z2-9]{6}$/).textContent();
  expect(link).toContain("film=7&blackbox=");

  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(link);
  await addPackage(viewer);
  await viewer.evaluate(
    ([server, key]) => {
      const player = fakePlayer();
      window.box = PlaybackBlackbox.createBlackbox({ server, key });
      box.attach(player);
      window.crash = () => player.dispatchEvent(Object.assign(new Event("error"), { detail: { code: 3016, category: 3, severity: 2 } }));
    },
    [SERVER, PUBLIC_KEY],
  );
  await expect.poll(() => viewer.evaluate(() => localStorage.getItem("blackbox:until"))).not.toBeNull();
  await viewer.evaluate(() => crash());
  await viewer.waitForTimeout(500);
  expect((await list()).length).toBe(0);
  await viewer.goto("about:blank"); // they give up, long before the ten seconds are over
  await expect.poll(async () => (await list()).length).toBe(1);
});

test("damaged and old links get a clear answer", async ({ page }) => {
  const alert = page.getByRole("main").getByRole("alert");
  const from = (address) => `/r#from=${encodeURIComponent(address)}`;
  await page.goto(from(`${SERVER}/v1/reports/AAAAAAAAAAAAAAAAAAAAAA`));
  await expect(alert).toContainText("doesn’t exist any more");
  for (const bad of ["javascript:alert(1)//v1/reports/x", "https://user:pass@example.com/v1/reports/x", "https://example.com/other", ""]) {
    await page.goto("/r");
    await page.goto(from(bad));
    await expect(alert, bad).toContainText("damaged");
  }
});
