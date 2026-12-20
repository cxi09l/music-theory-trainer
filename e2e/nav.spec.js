import { test, expect, open } from "./fixtures.js";

const TABS = ["home", "learn", "aural", "exams", "progress"];

for (const [name, width, height] of [["laptop", 1280, 800], ["iPad portrait", 820, 1180], ["phone", 390, 844]]) {
  test(`every destination fits the ${name} header without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    for (const tab of TABS) {
      const box = await page.locator(`nav.tabs [data-tab="${tab}"]`).boundingBox();
      expect(box, tab).not.toBeNull();
      expect(box.x, tab).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, tab).toBeLessThanOrEqual(width);
    }
    await expect(page.locator("#library-toggle")).toBeInViewport();
    await expect(page.locator("#grade-auto")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("the Exams tab stays current through a mock paper's landing", async ({ page }) => {
  await open(page, "exams");
  await page.getByRole("button", { name: "Set up a paper" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mock papers" })).toBeVisible();
  await expect(page.locator('nav.tabs [data-tab="exams"]')).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Back to Exams" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Exams" })).toBeVisible();
});
