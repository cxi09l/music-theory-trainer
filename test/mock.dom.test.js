// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bootApp, buttonByText, fakeStore } from "./app-harness.js";

const { app, midiInput } = globalThis.MTT;
const RESUME_KEY = globalThis.MTT.quizResume.MOCK_KEY;
const START = { stateVersion: 3, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } };

const main = () => document.getElementById("main");
const where = () => main().querySelector(".mock-where").textContent;
const marked = () => main().querySelectorAll(".choice.correct, .choice.wrong, .feedback, .build-panel .error, .extract-feedback");

// Picks the first choice (or submits the staff as it stands) and hands it in.
function answerOne() {
  if (main().querySelector(".build-panel")) {
    buttonByText(/^Submit answer$/).click();
    return;
  }
  main().querySelector(".mock-choice:not(:disabled)").click();
  main().querySelector(".mock-actions .btn:not(.ghost):not(:disabled)").click();
}

function answerAll() {
  for (let guard = 0; guard < 60 && !main().querySelector(".mock-review"); guard++) answerOne();
}

let clock;
let inst;
function boot(state) {
  inst = bootApp({ seed: "mock-dom", state: state || START, now: () => clock });
  return inst;
}
function startPaper(limit) {
  inst.router.navigate("mock");
  if (limit) buttonByText(new RegExp(`^${limit}$`)).click();
  buttonByText(/^Start the paper$/).click();
}

beforeEach(() => { clock = 1_000_000_000_000; });
afterEach(() => { vi.useRealTimers(); localStorage.removeItem(RESUME_KEY); });

describe("DOM - mock papers", () => {
  it("is set apart from practice before it starts, from Home", () => {
    boot();
    buttonByText(/Mock paper/).click();
    expect(inst.router.getCurrent()).toBe("mock");
    const text = main().textContent;
    expect(text).toContain("Practice");
    expect(text).toContain("Nothing is marked until you hand the paper in");
    expect(text).toContain("never changes your practice");
    expect(buttonByText(/^Start the paper$/)).toBeTruthy();
  });

  it("never marks an answer while the paper is being sat", () => {
    boot();
    startPaper();
    expect(where()).toContain("Question 1 of 13");
    for (let i = 0; i < 12; i++) {
      answerOne();
      expect(marked()).toHaveLength(0);
    }
    expect(main().querySelector(".extract-part")).toBeTruthy();
    expect(main().textContent).toContain("Part 1 of");
    for (let i = 0; i < 4; i++) {
      answerOne();
      expect(marked()).toHaveLength(0);
    }
  });

  it("lets a choice change until it is handed in, by click or number key", () => {
    boot();
    startPaper();
    while (main().querySelector(".build-panel")) answerOne();
    const next = () => main().querySelector(".mock-actions .btn:not(.ghost)");
    expect(next().disabled).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
    const choices = [...main().querySelectorAll(".mock-choice")];
    expect(choices[1].getAttribute("aria-pressed")).toBe("true");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "3", ctrlKey: true, bubbles: true }));
    expect(choices[2].getAttribute("aria-pressed")).toBe("false");
    choices[0].click();
    expect(choices[0].classList.contains("selected")).toBe(true);
    expect(choices[1].classList.contains("selected")).toBe(false);
    expect(next().disabled).toBe(false);
  });

  it("marks the whole paper at the end and keeps it out of practice", () => {
    boot();
    startPaper();
    answerAll();
    const st = inst.store.get();
    expect(st.mocks).toHaveLength(1);
    expect(st.mocks[0].items).toHaveLength(13);
    expect(st.totalAnswered).toBe(0);
    expect(st.srs).toEqual({});
    expect(st.misses).toEqual([]);
    expect(localStorage.getItem(RESUME_KEY)).toBeNull();
    const review = main().querySelector(".mock-review");
    expect(review.querySelector(".finish-score").textContent).toContain(`${st.mocks[0].earned}`);
    expect(review.querySelectorAll(".mock-item")).toHaveLength(13);
    expect(review.querySelectorAll(".why-line").length).toBeGreaterThan(0);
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

  it("carries on after a reload without asking or counting an answer twice", () => {
    const storage = fakeStore({ state: START });
    const bootWith = () => {
      inst = app.boot({ document, storage, seed: "mock-dom", now: () => clock, midi: midiInput.create({ navigator: {} }) });
    };
    bootApp({ seed: "mock-dom" });
    bootWith();
    startPaper();
    const asked = [];
    for (let i = 0; i < 3; i++) {
      asked.push(main().querySelector(".quiz-prompt").innerHTML);
      answerOne();
    }
    const fourth = main().querySelector(".quiz-prompt").innerHTML;

    bootWith();
    expect(main().querySelector(".mock-resume")).toBeTruthy();
    buttonByText(/^Carry on$/).click();
    expect(where()).toContain("Question 4 of 13");
    expect(main().querySelector(".quiz-prompt").innerHTML).toBe(fourth);
    expect(marked()).toHaveLength(0);

    answerAll();
    const rec = inst.store.get().mocks;
    expect(rec).toHaveLength(1);
    expect(rec[0].items).toHaveLength(13);
    expect(rec[0].items.slice(0, 3).every((it) => it.picks.every((p) => p !== null))).toBe(true);
  });

  it("hands the paper in when the time runs out, leaving the rest blank", () => {
    vi.useFakeTimers();
    boot();
    startPaper("30 minutes");
    expect(main().querySelector(".mock-timer").textContent).toBe("30:00 left");
    answerOne();
    clock += 30 * 60 * 1000;
    vi.advanceTimersByTime(1000);
    const rec = inst.store.get().mocks[0];
    expect(rec.timedOut).toBe(true);
    expect(rec.limitMin).toBe(30);
    expect(rec.items.slice(1).every((it) => it.picks.every((p) => p === null) && it.earned === 0)).toBe(true);
    expect(main().textContent).toContain("Time ran out");
  });

  it("hands in early only on a second press", () => {
    boot();
    startPaper();
    answerOne();
    const early = buttonByText(/^Hand in early$/);
    early.click();
    expect(main().querySelector(".mock-review")).toBeNull();
    expect(early.textContent).toContain("Unanswered questions score nothing");
    early.click();
    expect(main().querySelector(".mock-review")).toBeTruthy();
    expect(inst.store.get().mocks[0].items.filter((it) => it.picks.some((p) => p !== null)).length).toBeLessThanOrEqual(1);
  });

  it("reviews a past paper and sits the same paper again", () => {
    boot();
    startPaper();
    const firstPrompt = main().querySelector(".quiz-prompt").innerHTML;
    answerAll();
    inst.router.navigate("home");
    inst.router.navigate("mock");
    expect(main().textContent).toContain("Past papers");
    buttonByText(/^Review$/).click();
    expect(main().querySelectorAll(".mock-item")).toHaveLength(13);
    expect(main().textContent).not.toContain("only the answers are shown");
    buttonByText(/^Sit this paper again$/).click();
    expect(main().querySelector(".quiz-prompt").innerHTML).toBe(firstPrompt);
  });
});
