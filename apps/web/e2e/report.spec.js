// The report page: opening files, reading them, and surviving bad ones.
import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";

const header = {
  v: 1,
  id: "abc",
  startedAt: "2026-12-30T10:00:00.000Z",
  sdk: "0.1.0",
  player: { name: "shaka", version: "v5.4.0" },
  device: { ua: "Mozilla/5.0 (Linux; Android 16) Chrome/159.0.0.0 Mobile Safari/537.36", class: "mobile", screen: [412, 915] },
  trigger: { type: "report", t: 20000, note: "It froze" },
};
const file = (lines, name = "test.blackbox") => ({
  name,
  mimeType: "application/octet-stream",
  buffer: gzipSync(lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n")),
});
const BROKEN = "The video froze because a piece of it is missing on the server";
const headline = (page) => page.getByRole("heading", { level: 1 });
const slider = (page) => page.getByRole("slider", { name: "Moment in the recording" });

async function openExample(page) {
  await page.goto("/r#example");
  await expect(headline(page)).toHaveText(BROKEN);
}

test("the home page leads to an example that explains itself", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See an example report" }).click();
  await expect(headline(page)).toHaveText(BROKEN);
  await expect(headline(page)).toBeFocused();
  await expect(page.getByRole("heading", { name: "How to fix it" })).toBeVisible();
  await expect(page.getByText("4 of 4 checks agree.")).toBeVisible();
  await expect(page.getByText("This isn’t a live channel.")).toBeVisible();
  // It opens at the freeze.
  await expect(page.getByRole("figure")).toContainText("Frozen");
});

test("a file can be dropped anywhere, and is never uploaded", async ({ page }) => {
  await page.goto("/r");
  const sent = [];
  page.on("request", (request) => request.method() !== "GET" && sent.push(request.url()));
  const { buffer } = file([header, { t: 0, k: "state", s: "playing" }, { t: 5000, k: "report" }]);
  const data = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "dropped.blackbox"));
    return transfer;
  }, [...buffer]);
  await page.dispatchEvent("h1", "dragover", { dataTransfer: data });
  await expect(page.getByText("Let go to open it")).toBeVisible();
  await page.dispatchEvent("h1", "drop", { dataTransfer: data });
  await expect(headline(page)).toHaveText("The video didn’t freeze");
  await expect(page.getByText("dropped.blackbox")).toBeVisible();
  await expect(page.getByText("Chrome 159 on Android")).toBeVisible();
  expect(sent).toEqual([]);
});

test("wrong files get a clear answer, and the next one still opens", async ({ page }) => {
  await page.goto("/r");
  const choose = page.getByLabel("Choose a file");
  for (const [wrong, answer] of [
    [{ name: "a.blackbox", mimeType: "text/plain", buffer: Buffer.from("hello") }, /isn't a Black Box report/],
    [{ name: "b.blackbox", mimeType: "text/plain", buffer: gzipSync(Buffer.alloc(40_000_000, 32)) }, /too big/],
    [file([{ ...header, v: 9 }]), /newer version/],
    [file([header]), /no notes/],
  ]) {
    await choose.setInputFiles(wrong);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(answer);
  }
  await choose.setInputFiles(file([header, { t: 0, k: "state", s: "playing" }]));
  await expect(headline(page)).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("a hostile file is shown as plain text and can't break the page or the ticket", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/r");
  const evil = "<img src=x onerror=\"window.hacked=1\">\n# @everyone [x](javascript:alert(1)) `\u202e" + "W".repeat(5000);
  const odd = { deep: [{}], toString: 1 };
  await page.getByLabel("Choose a file").setInputFiles(
    file([
      { ...header, id: evil, sdk: evil, player: { name: evil, version: odd }, device: { ua: odd, class: "__proto__", screen: [evil, 1] }, trigger: { type: evil, t: 1, note: evil } },
      { t: 0, k: "start", s: odd, res: evil },
      { t: 1, k: "state", s: evil },
      { t: 2, k: evil, x: evil },
      { t: 3, k: "net", type: evil, url: evil, status: evil, err: odd },
      { t: 4, k: "sample", pos: 1, buf: -1e300, res: 1e300 },
      { t: 5, k: "sample", pos: 1e300, buf: 1e300, res: null },
      { t: 6, k: "error", code: 1e300, from: evil },
      { t: 9e10, k: "report" },
      "{broken",
    ]),
  );
  await expect(headline(page)).toBeVisible();
  await page.getByRole("heading", { name: "The full notes" }).click();
  await page.getByRole("button", { name: "Everything" }).click();
  await expect(page.getByText(/One line was damaged/)).toBeVisible();
  await page.getByRole("button", { name: "Play the notes" }).click();

  await page.getByRole("button", { name: "Copy as a bug ticket" }).click();
  await expect(page.getByText("Bug ticket copied")).toBeVisible();
  const ticket = await page.evaluate(() => navigator.clipboard.readText());
  for (const line of ticket.split("\n")) {
    expect(line).not.toMatch(/^\s*# @everyone/);
    // Outside code spans, nothing from the file is left.
    expect(line.replace(/`[^`]*`/g, "")).not.toMatch(/@everyone|<img|javascript/);
  }
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("the keyboard moves through the recording", async ({ page }) => {
  await openExample(page);
  await slider(page).focus();
  await page.keyboard.press("Home");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^0:00, loading/);
  await expect(page.getByRole("figure")).toContainText("Loading");
  await page.keyboard.press("End");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^0:2\d, frozen/);

  // Evidence leads to its moment.
  await page.getByRole("button", { name: "Show the screen at 0:16" }).press("Enter");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^0:16, frozen/);

  const line = page.getByRole("button", { name: /Video piece 11 wasn’t found/ });
  await line.focus();
  await page.keyboard.press("Enter");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^0:09, playing/);
  await expect(page.getByRole("figure")).toBeInViewport();
});

test("playing the notes runs into the freeze", async ({ page }) => {
  await openExample(page);
  await page.getByRole("button", { name: "Speed: 1 times" }).click();
  await page.getByRole("button", { name: "Speed: 2 times" }).click();
  await page.getByRole("button", { name: "Play the notes" }).click();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /playing/);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /frozen/, { timeout: 8000 });
  // It stops by itself at the end.
  await expect(page.getByRole("button", { name: "Play the notes" })).toBeVisible({ timeout: 8000 });
});

test("the ticket and the full notes can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openExample(page);
  await page.getByRole("button", { name: "Copy as a bug ticket" }).click();
  await expect(page.getByText("Bug ticket copied")).toBeVisible();
  const ticket = await page.evaluate(() => navigator.clipboard.readText());
  expect(ticket).toContain(`## ${BROKEN}`);
  expect(ticket).toContain("**How to fix it:** Check that this file is on the server");
  expect(ticket).toContain("- Yes: Video piece 11 wasn’t found (404), 6 times");
  expect(ticket).toContain("- 0:09: Video piece 11 wasn’t found (404), 6 times");
  expect(ticket).toContain("- `https://cdn.example.com/film/hi/11.mp4`");
  expect(ticket).toContain("- Browser: `Chrome 159 on Windows`");

  await page.getByRole("button", { name: "Copy the full notes" }).click();
  await expect(page.getByText("Full notes copied")).toBeVisible();
  const lines = (await page.evaluate(() => navigator.clipboard.readText())).split("\n").map((l) => JSON.parse(l));
  expect(lines[0].v).toBe(1);
  expect(lines.length).toBeGreaterThan(90);
});

test("when nothing fits, the page says that it doesn’t know", async ({ page }) => {
  const notes = [{ t: 0, k: "state", s: "playing" }];
  for (let t = 500; t <= 20_000; t += 500) notes.push({ t, k: "sample", pos: Math.min(t, 9000) / 1000, buf: 9, res: 720 });
  notes.push({ t: 9100, k: "state", s: "buffering" }, { t: 9200, k: "error", code: 3016, from: "shaka" });
  await page.goto("/r");
  await page.getByLabel("Choose a file").setInputFiles(file([header, ...notes]));
  await expect(headline(page)).toHaveText("The video froze and didn’t come back");
  await expect(page.getByText(/We don’t know why/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "What to try" })).toBeVisible();
  await expect(page.getByText(/VIDEO_ERROR/)).toBeVisible();
});

test("a long recording opens close to the problem", async ({ page }) => {
  const notes = [{ t: 0, k: "state", s: "playing" }];
  for (let t = 500; t <= 200_000; t += 500) notes.push({ t, k: "sample", pos: t / 1000, buf: 8, res: 720 });
  notes.push({ t: 200_100, k: "state", s: "buffering" }, { t: 204_100, k: "state", s: "playing" }, { t: 300_000, k: "report" });
  await page.goto("/r");
  await page.getByLabel("Choose a file").setInputFiles(file([header, ...notes]));
  await expect(headline(page)).toHaveText("The video froze for 4 seconds");
  await expect(slider(page)).toHaveAttribute("min", "170100");
  await page.getByRole("button", { name: "Show the whole recording" }).click();
  await expect(slider(page)).toHaveAttribute("min", "0");
  // A line outside the close-up opens the whole recording by itself.
  await page.getByRole("button", { name: "Show only the problem" }).click();
  await page.getByRole("button", { name: /reported a problem/ }).click();
  await expect(slider(page)).toHaveAttribute("max", "300000");
});

for (const width of [390, 760, 1280]) {
  test(`the report fits at ${width} px`, async ({ page }, info) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/r");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole("link", { name: "See an example" }).click();
    await expect(headline(page)).toHaveText(BROKEN);
    await page.getByRole("heading", { name: "The full notes" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath(`report-${width}.png`), fullPage: true });
  });
}
