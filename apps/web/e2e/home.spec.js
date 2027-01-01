// The product page: the story, the live demo, and the way to install it.
import { expect, test } from "@playwright/test";

function watch(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  return errors;
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const width of [390, 760, 1280]) {
  test(`every page fits at ${width} px`, async ({ page }, info) => {
    const errors = watch(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page).toHaveTitle("Playback Black Box");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find out why the video froze");
    await expect(page.getByRole("link", { name: "Break a real video" }).first()).toBeInViewport();
    // The version comes from the npm package, which proves that the site uses it the way a customer would.
    await expect(page.getByText(/version \d+\.\d+\.\d+/)).toBeVisible();
    for (const path of ["/", "/docs", "/zoo"]) {
      await page.goto(path);
      expect(await wide(page), path).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`${path.slice(1) || "home"}-${width}.png`), fullPage: path !== "/" });
    }
    expect(errors).toEqual([]);
  });
}

test("3D is only loaded when the visitor starts to move, and follows the scroll", async ({ page }) => {
  const errors = watch(page);
  const loaded = [];
  page.on("request", (request) => loaded.push(request.url()));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(loaded.filter((url) => url.includes("/story/film"))).toEqual([]);
  await page.mouse.wheel(0, 200);
  const story = page.locator("[data-ready]");
  await expect(story).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await page.getByRole("link", { name: "Frozen", exact: true }).click();
  await expect(page.getByText("0.0 s, frozen")).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test("without 3D, the story is complete with a still picture", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(2500);
  await expect(page.locator("[data-ready]")).toHaveAttribute("data-ready", "false");
  await expect(page.getByRole("heading", { name: "Go back and see the cause" })).toBeVisible();
});

test("the demo: break the film, report it, read the answer, and open the full report", async ({ page }) => {
  const sent = [];
  page.on("request", (request) => request.method() === "POST" && sent.push(request.url()));
  await page.goto("/#demo");
  await page.getByRole("button", { name: "Delete pieces of the video" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Report a problem" }).click({ timeout: 40_000 });
  const answer = page.getByRole("heading", { level: 3, name: /because a piece of it is missing on the server$/ });
  await expect(answer).toBeFocused();
  await expect(page.getByText("4 of 4 checks agree.")).toBeVisible();

  await page.getByRole("link", { name: "Open the full report" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/because a piece of it is missing on the server$/);
  await expect(page.getByText("never uploaded")).toBeVisible();
  // The only place a report went to is the pretend server in this browser.
  expect(sent.every((url) => new URL(url).pathname === "/demo-server/v1/reports")).toBe(true);
});

test("the install code follows the chosen player, with the keyboard too", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#install");
  const code = page.getByRole("tabpanel");
  await expect(code).toContainText("new shaka.Player()");
  await page.getByRole("tab", { name: "Shaka Player" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "hls.js" })).toBeFocused();
  await expect(code).toContainText("box.attach(hls)");
  await code.getByRole("button", { name: "Copy" }).click();
  await expect(code.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("box.attach(hls);");
});
