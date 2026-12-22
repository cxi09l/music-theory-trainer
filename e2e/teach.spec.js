import { test, expect, open, goHome, savedProgress } from "./fixtures.js";

test("a grade intro is taught from Home, survives a reload and is never scored", async ({ page }) => {
  await open(page);
  const button = (name) => page.locator("#main").getByRole("button", { name });
  await button("Start the Grade 4 intro").click();
  await button(/^Start: /).click();
  await expect(page.locator("#main .lesson-example svg").first()).toBeVisible();
  await button("Try a question").click();
  await page.locator("#main .choice").first().click();
  const giveUp = button("Show me the answer");
  if (await giveUp.count()) await giveUp.click();
  await button("Finish the chapter").click();
  await button(/^Next chapter: /).click();
  await button("Skip the question").click();
  const step = await page.locator("#main h1").innerText();

  await page.reload();
  await expect(page.locator("#main h1")).toHaveText(step);

  await goHome(page);
  await expect(button("Continue the Grade 4 intro")).toBeVisible();
  const saved = await savedProgress(page);
  expect(Object.keys(saved.taught)).toHaveLength(2);
  expect(saved.srs).toEqual({});
  expect(saved.totalAnswered).toBe(0);
});
