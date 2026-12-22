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

test("a ledger-line build task accepts clicks through its upper range", async ({ page }) => {
  await open(page, "play");
  const point = await page.evaluate(async () => {
    const M = (await import("/src/music.js")).default;
    const N = (await import("/src/notation.js")).default;
    const SE = (await import("/src/staff-editor.js")).default;
    const content = (await import("/src/content/index.js")).default;
    const rng = (await import("/src/core/rng.js")).default;
    await N.load();

    const id = "notation.ledger-lines.construct.g3";
    const topic = content.grades.flatMap((g) => g.topics)
      .find((t) => (t.objectives || []).some((o) => o.id === id));
    let q;
    for (let seed = 0; seed < 200; seed++) {
      q = topic.questions.forObjective(id, rng.create("ledger-click-" + seed));
      if (M.diatonic(q.buildTask.target[0]) - N.topLine(q.buildTask.clef) >= 8) break;
    }
    const task = q.buildTask;
    const top = N.topLine(task.clef);
    if (!Number.isInteger(task.clickStepsAbove)) throw new Error("Ledger task has no upper click range");
    const target = M.fromDiatonic(top + task.clickStepsAbove);
    if (M.spelledToMidi(target) > task.range.maxMidi) throw new Error("Upper click range exceeds the task range");
    const stepsAbove = M.diatonic(target) - top;

    const editor = SE.create(q.buildTask);
    document.getElementById("main").prepend(editor.el);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const svg = editor.el.querySelector("svg");
    const box = svg.getBoundingClientRect();
    const viewBox = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    const lines = [...svg.querySelectorAll(".vf-stave path")].slice(0, 2)
      .map((line) => Number(/^M[\d.-]+ ([\d.-]+)/.exec(line.getAttribute("d"))[1]));
    const y = lines[0] - stepsAbove * (lines[1] - lines[0]) / 2;
    const x = Number(svg.querySelector(".note-slot text").getAttribute("x"));
    return {
      x: box.x + x * box.width / viewBox[2],
      y: box.y + y * box.height / viewBox[3],
      expected: M.spelledName(target, { unicode: false }) + target.octave,
      targetInsideViewBox: y >= 0 && y <= viewBox[3],
    };
  });

  expect(point.targetInsideViewBox).toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator("#main .staff-editor .note-slot")).toHaveAttribute("aria-label", point.expected);
  const position = await page.locator("#main .staff-editor .note-slot").evaluate((head) => {
    const box = head.getBBox();
    const top = head.ownerSVGElement.querySelector(".vf-stave path").getBBox();
    return { headY: box.y + box.height / 2, topY: top.y + top.height / 2 };
  });
  expect(position.headY).toBeLessThan(position.topY);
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
  const tools = panel.locator(".staff-editor-controls button:not([aria-label$=' note'])");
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
