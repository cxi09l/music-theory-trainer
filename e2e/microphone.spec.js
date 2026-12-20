import { test, expect, open, goHome, openSightSinging, mic, audioState } from "./fixtures.js";

const closedContexts = (page) => page.evaluate(() => window.__e2e.audio.contexts().filter((c) => c.state === "closed").length);

test.describe("microphone failures", () => {
  test("explains a blocked microphone and keeps self-report open", async ({ page }) => {
    const sing = await openSightSinging(page, "denied");
    await sing.start();
    await expect(sing.status).toContainText("Microphone blocked");
    await expect(sing.panel.getByRole("button", { name: /Start singing/ })).toBeEnabled();
    await expect(page.locator("#main .mic-self-report button").first()).toBeEnabled();
    expect((await mic(page)).liveTracks).toBe(0);
  });

  test("the aural test simulation checks the microphone before playing anything", async ({ page }) => {
    await page.addInitScript(() => { window.__e2e.mic.mode = "missing"; });
    await open(page, "aural-test");
    await page.getByRole("button", { name: "Start the tests" }).click();
    await expect(page.locator("#main .aural-test-mic")).toContainText("No microphone was found");
    await page.getByRole("button", { name: "Start without the microphone" }).click();
    await expect(page.getByRole("heading", { name: "Sing or play the melody back" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Hear & respond/ })).toHaveCount(0);
    expect((await audioState(page)).starts).toBe(0);
    expect((await mic(page)).liveTracks).toBe(0);
  });

  test("explains a missing microphone", async ({ page }) => {
    const sing = await openSightSinging(page, "missing");
    await sing.start();
    await expect(sing.status).toContainText("No microphone found");
    expect((await mic(page)).liveTracks).toBe(0);
  });
});

test.describe("microphone takes", () => {
  test("a sung phrase followed by silence ends the take and releases the microphone", async ({ page }) => {
    const sing = await openSightSinging(page);
    await sing.start();
    await expect(sing.status).toContainText("Sing the whole phrase");
    expect((await mic(page)).liveTracks).toBe(1);

    await page.evaluate(() => window.__e2e.mic.sing(261.63));
    await expect(sing.status).toHaveText("Singing…");
    await page.evaluate(() => window.__e2e.mic.silence());
    await expect(sing.status).toContainText("Pause detected");

    await expect(sing.result).toBeVisible({ timeout: 5000 });
    expect((await mic(page)).liveTracks).toBe(0);
    expect(await closedContexts(page), "the take's listening context").toBe(1);
  });

  test("leaving the question mid-take closes the microphone and its audio graph", async ({ page }) => {
    const sing = await openSightSinging(page);
    await sing.start();
    await page.evaluate(() => window.__e2e.mic.sing(261.63));
    await expect(sing.status).toHaveText("Singing…");

    await goHome(page);
    expect((await mic(page)).liveTracks).toBe(0);
    await expect.poll(() => closedContexts(page)).toBe(1);
  });

  test("a take with nothing sung stops listening at the time limit", async ({ page }) => {
    test.slow();
    const sing = await openSightSinging(page);
    await sing.start();
    await expect(sing.status).toContainText("Sing the whole phrase");
    await expect(sing.result).toBeVisible({ timeout: 25000 });
    expect((await mic(page)).liveTracks).toBe(0);
  });
});
