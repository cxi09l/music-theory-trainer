import { test, expect, open, playButton, openSightSinging, mic } from "./fixtures.js";

const press = (page, note) => page.evaluate((n) => window.__e2e.midi.press(n), note);

async function connectMidi(page) {
  await open(page);
  await page.locator("#settings-toggle").click();
  await expect(page.locator("#midi-row")).toBeVisible();
  await page.locator("#midi-toggle").click();
  await expect(page.locator("#midi-status")).toHaveText("E2E Piano");
}

test.describe("MIDI keyboard", () => {
  test("connects from settings and shows what is played", async ({ page }) => {
    await connectMidi(page);
    await press(page, 60);
    await expect(page.locator("#midi-status")).toHaveText("E2E Piano · C4");
    await expect(page.locator("#midi-toggle")).toHaveText("Disconnect");
  });

  test("a note played on the piano during a sung take voids it, and the mic closes", async ({ page }) => {
    await connectMidi(page);
    await page.keyboard.press("Escape");
    const sing = await openSightSinging(page);
    await sing.start();
    await expect(sing.status).toContainText("Sing the whole phrase");
    await press(page, 64);
    await expect(sing.result).toContainText("The piano sounded while the mic was listening");
    expect((await mic(page)).liveTracks).toBe(0);
  });
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("once loaded, the app and its lazily loaded files work offline", async ({ page, context }) => {
    await open(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator("#main h1").first()).toBeVisible();
    await open(page, "play");
    await expect(page.locator("#main .staff svg").first()).toBeVisible();
    await playButton(page, "Play").click();
    await expect.poll(() => page.evaluate(() => typeof window.WebAudioFontPlayer), { timeout: 15000 }).toBe("function");
  });
});
