// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, fakeStore } from "./app-harness.js";
import staffCheck from "../src/staff-check.js";

const { app, midiInput, mock, staffEditor } = globalThis.MTT;
const RESUME_KEY = globalThis.MTT.quizResume.MOCK_KEY;
const START = { stateVersion: 3, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } };

const main = () => document.getElementById("main");
const where = () => main().querySelector(".mock-where").textContent;
const button = (re) => {
  const b = buttonByText(re);
  if (!b) throw new Error(`No button ${re}`);
  return b;
};
const onOverview = () => !!main().querySelector(".mock-overview");
const choices = () => [...main().querySelectorAll(".mock-choice")];
const selected = () => choices().findIndex((b) => b.getAttribute("aria-pressed") === "true");
const press = (key, extra) => document.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key, bubbles: true }, extra)));

// Every sign of marking the practice views and the staff editor can show.
function expectNothingRevealed() {
  const shown = main().querySelectorAll(".choice.correct, .choice.wrong, .feedback, .extract-feedback, .note-slot.error,"
    + " .mock-part, .why-line, .mock-item, .finish-card, .breakdown-score");
  expect(shown).toHaveLength(0);
  const text = main().textContent;
  ["✓", "✗", "Right.", "Wrong.", "Not quite", "Distinction", "Merit", "out of 75"].forEach((t) => expect(text).not.toContain(t));
}

const savedResponses = () => JSON.parse(localStorage.getItem(RESUME_KEY)).responses;

// Makes one change on the staff with its own buttons: the first that changes
// anything, moving the selection along when no tool changes the note it is on
// (a beam tool does nothing on a note that cannot join the next).
const MOST_NOTES_TRIED = 16;
function editStaff() {
  const before = JSON.stringify(savedResponses());
  const buttons = () => [...main().querySelectorAll(".staff-editor-controls button")];
  for (let n = 0; n < MOST_NOTES_TRIED; n++) {
    for (const b of buttons().filter((x) => !/^(Previous|Next) note$/.test(x.getAttribute("aria-label")))) {
      b.click();
      if (JSON.stringify(savedResponses()) !== before) return;
    }
    const next = buttons().find((x) => x.getAttribute("aria-label") === "Next note");
    if (!next) break;
    next.click();
  }
  throw new Error("No staff tool changed the answer");
}

// Picks the first choice (or makes an edit on the staff) and moves on.
function answerScreen() {
  if (main().querySelector(".build-panel")) editStaff();
  else choices()[0].click();
  main().querySelector(".mock-next").click();
}

function handIn() {
  button(/^Hand in the paper$/).click();
  button(/^Yes, hand it in$/).click();
}

function answerAll() {
  for (let guard = 0; guard < 80 && !onOverview(); guard++) answerScreen();
  handIn();
}

// The staff as drawn: each slot's label, in order.
const staffSlots = () => [...main().querySelectorAll(".build-panel .note-slot")].map((n) => n.getAttribute("aria-label"));

// Moves forward to the first screen answered by choosing.
function toChoiceScreen() {
  while (main().querySelector(".build-panel")) button(/^Next →$/).click();
}

// Intervals the page has running, tracked through spies on the globals.
function liveIntervals() {
  const live = new Set();
  const set = globalThis.setInterval;
  const clear = globalThis.clearInterval;
  vi.spyOn(globalThis, "setInterval").mockImplementation((fn, ms) => { const id = set(fn, ms); live.add(id); return id; });
  vi.spyOn(globalThis, "clearInterval").mockImplementation((id) => { live.delete(id); clear(id); });
  return live;
}

let clock;
let inst;
function boot(state, seed = "mock-dom") {
  inst = bootApp({ seed, state: state || START, now: () => clock });
  return inst;
}
function startPaper(timing) {
  inst.router.navigate("mock");
  if (timing) button(timing).click();
  button(/^Start the paper$/).click();
}
const paper = () => {
  const saved = JSON.parse(localStorage.getItem(RESUME_KEY));
  return mock.paper(inst.ctx.content, saved.grade, saved.seed);
};

beforeEach(() => { clock = 1_000_000_000_000; });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); localStorage.removeItem(RESUME_KEY); });

describe("DOM - mock papers", () => {
  it("is set apart from practice before it starts, and shows the paper's shape", () => {
    boot();
    button(/Mock paper/).click();
    expect(inst.router.getCurrent()).toBe("mock");
    const text = () => main().textContent;
    expect(text()).toContain("Practice");
    expect(text()).toContain("Nothing is marked until you hand the paper in");
    expect(text()).toContain("change any answer, and flag questions");
    expect(text()).toContain("never changes your practice");
    expect(button(/^Exam time/).textContent).toBe("Exam time, 1 hour 30 minutes");
    expect(button(/^Exam time/).getAttribute("aria-pressed")).toBe("true");
    expect(text()).toContain("Pitch and transposition15");
    expect(text()).toContain("Tonic triads10");
    button(/^4$/).click();
    expect(button(/^Exam time/).textContent).toBe("Exam time, 2 hours");
    expect(text()).toContain("Terms, signs and instruments10");
    expect(button(/^Start the paper$/)).toBeTruthy();
  });

  it("reveals nothing about any answer until the paper is handed in", () => {
    boot();
    startPaper();
    const screens = mock.screens(paper());
    expect(where()).toContain(`Question 1 of ${paper().items.length}`);
    expect(where()).toMatch(/Rhythm · \d+(\.\d)? marks/);
    for (let k = 0; k < screens.length; k++) {
      expectNothingRevealed();
      answerScreen();
    }
    expect(onOverview()).toBe(true);
    expectNothingRevealed();
    button(/^Hand in the paper$/).click();
    expectNothingRevealed();
    button(/^Yes, hand it in$/).click();
    expect(main().querySelector(".mock-review")).toBeTruthy();
  });

  it("moves back and forth and keeps a changed answer, by click or number key", () => {
    boot();
    startPaper();
    expect(button(/^← Previous$/).disabled).toBe(true);
    toChoiceScreen();
    const at = where();
    expect(selected()).toBe(-1);
    press("2");
    expect(selected()).toBe(1);
    press("3", { ctrlKey: true });
    expect(selected()).toBe(1);
    button(/^Next →$/).click();
    expect(where()).not.toBe(at);
    button(/^← Previous$/).click();
    expect(where()).toBe(at);
    expect(selected()).toBe(1);
    choices()[0].click();
    expect(selected()).toBe(0);
    expect(choices()[1].classList.contains("selected")).toBe(false);
    const changed = choices()[0]._choice;
    button(/^Overview$/).click();
    handIn();
    const rec = inst.store.get().mocks[0];
    expect(rec.items.find((it) => it.picks[0] != null).picks).toEqual([changed]);
  });

  it("clears an answer back to blank", () => {
    boot();
    startPaper();
    toChoiceScreen();
    choices()[0].click();
    button(/^Clear answer$/).click();
    expect(selected()).toBe(-1);
    button(/^Overview$/).click();
    expect(main().textContent).toContain("0 answered");
  });

  it("lets each extract part be visited and changed on its own", () => {
    boot();
    startPaper();
    button(/^Overview$/).click();
    const jumps = [...main().querySelectorAll(".mock-jump")];
    const parts = mock.screens(paper()).filter((s) => s.parts > 1);
    jumps[jumps.length - parts.length].click();
    expect(main().querySelector(".extract-count").textContent).toBe(`Part 1 of ${parts.length}`);
    choices()[0].click();
    button(/^Next →$/).click();
    expect(main().querySelector(".extract-count").textContent).toBe(`Part 2 of ${parts.length}`);
    expect(selected()).toBe(-1);
    choices()[1].click();
    button(/^← Previous$/).click();
    expect(selected()).toBe(0);
    choices()[1].click();
    expect(selected()).toBe(1);
    button(/^Next →$/).click();
    expect(selected()).toBe(1);
    button(/^Overview$/).click();
    handIn();
    const rec = inst.store.get().mocks[0];
    const picks = rec.items[rec.items.length - 1].picks;
    expect(picks.slice(0, 2).every((x) => x != null)).toBe(true);
    expect(picks.slice(2).every((x) => x == null)).toBe(true);
  });

  it("flags questions and lists every one in the overview, with jump-to", () => {
    boot();
    startPaper();
    const flag = () => main().querySelector(".mock-flag");
    flag().click();
    expect(flag().getAttribute("aria-pressed")).toBe("true");
    answerScreen();
    button(/^Overview$/).click();
    const screens = mock.screens(paper());
    const jumps = [...main().querySelectorAll(".mock-jump")];
    expect(jumps).toHaveLength(screens.length);
    expect(main().textContent).toContain(`1 answered, ${screens.length - 1} blank, 1 flagged`);
    expect(jumps[0].getAttribute("aria-label")).toBe("Question 1: answered, flagged");
    expect(jumps[0].classList.contains("flagged")).toBe(true);
    expect(jumps[1].getAttribute("aria-label")).toBe("Question 2: blank");
    expect(document.activeElement.tagName).toBe("H1");
    jumps[2].click();
    expect(where()).toContain("Question 3 of");
    expect(flag().getAttribute("aria-pressed")).toBe("false");
    button(/^Overview$/).click();
    main().querySelectorAll(".mock-jump")[0].click();
    flag().click();
    expect(flag().getAttribute("aria-pressed")).toBe("false");
    button(/^Overview$/).click();
    expect(main().textContent).toContain("0 flagged");
  });

  it("goes to the overview after the last question and asks before handing in", () => {
    boot();
    startPaper();
    for (let guard = 0; guard < 80 && !onOverview(); guard++) button(/^Next →$|^Overview →$/).click();
    expect(onOverview()).toBe(true);
    button(/^Hand in the paper$/).click();
    const blank = mock.screens(paper()).length;
    expect(main().querySelector(".mock-confirm").textContent).toContain(`${blank} blank answers score nothing`);
    expect(inst.store.get().mocks).toHaveLength(0);
    button(/^Back to the paper$/).click();
    expect(main().querySelector(".mock-sitting")).toBeTruthy();
    button(/^Overview$/).click();
    handIn();
    expect(inst.store.get().mocks).toHaveLength(1);
    expect(inst.store.get().mocks[0].earned).toBe(0);
  });

  it("keeps a staff answer from its first edit, through navigation, without marking it", () => {
    boot();
    startPaper();
    while (!main().querySelector(".build-panel")) button(/^Next →$/).click();
    expect(buttonByText(/^Submit answer$/)).toBeFalsy();
    const at = where();
    const fresh = staffSlots();
    editStaff();
    const edited = staffSlots();
    expect(edited).not.toEqual(fresh);
    expectNothingRevealed();
    button(/^Next →$/).click();
    button(/^← Previous$/).click();
    expect(where()).toBe(at);
    expect(staffSlots()).toEqual(edited);
    expectNothingRevealed();
    button(/^Overview$/).click();
    expect(main().textContent).toContain("1 answered");
    const k = mock.screens(paper()).findIndex((s) => paper().items[s.item].q.buildTask);
    main().querySelectorAll(".mock-jump")[k].click();
    expect(staffSlots()).toEqual(edited);
    button(/^Clear answer$/).click();
    expect(staffSlots()).toEqual(fresh);
    button(/^Overview$/).click();
    expect(main().textContent).toContain("0 answered");
  });

  it("marks a staff answer at hand-in from the staff as it was left", () => {
    boot();
    startPaper();
    while (!main().querySelector(".build-panel")) button(/^Next →$/).click();
    editStaff();
    const i = savedResponses().findIndex(Boolean);
    const { staff } = savedResponses()[i];
    const task = paper().items[i].q.buildTask;
    const right = task.check ? staffCheck.check(task.check, staff).correct
      : staffEditor.grade(staff.events.flatMap((e) => (e.rest ? e.notes.slice(0, 1) : e.notes)), task.target, task);
    button(/^Overview$/).click();
    handIn();
    const item = inst.store.get().mocks[0].items[i];
    expect(item.picks).toEqual(["(written on the staff)"]);
    expect(item.earned).toBe(right ? 1 : 0);
    expect(item).not.toHaveProperty("staff");
  });

  it("marks the whole paper out of 75 at the end and keeps it out of practice", () => {
    boot();
    startPaper();
    const items = paper().items.length;
    answerAll();
    const st = inst.store.get();
    expect(st.mocks).toHaveLength(1);
    expect(st.mocks[0].items).toHaveLength(items);
    expect(st.mocks[0].marks).toBe(75);
    expect(st.totalAnswered).toBe(0);
    expect(st.srs).toEqual({});
    expect(st.misses).toEqual([]);
    expect(localStorage.getItem(RESUME_KEY)).toBeNull();
    const review = main().querySelector(".mock-review");
    const rec = st.mocks[0];
    const band = mock.bandOf(1, rec.earned).name;
    expect(review.querySelector(".finish-score").textContent).toContain(`${rec.earned}`);
    expect(review.querySelector("h1").textContent).toBe(`Grade 1 mock paper: ${band}`);
    expect(review.querySelector(".mock-bands b").textContent).toContain(band);
    const rows = [...review.querySelectorAll(".breakdown-row")];
    expect(rows.map((r) => r.querySelector(".breakdown-title").textContent)).toEqual(mock.BLUEPRINT[1].sections.map((s) => s.title));
    expect(rows.map((r) => r.querySelector(".breakdown-score").textContent.split("/")[1])).toEqual(["15", "15", "15", "10", "10", "5", "5"]);
    expect(review.querySelectorAll(".mock-item")).toHaveLength(items);
    expect(review.querySelectorAll(".why-line").length).toBeGreaterThan(0);
  });

  it("credits a real extract once, in the review only", () => {
    const real = () => paper().items.find((it) => it.q.meta.excerpt);
    for (let n = 0; n < 20; n++) {
      boot(START, `mock-real-${n}`);
      startPaper();
      if (real()) break;
      localStorage.removeItem(RESUME_KEY);
    }
    expect(real()).toBeTruthy();
    expect(main().querySelector(".excerpt-credit")).toBeNull();
    answerAll();
    expect(main().querySelectorAll(".mock-review .excerpt-credit")).toHaveLength(1);
  });

  it("links every lost mark to its lesson and to practice on the objective", () => {
    boot();
    startPaper();
    answerAll();
    const lost = [...main().querySelectorAll(".mock-item.bad")];
    expect(lost.length).toBeGreaterThan(0);
    lost.forEach((item) => {
      const buttons = [...item.querySelectorAll(".mock-study button")].map((b) => b.textContent);
      expect(buttons.some((t) => t.startsWith("Lesson: "))).toBe(true);
      expect(buttons.some((t) => t.startsWith("Practise: "))).toBe(true);
    });
    const rec = inst.store.get().mocks[0];
    const first = rec.items.findIndex((it) => it.earned < it.marks);
    main().querySelectorAll(".mock-item")[first].querySelector(".mock-study button").click();
    expect(inst.router.getCurrent()).toBe("learn");
    expect(window.location.hash).toBe(`#learn/${rec.items[first].topicId}`);
  });

  it("carries on after a reload with the answers, flags and place it had", () => {
    const storage = fakeStore({ state: START });
    const bootWith = () => {
      inst = app.boot({ document, storage, seed: "mock-dom", now: () => clock, midi: midiInput.create({ navigator: {} }) });
    };
    bootApp({ seed: "mock-dom" });
    bootWith();
    startPaper();
    toChoiceScreen();
    const first = where();
    choices()[1].click();
    main().querySelector(".mock-flag").click();
    button(/^Next →$/).click();
    answerScreen();
    const place = where();
    const prompt = main().querySelector(".quiz-prompt").innerHTML;

    bootWith();
    expect(main().querySelector(".mock-resume").textContent).toContain("questions answered");
    button(/^Carry on$/).click();
    expect(where()).toBe(place);
    expect(main().querySelector(".quiz-prompt").innerHTML).toBe(prompt);
    expectNothingRevealed();
    for (let guard = 0; guard < 80 && where() !== first; guard++) button(/^← Previous$/).click();
    expect(selected()).toBe(1);
    expect(main().querySelector(".mock-flag").getAttribute("aria-pressed")).toBe("true");
    button(/^Overview$/).click();
    expect(main().textContent).toMatch(/[2-9] answered, \d+ blank, 1 flagged/);

    bootWith();
    button(/^Carry on$/).click();
    expect(onOverview()).toBe(true);
    button(/^Back to the paper$/).click();
    expect(where()).toBe(first);
    button(/^Overview$/).click();
    handIn();
    const recs = inst.store.get().mocks;
    expect(recs).toHaveLength(1);
    expect(recs[0].items.filter((it) => it.picks.some((x) => x != null)).length).toBeGreaterThanOrEqual(2);
  });

  it("reopens a staff answer as it was left after a reload", () => {
    const storage = fakeStore({ state: START });
    const bootWith = () => {
      inst = app.boot({ document, storage, seed: "mock-dom", now: () => clock, midi: midiInput.create({ navigator: {} }) });
    };
    bootApp({ seed: "mock-dom" });
    bootWith();
    startPaper();
    while (!main().querySelector(".build-panel")) button(/^Next →$/).click();
    const fresh = staffSlots();
    editStaff();
    const edited = staffSlots();
    const at = where();

    bootWith();
    expect(main().querySelector(".mock-resume").textContent).toContain("1 of");
    button(/^Carry on$/).click();
    expect(where()).toBe(at);
    expect(staffSlots()).toEqual(edited);
    expect(staffSlots()).not.toEqual(fresh);
    button(/^Overview$/).click();
    expect(main().textContent).toContain("1 answered");
  });

  it("times the paper to the grade's limit by default and hands it in when time runs out", () => {
    vi.useFakeTimers();
    const live = liveIntervals();
    boot();
    startPaper();
    expect(main().querySelector(".mock-timer").textContent).toBe("1:30:00 left");
    answerScreen();
    button(/^Overview$/).click();
    expect(main().querySelector(".mock-timer").textContent).toBe("1:30:00 left");
    clock += 61 * 1000;
    vi.advanceTimersByTime(1000);
    expect(main().querySelector(".mock-timer").textContent).toBe("1:28:59 left");
    clock += 90 * 60 * 1000;
    vi.advanceTimersByTime(1000);
    const rec = inst.store.get().mocks[0];
    expect(rec.timedOut).toBe(true);
    expect(rec.limitMin).toBe(90);
    expect(rec.items.slice(1).every((it) => it.picks.every((p) => p === null) && it.earned === 0)).toBe(true);
    expect(main().textContent).toContain("Time ran out");
    expect(live.size).toBe(0);
  });

  it("can be sat untimed", () => {
    vi.useFakeTimers();
    const live = liveIntervals();
    boot();
    startPaper(/^Untimed$/);
    expect(main().querySelector(".mock-timer").textContent).toBe("No time limit");
    expect(live.size).toBe(0);
    clock += 5 * 60 * 60 * 1000;
    button(/^Next →$/).click();
    expect(main().querySelector(".mock-sitting")).toBeTruthy();
  });

  it("stops its timer when the learner leaves the paper", () => {
    vi.useFakeTimers();
    const live = liveIntervals();
    boot();
    startPaper();
    expect(live.size).toBe(1);
    inst.router.navigate("home");
    expect(live.size).toBe(0);
  });

  it("reviews a past paper and sits the same paper again", () => {
    boot();
    startPaper();
    const firstPrompt = main().querySelector(".quiz-prompt").innerHTML;
    const items = paper().items.length;
    answerAll();
    inst.router.navigate("home");
    inst.router.navigate("mock");
    expect(main().textContent).toContain("Past papers");
    expect(main().querySelector(".mock-past .breakdown-score").textContent).toMatch(/^\d+\/75$/);
    button(/^Review$/).click();
    expect(main().querySelectorAll(".mock-item")).toHaveLength(items);
    expect(main().textContent).not.toContain("only the answers are shown");
    button(/^Sit this paper again$/).click();
    expect(main().querySelector(".quiz-prompt").innerHTML).toBe(firstPrompt);
    expect(main().querySelector(".mock-timer").textContent).toBe("1:30:00 left");
  });

  it("shows a paper marked one mark per question without bands", () => {
    const old = {
      seed: 5, grade: 2, startedAt: 1, finishedAt: 600001, limitMin: 30, timedOut: false, earned: 9, marks: 17,
      items: [{ objectiveId: "keys.relative.g2", topicId: "g2-keys", marks: 1, earned: 1, picks: ["A minor"], answers: ["A minor"] }],
    };
    boot(Object.assign({}, START, { mocks: [old] }));
    inst.router.navigate("mock");
    expect(main().querySelector(".mock-past .breakdown-score").textContent).toBe("9/17");
    button(/^Review$/).click();
    expect(main().querySelector("h1").textContent).toBe("Grade 2 mock paper: 53%");
    expect(main().textContent).toContain("without result bands");
    expect(main().textContent).not.toContain("By section");
    expect(main().querySelectorAll(".mock-item")).toHaveLength(1);
    button(/^Sit this paper again$/).click();
    expect(main().querySelector(".mock-timer").textContent).toBe("1:30:00 left");
  });
});
