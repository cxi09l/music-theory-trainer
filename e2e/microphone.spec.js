import { test, expect, goHome, openSightSinging, mic } from "./fixtures.js";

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
