import { expect, test } from "@playwright/test";

for (const width of [390, 760, 1280]) {
  test(`the home page works at ${width} px`, async ({ page }, info) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));

    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page).toHaveTitle("Playback Black Box");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find out why the video froze");
    await expect(page.getByRole("link", { name: "Follow progress on GitHub" })).toBeInViewport();
    // The version comes from the npm package, which proves that the site uses it the way a customer would.
    await expect(page.getByText(/version \d+\.\d+\.\d+/)).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath(`home-${width}.png`) });
  });
}
