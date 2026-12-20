import { test, expect, open, goHome, audioState, expectSilence } from "./fixtures.js";

const explainerIds = (page) => page.evaluate(async () => (await import("/src/content/index.js")).default.explainers.map((e) => e.id));

const setRange = (range, value) => range.evaluate((el, v) => {
  el.value = v;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}, value);

/**
 * Works every control on the page once: each range to its maximum, each select
 * to its last option, each checkbox toggled and each button pressed. Leaving
 * the page is not part of it.
 */
async function workControls(page) {
  const main = page.locator("#main .view");
  for (const range of await main.locator('input[type="range"]:visible').all()) {
    await setRange(range, await range.getAttribute("max"));
  }
  for (const select of await main.locator("select:visible").all()) {
    const values = await select.locator("option").evaluateAll((os) => os.map((o) => o.value));
    await select.selectOption(values[values.length - 1]);
  }
  for (const box of await main.locator('input[type="checkbox"]:visible').all()) await box.click();
  const buttons = main.locator("button:visible:not(.ghost)");
  const n = await buttons.count();
  for (let i = 0; i < n; i++) {
    const b = buttons.nth(i);
    if (await b.isVisible() && await b.isEnabled()) await b.click();
  }
}

test("every explainer and lab responds to its controls and falls silent when left", async ({ page }) => {
  test.slow();
  await open(page, "explore");
  const ids = await explainerIds(page);
  expect(ids.length).toBeGreaterThanOrEqual(10);
  for (const id of ids) {
    await open(page, "explore/" + id);
    const before = { html: await page.locator("#main .view").innerHTML(), starts: (await audioState(page)).starts };
    await workControls(page);
    const changed = await page.locator("#main .view").innerHTML() !== before.html;
    const sounded = (await audioState(page)).starts > before.starts;
    expect(changed || sounded, `${id} neither changed nor sounded`).toBe(true);
    await goHome(page);
    await expectSilence(page);
  }
});

test("a lab recalculates as a control moves and plays both tones it compares", async ({ page }) => {
  await open(page, "explore/consonance");
  const result = page.locator("#main .lab-result").first();
  await expect(result).toContainText("4 beats per second");
  const detuning = page.getByLabel("Detuning").first();
  await setRange(detuning, "0");
  await expect(result).toContainText("Frequencies match");
  await setRange(detuning, "3");
  await expect(result).toContainText("3 beats per second");
  await page.locator("#main .lab-audio button").first().click();
  await expect.poll(async () => (await audioState(page)).starts).toBe(2);
});
