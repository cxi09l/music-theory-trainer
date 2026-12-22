import { test as base, expect } from "@playwright/test";
import storage from "../src/core/storage.js";
import { installBoundary } from "./boundary.js";

/** A saved state for a learner who has picked grade 4, with sound on. */
export function learner(overrides = {}) {
  return {
    stateVersion: storage.CURRENT_VERSION,
    srs: {},
    totalAnswered: 0,
    ...overrides,
    settings: { grade: 4, gradeChosen: true, sound: true, theme: "light", ...overrides.settings },
  };
}

/**
 * Writes `entries` to localStorage before the app first loads. Later loads in
 * the same tab (a reload, an offline reopen) keep whatever the app saved.
 */
export function seedStorage(page, entries) {
  return page.addInitScript(([pairs, flag]) => {
    if (sessionStorage.getItem(flag)) return;
    pairs.forEach(([key, value]) => localStorage.setItem(key, value));
    sessionStorage.setItem(flag, "1");
  }, [Object.entries(entries), "e2e-seeded:" + Object.keys(entries).join(",")]);
}

export const test = base.extend({
  // Saved progress written before the app loads; null starts a first visit.
  savedState: [learner(), { option: true }],

  page: async ({ page, savedState }, use) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // A refused GitHub call is logged by the browser itself; the app reports it.
    page.on("console", (m) => {
      if (m.type() === "error" && !m.location().url.startsWith("https://api.github.com/")) errors.push(m.text());
    });
    await page.addInitScript(installBoundary);
    if (savedState) await seedStorage(page, { [storage.KEY]: JSON.stringify(savedState) });
    await use(page);
    expect(errors, "uncaught page errors").toEqual([]);
  },
});

export { expect };

/** Opens the app at `hash` and waits for the view to render. */
export async function open(page, hash = "") {
  await page.goto(hash ? "/#" + hash : "/");
  await expect(page.locator("#main h1, #main h2").first()).toBeVisible();
}

export const goTab = (page, tab) => page.locator(`header.appbar [data-tab="${tab}"]`).click();
export const goHome = (page) => goTab(page, "home");

/** A play button in the view, by its label without the ▶ every one carries. */
export const playButton = (page, label) => page.locator("#main").getByRole("button", { name: "▶ " + label, exact: true });

/** Opens a topic's lesson under `section` (learn or aural) and starts practising it. */
export async function practise(page, section, topicId) {
  await open(page, `${section}/${topicId}`);
  await page.getByRole("button", { name: "Practise this topic" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
}

/** The sight-singing panel of a grade 4 sight-singing question, with the mic failing as `micMode` says. */
export async function openSightSinging(page, micMode = "ok") {
  await page.addInitScript((mode) => { window.__e2e.mic.mode = mode; }, micMode);
  await practise(page, "aural", "g4-aural-sight-sing");
  const panel = page.locator("#main .mic-sequence-panel");
  return {
    panel,
    status: panel.locator("> .mic-status"),
    result: panel.locator("> .mic-seq-result"),
    start: () => panel.getByRole("button", { name: /Start singing/ }).click(),
  };
}

export const savedProgress = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storage.KEY);

export const audioState = (page) => page.evaluate(() => ({
  starts: window.__e2e.audio.starts(),
  pending: window.__e2e.audio.pending(),
}));

export const mic = (page) => page.evaluate(() => ({
  requests: window.__e2e.mic.requests,
  liveTracks: window.__e2e.mic.liveTracks(),
}));

/** Waits until nothing the app scheduled is still sounding or due to sound. */
export async function expectSilence(page) {
  await expect.poll(async () => (await audioState(page)).pending, { timeout: 2000 }).toBe(0);
}

/**
 * Answers whatever the quiz shows (its first choice, "I don't know" on a
 * staff or performed answer) and moves on, until the session summary.
 * Resolves to the number of questions answered.
 */
export async function finishSession(page) {
  const main = page.locator("#main");
  const answer = main.locator(".choice:not(:disabled), .idk-btn:not(:disabled), .mic-self-report button:not(:disabled)").first();
  for (let answered = 0; answered < 60; answered++) {
    if (await main.locator(".finish-card").count()) return answered;
    await answer.click();
    const giveUp = main.locator(".idk-btn:not(:disabled)", { hasText: "Show me the answer" });
    if (await giveUp.count()) await giveUp.click();
    await main.locator(".btn").last().click();
  }
  throw new Error("The session did not finish within 60 questions");
}
