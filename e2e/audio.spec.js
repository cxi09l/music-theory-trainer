import { test, expect, open, goHome, playButton, practise, audioState, mic, expectSilence, learner } from "./fixtures.js";

const C_MAJOR_SCALE_NOTES = 8;
const TRIAD_NOTES = 3;

const pianoReady = (page) => page.evaluate(() => {
  const preset = window._tone_0000_FluidR3_GM_sf2_file;
  return !!(window.WebAudioFontPlayer && preset && preset.zones.every((z) => !!z.buffer));
});

/** Collects requests for the two lazily loaded soundfont scripts. */
function watchSoundfont(page) {
  const urls = [];
  page.on("request", (r) => { if (/vendor\/(webaudiofont-player|piano-fluidr3)\.js$/.test(r.url())) urls.push(r.url()); });
  return urls;
}

test.describe("sampled piano", () => {
  test("loads the soundfont only when sound is first needed, then plays on it", async ({ page }) => {
    const soundfont = watchSoundfont(page);
    await open(page, "play");
    expect(soundfont).toEqual([]);
    expect(await page.evaluate(() => typeof window.WebAudioFontPlayer)).toBe("undefined");

    await playButton(page, "Play").click();
    await expect.poll(() => pianoReady(page), { timeout: 15000 }).toBe(true);
    expect(soundfont).toHaveLength(2);

    // The press came before the samples decoded; it sounds once they have.
    await expect.poll(async () => (await audioState(page)).starts).toBe(C_MAJOR_SCALE_NOTES);
    const contexts = await page.evaluate(() => window.__e2e.audio.contexts());
    expect(contexts.some((c) => c.state === "running")).toBe(true);
  });

  test("schedules every note of a chord to start together", async ({ page }) => {
    await open(page, "play");
    await page.getByRole("button", { name: "Triad", exact: true }).click();
    await playButton(page, "Play chord").click();
    await expect.poll(() => pianoReady(page), { timeout: 15000 }).toBe(true);
    await expect.poll(async () => (await audioState(page)).starts).toBe(TRIAD_NOTES);
    const starts = await page.evaluate(() => window.__e2e.audio.startTimes());
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(0.005);
  });
});

test.describe("with sound off", () => {
  test.use({ savedState: learner({ settings: { sound: false } }) });

  test("a play button neither sounds nor downloads the soundfont", async ({ page }) => {
    const soundfont = watchSoundfont(page);
    await open(page, "play");
    await playButton(page, "Play").click();
    await page.waitForTimeout(500);
    expect(soundfont).toEqual([]);
    expect((await audioState(page)).starts).toBe(0);
  });

  test("a listening question says sound is off and plays nothing", async ({ page }) => {
    await practise(page, "aural", "g4-aural-features");
    await expect(page.locator("#main .sound-off-note")).toContainText("Sound is off");
    await page.waitForTimeout(500);
    expect((await audioState(page)).starts).toBe(0);
  });
});

test.describe("silencing", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "play");
    await playButton(page, "Play").click();
    await expect.poll(() => pianoReady(page), { timeout: 15000 }).toBe(true);
  });

  test("replaying a question cancels the sound still playing", async ({ page }) => {
    await practise(page, "aural", "g4-aural-features");
    const hear = page.getByRole("button", { name: "Replay the sound for this question" });
    await hear.click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);
    const before = (await audioState(page)).starts;
    await hear.click();
    await expect.poll(async () => (await audioState(page)).starts).toBeGreaterThan(before);
    expect(await page.evaluate((n) => window.__e2e.audio.pending(0, n), before), "sources left from the first hearing").toBe(0);
  });

  test("leaving a view mid-phrase silences it and its later phases", async ({ page }) => {
    await practise(page, "aural", "g4-aural-memory");
    await page.getByRole("button", { name: /Hear & respond/ }).click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);

    await goHome(page);
    await expectSilence(page);
    const after = (await audioState(page)).starts;
    // Left alone, the second hearing starts and the mic opens within about 7 s.
    await page.waitForTimeout(10000);
    expect((await audioState(page)).starts).toBe(after);
    expect((await mic(page)).requests).toBe(0);
  });

  test("leaving a synthesised demo mid-sequence silences it", async ({ page }) => {
    await open(page, "explore/harmonic-series");
    await playButton(page, "Play all eight in turn").click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);
    await goHome(page);
    await expectSilence(page);
  });

  test("switching sound off silences what is playing and plays nothing more", async ({ page }) => {
    await open(page, "explore/harmonic-series");
    await playButton(page, "Play all eight in turn").click();
    await expect.poll(async () => (await audioState(page)).pending).toBeGreaterThan(0);
    await page.locator("#settings-toggle").click();
    await page.locator("#sound-toggle").uncheck();
    await expectSilence(page);
    const after = (await audioState(page)).starts;
    await playButton(page, "Play all eight in turn").click();
    await page.waitForTimeout(300);
    expect((await audioState(page)).starts).toBe(after);
  });
});
