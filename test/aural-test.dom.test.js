// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText } from "./app-harness.js";

const { quizResume, auralTest } = globalThis.MTT;
const RESUME_KEY = quizResume.AURAL_TEST_KEY;
const START = { stateVersion: 3, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } };

const main = () => document.getElementById("main");
const heading = () => main().querySelector("h1").textContent;
const button = (re) => {
  const b = buttonByText(re);
  if (!b) throw new Error(`No button ${re}`);
  return b;
};
const playBtn = () => [...main().querySelectorAll(".aural-test-play button")].find((b) => /Play/.test(b.textContent));

// Answers every question on the screen: the first choice, or a self-report.
function answerScreen() {
  main().querySelectorAll(".aural-test-item").forEach((item) => {
    const pick = item.querySelector(".mock-choice") || item.querySelector(".aural-test-self .choice") || item.querySelector(".describe-value");
    if (pick) pick.click();
  });
}
function next() { button(/^Next →$|^Finish the tests$/).click(); }
function toTask(re) {
  for (let guard = 0; guard < 20 && !re.test(heading()); guard++) next();
  expect(heading()).toMatch(re);
}
function expectNothingRevealed() {
  expect(main().querySelectorAll(".choice.correct, .choice.wrong, .feedback, .why-line, .mock-item, .finish-card, .seq-compare")).toHaveLength(0);
  ["✓", "✗", "Not quite", "Distinction", "Merit", "Pass", "/ 18"].forEach((t) => expect(main().textContent).not.toContain(t));
}

let inst;
function boot(state) {
  inst = bootApp({ seed: "aural-test-dom", state: state || START, now: () => 1_000_000_000_000 });
  return inst;
}
function start() {
  inst.router.navigate("aural-test");
  button(/^Start the tests$/).click();
}

beforeEach(() => { localStorage.removeItem(RESUME_KEY); });
afterEach(() => { vi.restoreAllMocks(); localStorage.removeItem(RESUME_KEY); });

describe("DOM - aural test simulation", () => {
  it("is set apart from Aural practice, and lists the chosen grade's tests", () => {
    boot();
    inst.router.navigate("aural");
    button(/^Sit the aural tests$/).click();
    expect(heading()).toBe("Aural tests");
    expect(main().querySelector(".mock-compare").textContent).toMatch(/Aural practice[\s\S]*Aural tests/);
    const grade1 = main().querySelector('.mock-grades button[aria-pressed="true"]');
    expect(grade1.textContent).toBe("1");
    expect(main().querySelectorAll(".aural-test-list li")).toHaveLength(4);
    button(/^Initial$/).click();
    expect(main().textContent).toMatch(/Initial Grade: 4 tests/);
    button(/^8$/).click();
    expect(main().textContent).toMatch(/a second attempt if needed/);
  });

  it("plays the music only as often as allowed, with one further hearing on request", () => {
    boot();
    start();
    toTask(/^Say where the note changed$/);
    expect(main().textContent).toMatch(/1 hearing left/);
    expect(button(/^Ask to hear it again$/).hidden).toBe(true);
    playBtn().click();
    expect(playBtn().disabled).toBe(true);
    expect(main().textContent).toMatch(/No hearings left/);
    const again = button(/^Ask to hear it again$/);
    expect(again.hidden).toBe(false);
    again.click();
    expect(playBtn().disabled).toBe(false);
    playBtn().click();
    expect(playBtn().disabled).toBe(true);
    expect(again.hidden).toBe(true);
  });

  it("says nothing about an answer until the end", () => {
    boot();
    start();
    for (let guard = 0; guard < 20 && !buttonByText(/^Finish the tests$/); guard++) {
      answerScreen();
      expectNothingRevealed();
      next();
    }
    answerScreen();
    expectNothingRevealed();
  });

  it("carries on after a reload with spent hearings still spent", () => {
    boot();
    start();
    toTask(/^Say where the note changed$/);
    playBtn().click();
    const saved = localStorage.getItem(RESUME_KEY);
    boot();
    localStorage.setItem(RESUME_KEY, saved);
    inst.router.navigate("aural-test", { resume: true });
    expect(heading()).toBe("Say where the note changed");
    expect(playBtn().disabled).toBe(true);
    expect(main().textContent).toMatch(/No hearings left/);
  });

  it("offers the saved sitting on the aural page and the landing page", () => {
    boot();
    start();
    next();
    inst.router.navigate("aural");
    expect(main().textContent).toMatch(/Carry on your aural tests/);
    button(/^Carry on$/).click();
    expect(heading()).toBe("Say the time");
  });

  it("marks at the end, out of 18, and keeps the result apart from training", () => {
    boot();
    start();
    for (let guard = 0; guard < 20 && !main().querySelector(".mock-review"); guard++) {
      answerScreen();
      next();
    }
    expect(main().querySelector(".finish-score").textContent).toMatch(/\/ 18/);
    expect(heading()).toMatch(/^Grade 1 aural: /);
    expect(main().textContent).toMatch(/An estimate only/);
    const s = inst.ctx.store.get();
    expect(s.auralTests).toHaveLength(1);
    expect(s.srs).toEqual({});
    expect(s.totalAnswered || 0).toBe(0);
    expect(auralTest.BANDS.map((b) => b.name)).toContain(s.auralTests[0].band);
    expect(localStorage.getItem(RESUME_KEY)).toBeNull();
    button(/^Aural tests$/).click();
    expect(main().textContent).toMatch(/Past results/);
    button(/^Review$/).click();
    expect(main().querySelectorAll(".mock-item").length).toBe(s.auralTests[0].items.length);
  });

  it("marks a sitting saved after its last part when it is carried on", () => {
    boot();
    start();
    const saved = JSON.parse(localStorage.getItem(RESUME_KEY));
    saved.at = main().querySelector(".mock-bar .muted").textContent.match(/of (\d+)/)[1] * 1;
    boot();
    localStorage.setItem(RESUME_KEY, JSON.stringify(saved));
    inst.router.navigate("aural-test", { resume: true });
    expect(main().querySelector(".mock-review")).not.toBeNull();
    expect(inst.ctx.store.get().auralTests).toHaveLength(1);
  });

  it("takes Grade 4 feature answers by category, unmarked, and keeps them through a reload", () => {
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 4 }) }));
    start();
    toTask(/^Answer questions on two features$/);
    expect(main().querySelectorAll(".describe-cat")).toHaveLength(2);
    const chip = main().querySelector(".describe-cat .describe-value");
    chip.click();
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(main().querySelector(".describe-mark, .describe-model")).toBeNull();
    const saved = localStorage.getItem(RESUME_KEY);
    expect(JSON.parse(saved).responses[2][0][0].picks).toBeTruthy();
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 4 }) }));
    localStorage.setItem(RESUME_KEY, saved);
    inst.router.navigate("aural-test", { resume: true });
    expect(main().querySelector(".describe-cat .describe-value").getAttribute("aria-pressed")).toBe("true");
  });

  it("offers a second attempt at a sung answer, once", () => {
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 4 }) }));
    start();
    expect(heading()).toBe("Sing or play the melody back");
    main().querySelector(".aural-test-self .choice").click();
    expect(main().textContent).toMatch(/Answer recorded/);
    button(/^Ask for a second attempt$/).click();
    expect(main().textContent).not.toMatch(/Answer recorded/);
    main().querySelector(".aural-test-self .choice").click();
    expect(buttonByText(/^Ask for a second attempt$/)).toBeUndefined();
    const saved = JSON.parse(localStorage.getItem(RESUME_KEY));
    expect(saved.chances[0][0].again).toBe(true);
  });

  it("sounds the sight-singing lead and music in the register of the clef chosen", () => {
    const { audio, music } = globalThis.MTT;
    boot(Object.assign({}, START, { settings: Object.assign({}, START.settings, { grade: 6 }) }));
    start();
    toTask(/^Sing the melody$/);
    main().querySelector('.clef-picker button[data-clef="bass"]').click();
    const first = JSON.parse(main().querySelector(".clef-picker .staff").getAttribute("data-staff")).notes[0];
    expect(music.diatonic(first)).toBeLessThanOrEqual(music.diatonic(music.spelled("F", 0, 4)));
    const bassStart = music.spelledToMidi(first);

    const events = [];
    const notes = [];
    vi.spyOn(audio, "events").mockImplementation((list) => { events.push(...list); });
    vi.spyOn(audio, "after").mockImplementation((fn) => { fn(); });
    vi.spyOn(audio, "note").mockImplementation((midi) => { notes.push(midi); });
    vi.spyOn(audio, "sequenceRhythm").mockImplementation(() => {});
    playBtn().click();

    const [chord, startNote] = events;
    expect(startNote.notes).toEqual([bassStart]);
    expect(notes).toEqual([chord.notes[0]]);
    expect(chord.notes[0]).toBeLessThanOrEqual(bassStart + 7);
    expect(chord.notes[0]).toBeGreaterThan(bassStart - 12);
  });
});
