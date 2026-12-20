import { test, expect, open, learner } from "./fixtures.js";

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

test.describe("a long streak", () => {
  test.use({ savedState: learner({ streak: 365 }) });

  test("the header and page never scroll sideways from 320px to 1600px", async ({ page }) => {
    await open(page);
    // The first pixel past each header breakpoint is where its layout is tightest.
    const edges = [461, 601, 861, 961, 1200];
    const sweep = Array.from({ length: 65 }, (_, i) => 320 + i * 20);
    for (const width of [...sweep, ...edges]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => [document.querySelector("header.appbar"), document.documentElement]
        .map((el) => el.scrollWidth - el.clientWidth));
      expect(overflow, `header and page overflow at ${width}px`).toEqual([0, 0]);
    }
  });
});

test("the Exams tab stays current through a mock paper's landing", async ({ page }) => {
  await open(page, "exams");
  await page.getByRole("button", { name: "Set up a paper" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mock papers" })).toBeVisible();
  await expect(page.locator('nav.tabs [data-tab="exams"]')).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Back to Exams" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Exams" })).toBeVisible();
});
