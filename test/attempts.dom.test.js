// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { bootApp, buttonByText, giveUp } from "./app-harness.js";

const { music: M, quizResume } = globalThis.MTT;
const OBJECTIVE = "intervals.number.g2";
const meta = { objectiveId: OBJECTIVE, taskKind: "recognise", strand: "intervals", difficulty: 2 };
const note = (letter, octave) => ({ letter, accidental: 0, octave });

let instance;
beforeEach(() => { instance = bootApp({ seed: "attempts", now: () => 1700000000000 }); });

const main = () => document.getElementById("main");
const hint = () => main().querySelector(".retry-hint");
const reveal = () => main().querySelector(".reveal");
const choice = (text) => [...main().querySelectorAll(".choice")].find((b) => b._choice === text);
const choiceQ = (extra = {}) => ({ prompt: "Pick b", choices: ["a", "b", "c", "d"], answer: "b", explanation: "It is b.", meta: { ...meta }, ...extra });

function ask(q, topic = {}) {
  instance.router.navigate("quiz", { single: { id: "test-topic", grade: 2, title: "Test topic", questions: () => ({ ...q, meta: { ...q.meta } }), ...topic } });
}
const misses = () => instance.store.get().misses || [];

describe("a wrong choice", () => {
  it("gets a hint and another try, without showing the answer", () => {
    ask(choiceQ());
    choice("a").click();
    expect(hint().textContent).toMatch(/Not quite/);
    expect(document.activeElement).toBe(hint());
    expect(reveal()).toBeNull();
    expect(main().querySelector(".choice.correct")).toBeNull();
    expect(choice("a").disabled).toBe(true);
    expect(choice("b").disabled).toBe(false);
  });

  it("counts as one miss however the question ends", () => {
    ask(choiceQ());
    choice("a").click();
    const card = JSON.stringify(instance.store.cardFor(OBJECTIVE));
    const logged = JSON.stringify(misses());
    expect(logged).not.toBe("[]");
    choice("c").click();
    choice("b").click();
    expect(reveal().classList.contains("good")).toBe(true);
    expect(reveal().textContent).toMatch(/Got it on try 3\. This still counts as a miss/);
    expect(hint()).toBeNull();
    expect(JSON.stringify(instance.store.cardFor(OBJECTIVE))).toBe(card);
    expect(JSON.stringify(misses())).toBe(logged);
  });

  it("shows the answer on request", () => {
    ask(choiceQ());
    choice("a").click();
    giveUp();
    expect(reveal().classList.contains("bad")).toBe(true);
    expect(reveal().textContent).toMatch(/the answer is b/);
    expect(choice("b").classList.contains("correct")).toBe(true);
  });

  it("shows the answer once only one choice is left", () => {
    ask(choiceQ());
    ["a", "c", "d"].forEach((c) => { expect(reveal()).toBeNull(); choice(c).click(); });
    expect(reveal().classList.contains("bad")).toBe(true);
  });

  it("shows the answer at once on a two-way question", () => {
    ask(choiceQ({ choices: ["a", "b"] }));
    choice("a").click();
    expect(hint()).toBeNull();
    expect(reveal()).toBeTruthy();
  });

  it("cannot be picked again with its number key", () => {
    ask(choiceQ());
    const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("1");
    key("1");
    expect(reveal()).toBeNull();
    key("2");
    expect(reveal().textContent).toMatch(/try 2/);
  });

  it("moves the resume point on, so a reload cannot ask it again", () => {
    ask(choiceQ());
    choice("a").click();
    expect(quizResume.load(instance.ctx.resumeStore, 1700000000000).idx).toBe(1);
  });
});

describe("the hint", () => {
  const interval = { choices: ["a 2nd", "a 3rd", "a 4th", "a 5th"] };
  const lessons = { microLessons: { [OBJECTIVE]: { point: "Count the letters.", example: null } }, objectives: [{ id: OBJECTIVE, title: "Intervals" }] };

  it("says what was picked, then the rule behind the slip", () => {
    ask(choiceQ({ choices: ["2nd", "3rd", "4th", "5th"], answer: "4th", meta: { ...meta, type: "intervalNumber", number: 4, semitones: 5, distractors: {}, choiceNotes: { "3rd": "a note" } } }), lessons);
    choice("3rd").click();
    expect(hint().textContent).toMatch(/a note .*count both end notes/);
  });

  it("adds the skill's point when no slip is recognised", () => {
    ask(choiceQ({ meta: { ...meta, choiceNotes: { a: "A is the first letter." } } }), lessons);
    choice("a").click();
    expect(hint().textContent).toMatch(/A is the first letter\. Count the letters/);
    choice("c").click();
    expect(hint().textContent).toMatch(/Count the letters/);
    expect(main().querySelectorAll(".retry-hint")).toHaveLength(1);
  });

  it("leaves out a point that would name the answer", () => {
    ask(choiceQ({ choices: ["2nd", "3rd", "4th", "5th"], answer: "4th", meta: { ...meta, choiceNotes: { "3rd": "Three letters." } } }),
      { ...lessons, microLessons: { [OBJECTIVE]: { point: "D up to G is a 4th.", example: null } } });
    choice("3rd").click();
    expect(hint().textContent).toMatch(/Three letters/);
    expect(hint().textContent).not.toMatch(/4th/);
  });

  it("is repeated beside the answer, so a later success still explains the first mistake", () => {
    ask(choiceQ({ meta: { ...meta, choiceNotes: { a: "A is the first letter." } } }), lessons);
    choice("a").click();
    choice("b").click();
    expect(reveal().textContent).toMatch(/Your first answer: A is the first letter/);
  });

  it("asks for another listen when there is nothing else to go on", () => {
    ask({ ...choiceQ(interval), answer: "a 3rd", audio: () => {} });
    choice("a 4th").click();
    expect(hint().textContent).toMatch(/Listen again/);
  });
});

describe("a wrong answer on the staff", () => {
  const press = (k) => main().querySelector(".note-slot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
  const check = () => buttonByText(/Check answer/).click();
  const build = (task) => ask(choiceQ({ choices: ["Correct", "Not yet"], answer: "Correct", buildTask: {
    clef: "treble", editableCols: [0], columns: [[note("C", 4)]], spelling: "exact", ignoreOctave: true,
    range: { minMidi: M.noteToMidi("C4"), maxMidi: M.noteToMidi("C6") }, answerText: "D", ...task } }));

  it("can be corrected in place, its marks going with the next edit", () => {
    build({ target: [note("D", 4)] });
    check();
    expect(hint().textContent).toMatch(/C is not the letter you need/);
    expect(main().querySelector(".note-slot.error")).toBeTruthy();
    press("ArrowUp");
    expect(main().querySelector(".note-slot.error, .validity-mark")).toBeNull();
    check();
    expect(reveal().textContent).toMatch(/Got it on try 2/);
    expect(misses()).toHaveLength(1);
  });

  it("keeps the answer out of the marks' labels until it is shown", () => {
    build({ check: { check: "notes", target: [note("D", 4)] } });
    check();
    expect(main().textContent + main().querySelector(".note-slot").getAttribute("aria-label")).not.toMatch(/should be/);
    giveUp();
    expect(main().querySelector(".note-slot").getAttribute("aria-label")).toMatch(/should be D/);
    expect(main().querySelector(".staff-editor").classList.contains("locked")).toBe(true);
  });
});
