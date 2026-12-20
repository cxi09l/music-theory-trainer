import { test, expect, open, goHome, goTab, practise, finishSession, savedProgress, audioState, expectSilence } from "./fixtures.js";

const answered = async (page) => (await savedProgress(page)).totalAnswered || 0;

test("a theory session runs from Home to its summary and is saved", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Start today's practice" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  expect(await answered(page)).toBe(count);
});

test("an aural session runs to its summary and leaves nothing sounding", async ({ page }) => {
  await practise(page, "aural", "g4-aural-features");
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  expect(await answered(page)).toBe(count);
  expect((await audioState(page)).starts).toBeGreaterThan(0);
  await goHome(page);
  await expectSilence(page);
});

test("staff notation is laid out with the music font", async ({ page }) => {
  await open(page, "play");
  const staff = page.locator("#main .staff svg").first();
  await expect(staff).toBeVisible();
  const box = await staff.boundingBox();
  expect(box.width).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.fonts.check("30px Bravura"))).toBe(true);
  const noteheads = await page.locator("#main .staff svg .vf-notehead").count();
  expect(noteheads).toBe(8);
});

test("a mock paper left part-way can be carried on where it stopped", async ({ page }) => {
  await open(page, "mock");
  await page.getByRole("button", { name: /^Start/ }).first().click();
  await expect(page.getByRole("heading", { name: /^Question 1 of \d+$/ })).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("left");
  await page.locator("#main .mock-next").click();
  await expect(page.getByRole("heading", { name: /^Question 2 of/ })).toBeVisible();

  await goHome(page);
  await open(page, "mock");
  await page.locator("#main .mock-resume").getByRole("button", { name: "Carry on" }).click();
  await expect(page.getByRole("heading", { name: /^Question 2 of/ })).toBeVisible();
});

test("the aural test simulation plays a test, falls silent when left, and can be carried on", async ({ page }) => {
  await open(page, "aural");
  await page.getByRole("button", { name: "Sit the aural tests" }).click();
  await page.getByRole("button", { name: "Start the tests" }).click();
  await page.getByRole("button", { name: /Hear & respond/ }).click();
  await expect.poll(async () => (await audioState(page)).pending, { timeout: 15000 }).toBeGreaterThan(0);

  await goHome(page);
  await expectSilence(page);
  await goTab(page, "aural");
  await expect(page.locator("#main .mock-resume")).toContainText("Carry on your aural tests");
});

test("one skill drilled across grades records only that skill, and its misses can be drilled again", async ({ page }) => {
  await open(page, "learn/g3-compound");
  const row = page.locator("#main .skill-row").filter({ hasText: "Add bar lines in compound time" });
  await row.getByRole("button", { name: /drill across grades$/ }).click();
  await finishSession(page);
  const drilled = Object.keys((await savedProgress(page)).srs).sort();
  expect(drilled).toEqual(["rhythm.barlines.g1", "rhythm.barlines.g2", "rhythm.barlines.g3"]);

  await page.locator("#main .drill-again-card").getByRole("button", { name: /^Drill again/ }).first().click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
});
