import { test, expect, open, goHome, goTab, practise, finishSession, savedProgress, audioState, expectSilence } from "./fixtures.js";

const answered = async (page) => (await savedProgress(page)).totalAnswered || 0;

test("a theory session runs from Home to its summary and is saved", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Practise theory" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  expect(await answered(page)).toBe(count);
});

test("a scheduled aural session starts from Home for a learner with no aural history", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Practise aural" }).click();
  await expect(page.locator("#main .progress-count")).toBeVisible();
  const count = await finishSession(page);
  expect(count).toBeGreaterThan(0);
  const skills = Object.keys((await savedProgress(page)).srs);
  expect(skills.every((id) => id.startsWith("aural-"))).toBe(true);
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

test("a ledger-line build task takes a click four ledger lines above or below the stave", async ({ page }) => {
  await open(page, "play");
  for (const side of ["above", "below"]) {
    const point = await page.evaluate(async (side) => {
      const M = (await import("/src/music.js")).default;
      const N = (await import("/src/notation.js")).default;
      const SE = (await import("/src/staff-editor.js")).default;
      const content = (await import("/src/content/index.js")).default;
      const rng = (await import("/src/core/rng.js")).default;
      await N.load();

      const id = "notation.ledger-lines.construct.g3";
      const topic = content.grades.flatMap((g) => g.topics).find((t) => (t.objectives || []).some((o) => o.id === id));
      const fourth = (task) => {
        const steps = M.diatonic(task.target[0]) - N.topLine(task.clef);
        return side === "above" ? steps === 8 : steps === -16;
      };
      let task;
      for (let seed = 0; !task || !fourth(task); seed++) task = topic.questions.forObjective(id, rng.create("ledger-e2e-" + seed)).buildTask;

      document.querySelector("#main .staff-editor")?.remove();
      const editor = SE.create(task);
      document.getElementById("main").prepend(editor.el);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const svg = editor.el.querySelector("svg");
      const [top, next] = [...svg.querySelectorAll(".vf-stave path")].slice(0, 2).map((p) => p.getBBox().y);
      const target = task.target[0];
      const y = top - (M.diatonic(target) - N.topLine(task.clef)) * (next - top) / 2;
      const x = Number(svg.querySelector(".note-slot text").getAttribute("x"));
      const screen = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      return { x: screen.x, y: screen.y, expected: M.spelledName(target, { unicode: false }) + target.octave };
    }, side);

    await page.mouse.click(point.x, point.y);
    await expect(page.locator("#main .staff-editor .note-slot")).toHaveAttribute("aria-label", point.expected);
  }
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

test("a mock paper keeps a staff answer from its first edit", async ({ page }) => {
  await open(page, "mock");
  await page.getByRole("button", { name: /^Start/ }).first().click();
  const panel = page.locator("#main .build-panel");
  for (let i = 0; i < 40 && !(await panel.count()); i++) await page.locator("#main .mock-next").click();
  await expect(panel).toBeVisible();
  const where = await page.locator("#main .mock-where").textContent();
  const labels = () => panel.locator(".note-slot").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const before = await labels();
  const tools = panel.locator(".staff-editor-controls button:not([aria-label='Previous note'], [aria-label='Next note'])");
  const unchanged = async () => JSON.stringify(await labels()) === JSON.stringify(before);
  // A beam tool does nothing on a note that cannot join the next, so the
  // selection moves along until some tool changes the answer.
  for (let n = 0; n < 16 && (await unchanged()); n++) {
    for (let i = 0; i < (await tools.count()) && (await unchanged()); i++) await tools.nth(i).click();
    if (await unchanged()) await panel.getByRole("button", { name: "Next note" }).click();
  }
  const edited = await labels();
  expect(edited).not.toEqual(before);
  await page.locator("#main .mock-next").click();
  await page.getByRole("button", { name: "← Previous" }).click();
  await expect(page.locator("#main .mock-where")).toHaveText(where);
  expect(await labels()).toEqual(edited);
});

for (const [name, width, height] of [["phone", 390, 664], ["small phone", 320, 568], ["phone on its side", 844, 390]]) {
  test(`the staff editor's buttons stay on screen beside a long answer on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "play");
    await page.evaluate(async () => {
      const load = async (path) => (await import(path)).default;
      const N = await load("/src/notation.js");
      const C = await load("/src/ui/components.js");
      const build = await load("/src/ui/quiz/build.js");
      await N.load();
      const columns = Array.from({ length: 24 }, () => [{ letter: "B", accidental: 0, octave: 4 }]);
      const buildTask = {
        clef: "treble", timeSignature: "4/4", columns, target: columns.map(([n]) => n), editableCols: [23],
        rhythm: columns.map(() => ({ duration: "q" })), allowAccidentals: false,
        tools: ["duration", "dot", "rest", "insert"], durations: ["w", "h", "q", "8", "16"],
      };
      const card = C.el(`<div class="card"></div>`);
      document.getElementById("main").replaceChildren(card);
      build.render(card, { buildTask }, C, {}, () => {}, null, {});
    });
    const box = (selector) => page.locator(selector).boundingBox();
    const buttons = page.locator(".staff-editor-btn");
    const staff = page.locator(".staff-system");
    await expect(buttons).toHaveCount(13);
    const [header, tabs] = [await box("header.appbar"), await box("nav.tabs")];
    for (const [target, edge, y] of [
      [staff.first(), "top", header.height + 10],
      [staff.nth(2), "top", header.height + 10],
      [page.locator(".build-actions"), "bottom", tabs.y],
    ]) {
      await target.evaluate((el, [side, to]) => window.scrollBy(0, el.getBoundingClientRect()[side] - to), [edge, y]);
      const stage = await box(".staff-editor-stage");
      const rects = await buttons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
      for (const r of rects) {
        expect(r.left).toBeGreaterThanOrEqual(stage.x + stage.width);
        expect(r.right).toBeLessThanOrEqual(width);
        expect(r.top).toBeGreaterThanOrEqual(header.y + header.height);
        expect(r.bottom).toBeLessThanOrEqual(tabs.y);
        expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
      }
    }
    const [check, rail] = [await box(".build-actions"), await box(".staff-editor-controls")];
    expect(check.x + check.width).toBeLessThanOrEqual(rail.x);
    await expect(staff.last()).toBeInViewport({ ratio: 1 });
  });
}

test("a long melody in the staff editor wraps onto systems with room to tap", async ({ page }) => {
  await open(page, "play");
  const gaps = await page.evaluate(async () => {
    const N = (await import("/src/notation.js")).default;
    const SE = (await import("/src/staff-editor.js")).default;
    await N.load();
    const letters = ["C", "D", "E", "F", "G", "A", "B"];
    const columns = Array.from({ length: 65 }, (_, i) => [{ letter: letters[i % 7], accidental: 0, octave: 4 + (Math.floor(i / 7) % 2) }]);
    const ed = SE.create({
      clef: "treble", timeSignature: "7/4", columns, editableCols: [], tools: ["barline"],
      rhythm: columns.map((_, i) => ({ duration: i % 3 ? "8" : "q" })),
    });
    const main = document.getElementById("main");
    main.prepend(ed.el);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const width = ed.el.getBoundingClientRect().width;
    return [...ed.el.querySelectorAll(".staff-system")].map((sys) => {
      const xs = [...sys.querySelectorAll(".note-slot")].map((s) => s.getBoundingClientRect().left);
      const box = sys.querySelector("svg").getBoundingClientRect();
      return { fits: box.width <= width + 1, height: box.height, gap: Math.min(...xs.slice(1).map((x, i) => x - xs[i])) };
    });
  });
  expect(gaps.length).toBeGreaterThan(1);
  gaps.forEach((g) => {
    expect(g.fits).toBe(true);
    expect(g.height).toBeGreaterThan(90);
    expect(g.gap).toBeGreaterThan(28);
  });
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
