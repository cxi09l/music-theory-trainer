// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { bootApp, buttonByText, finishSession } from "./app-harness.js";
import { masterUpTo } from "./srs-fixtures.js";

const { session, content } = globalThis.MTT;

function boot() {
  return bootApp({
    seed: "grade-suggest",
    now: () => 1700000000000,
    state: {
      stateVersion: 3,
      srs: masterUpTo(session.quizableTopics(content), 4),
      settings: { grade: 2, gradeChosen: true, sound: false, sessionLength: 5, autoGrade: false },
    },
  });
}

function playSession(inst, arg) {
  inst.router.navigate("quiz", arg);
  const tags = [];
  finishSession(() => {
    if (document.querySelector(".stretch-tag")) tags.push(document.querySelector(".topic-label").textContent);
  });
  expect(document.querySelector(".finish-card")).toBeTruthy();
  return tags;
}

let inst;
beforeEach(() => { inst = boot(); });

describe("grade suggestion", () => {
  it("offers to move up at the end of a session, and switches only when accepted", () => {
    playSession(inst);
    const card = document.querySelector(".grade-suggestion");
    expect(card.querySelector("h2").textContent).toBe("Ready for Grade 5?");
    expect(inst.store.settings().grade).toBe(2);

    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(document.getElementById("grade-select").value).toBe("5");
    expect(card.textContent).toMatch(/now working at Grade 5/);
  });

  it("remembers a declined suggestion at session end, but still shows it on Progress", () => {
    playSession(inst);
    buttonByText(/Stay on Grade 2/).click();
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    expect(inst.store.settings().gradeSuggestionDismissed).toEqual({ from: 2, to: 5 });

    playSession(inst);
    expect(document.querySelector(".grade-suggestion")).toBeNull();

    inst.router.navigate("progress");
    expect(document.querySelector(".grade-suggestion h2").textContent).toBe("Ready for Grade 5?");
    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(inst.store.settings().gradeSuggestionDismissed).toBeNull();
    expect(document.querySelector("#main h1").textContent).toBe("Your progress");
    expect(document.querySelector(".grade-suggestion")).toBeNull();
  });

  it("leaves single-topic practice alone", () => {
    const topic = content.grades[0].topics[0];
    playSession(inst, { single: topic });
    expect(document.querySelector(".grade-suggestion")).toBeNull();
  });

  it("links to the placement check from Progress", () => {
    inst.router.navigate("progress");
    buttonByText(/Re-check my level/).click();
    expect(inst.router.getCurrent()).toBe("placement");
  });
});

const mastered = (grade) => masterUpTo(session.quizableTopics(content), grade);
const ones = (n) => Array(n).fill(1);

function bootAuto(settings, gradeHistory, srs = {}) {
  return bootApp({
    seed: "auto-grade",
    now: () => 1700000000000,
    state: {
      stateVersion: 3,
      srs,
      gradeHistory,
      settings: Object.assign({ gradeChosen: true, sound: false, sessionLength: 5 }, settings),
    },
  });
}

describe("automatic grading", () => {
  it("mixes in tagged next-grade questions and moves up, with a way back", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(12) }, mastered(2));
    const tags = playSession(app);
    expect(tags).toHaveLength(2);
    tags.forEach((label) => expect(label).toMatch(/^Grade 3 ·.*stretch$/));

    const card = document.querySelector(".grade-change");
    expect(card.querySelector("h2").textContent).toBe("🎉 You've moved up to Grade 3");
    expect(app.store.settings().grade).toBe(3);
    expect(document.getElementById("grade-select").value).toBe("3");
    expect(document.querySelector(".grade-suggestion")).toBeNull();

    buttonByText(/Stay on Grade 2 for now/).click();
    expect(app.store.settings().grade).toBe(2);
    expect(app.store.get().gradeHistory[3]).toBeUndefined();
    expect(card.textContent).toMatch(/Staying on Grade 2/);
  });

  it("reports stretch progress when the move up is not yet earned", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20) });
    playSession(app);
    expect(app.store.settings().grade).toBe(2);
    expect(document.querySelector(".grade-change h2").textContent).toBe("Grade 3 stretch");
  });

  it("keeps a grade the learner picks after a move, until fresh results call for another", () => {
    const app = bootAuto({ grade: 3 }, { 2: ones(20), 3: ones(20) }, mastered(3));
    app.store.chooseGrade(2);
    playSession(app);
    expect(app.store.settings().grade).toBe(2);

    const up = bootAuto({ grade: 2 }, { 2: ones(20), 3: Array(20).fill(0) }, mastered(3));
    up.store.chooseGrade(3);
    playSession(up);
    expect(up.store.settings().grade).toBe(3);
  });

  it("holds a move up until every skill in the grade has come up", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: ones(20) }, mastered(1));
    playSession(app);
    expect(app.store.settings().grade).toBe(2);
    expect(document.querySelector(".grade-change").textContent).toMatch(/try every Grade 2 skill \(\d+ of \d+ so far\)/);
  });

  it("steps down after a run of poor answers", () => {
    const app = bootAuto({ grade: 3 }, { 3: Array(12).fill(0) });
    expect(playSession(app)).toHaveLength(0);
    expect(document.querySelector(".grade-change h2").textContent).toBe("Back to Grade 2 for a while");
    expect(app.store.settings().grade).toBe(2);
    buttonByText(/Keep Grade 3/).click();
    expect(app.store.settings().grade).toBe(3);
    expect(app.store.get().gradeHistory[3]).toBeUndefined();
  });

  it("does nothing on its own when switched off", () => {
    const app = bootAuto({ grade: 2, autoGrade: false }, { 2: ones(20), 3: ones(12) });
    expect(playSession(app)).toHaveLength(0);
    expect(app.store.settings().grade).toBe(2);
    expect(document.querySelector(".grade-change")).toBeNull();
  });

  it("leaves single-topic practice out of the results", () => {
    const app = bootAuto({ grade: 2 }, {});
    playSession(app, { single: content.grades[0].topics[0] });
    expect(app.store.get().gradeHistory).toEqual({});
    expect(document.querySelector(".grade-change")).toBeNull();
  });

  it("says where things stand on Progress", () => {
    const app = bootAuto({ grade: 2 }, { 2: ones(20), 3: [1, 0] }, mastered(2));
    app.router.navigate("progress");
    expect(document.querySelector("#main").textContent)
      .toMatch(/adjusts automatically.*About 40% of each theory session is now Grade 3 stretch questions. You've got 1 of your last 2 Grade 3 questions right/);
  });
});
