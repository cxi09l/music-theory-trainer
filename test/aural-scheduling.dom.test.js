// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { answerCurrent, buttonByText, finishSession } from "./app-harness.js";

const { app, session, content } = globalThis.MTT;

function scaffold() {
  document.body.innerHTML = `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="appbar">
      <nav class="tabs">
        <button type="button" data-tab="home" class="active">Home</button>
        <button type="button" data-tab="learn">Learn</button>
        <button type="button" data-tab="aural">Aural</button>
        <button type="button" data-tab="explore">Why</button>
        <button type="button" data-tab="play">Playground</button>
      </nav>
      <select id="grade-select"></select>
      <span id="level">·</span>
      <span id="streak">🔥 0</span>
      <input type="checkbox" id="sound-toggle" checked>
      <button id="theme-toggle" type="button">🌗</button>
      <select id="session-length-select">
        <option value="5">5</option>
        <option value="10">10</option>
        <option value="20">20</option>
      </select>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore(seedState) {
  const m = new Map();
  if (seedState) m.set("mtt.v1", JSON.stringify(seedState));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const NOW = 1700000000000;

// The syllabus-last grade-4 aural topic, seeded overdue - so any "due-first"
// reordering has to visibly move it, and it isn't already first by declaration.
const g4Aural = session.auralTopics(content).filter((t) => t.grade === 4);
const dueTopicId = g4Aural[g4Aural.length - 1].id;

function seededState() {
  const srs = {};
  srs[dueTopicId] = { box: 3, seen: 6, correct: 5, streak: 2, lapses: 1, avgMs: 1500, lastSeen: 0, dueAt: NOW - 86400000 };
  return {
    stateVersion: 2,
    totalAnswered: 6,
    settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" },
    srs,
  };
}

beforeEach(() => {
  window.location.hash = "";
  scaffold();
});

describe("aural SRS scheduling - due dashboard signals", () => {
  it("badges a due topic and surfaces it in the review list", () => {
    expect(g4Aural.length).toBeGreaterThanOrEqual(2);
    const inst = app.boot({ document, storage: fakeStore(seededState()), now: () => NOW, seed: "aural-due-dom" });
    inst.router.navigate("aural");

    const badges = [...document.querySelectorAll("#main .curriculum-progress.status-due")];
    expect(badges.length).toBe(1);
    expect(badges[0].textContent.trim()).toMatch(/skill due/i);

    const dueList = document.querySelector('[data-priority-list="due"]');
    expect(dueList.querySelector(".curriculum-priority-item")).toBeTruthy();
    expect(dueList.textContent).toContain(g4Aural[g4Aural.length - 1].title.replace(/^Aural:\s*/i, ""));
  });

  it("shows no due badge when nothing is due", () => {
    const clean = { stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true, sound: true, theme: "system" } };
    const inst = app.boot({ document, storage: fakeStore(clean), now: () => NOW, seed: "aural-clean-dom" });
    inst.router.navigate("aural");
    expect(document.querySelectorAll("#main .curriculum-progress.status-due").length).toBe(0);
    expect(document.querySelector('[data-priority-list="due"]').textContent).toMatch(/Nothing is due/);
  });
});

describe("aural practice - its own session", () => {
  const start = (label) => buttonByText(new RegExp(`^${label}$`)).click();
  const boot = (seed, state) => app.boot({ document, storage: fakeStore(state || seededState()), now: () => NOW, seed });
  const changeGrade = (grade) => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const select = document.getElementById("grade-select");
    select.value = String(grade);
    select.dispatchEvent(new window.Event("change"));
    confirm.mockRestore();
  };
  const saved = (inst) => inst.ctx.quizResume.load(inst.ctx.resumeStore);
  const label = () => document.querySelector(".topic-label").textContent;

  beforeEach(() => localStorage.clear());

  it("Home counts due aural skills an aural session can ask", () => {
    boot("home-due");
    expect(document.querySelector(".aural-due").textContent).toMatch(/due for review/);

    const above = seededState();
    above.settings.grade = 3;
    scaffold();
    boot("home-above", above);
    expect(document.querySelector(".aural-due")).toBeNull();
  });

  it("starts from Home and from the Aural tab, and theory starts separately", () => {
    const inst = boot("starts");
    start("Practise aural");
    expect(saved(inst).label).toBe("Grade 4 aural");
    inst.router.navigate("aural");
    start("Practise aural");
    expect(saved(inst).label).toBe("Grade 4 aural");
    inst.router.navigate("home");
    start("Practise theory");
    expect(saved(inst).label).toBe("Grade 4 theory");
  });

  it("resumes the same aural session after a reload", () => {
    const inst = boot("resume-a");
    start("Practise aural");
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
    const before = [label(), document.querySelector(".quiz-prompt").innerHTML];
    scaffold();
    boot("resume-b", inst.store.get());
    start("Resume");
    expect([label(), document.querySelector(".quiz-prompt").innerHTML]).toEqual(before);
    expect(document.querySelector(".progress-count").textContent).toBe("2 / 10");
  });

  it("stays aural when the grade is changed part-way", () => {
    const inst = boot("grade-change");
    start("Practise aural");
    changeGrade(2);
    expect(saved(inst).label).toBe("Grade 2 aural");
  });

  it("stays aural when the grade is changed on the summary screen", () => {
    const inst = boot("grade-change-end");
    start("Practise aural");
    finishSession();
    changeGrade(2);
    expect(saved(inst).label).toBe("Grade 2 aural");
  });

  it("leaves the theory grade's evidence alone", () => {
    const inst = boot("evidence");
    start("Practise aural");
    answerCurrent();
    expect(inst.store.get().totalAnswered).toBe(7);
    expect(inst.store.get().gradeHistory).toEqual({});
    inst.router.navigate("home");
    start("Practise theory");
    answerCurrent();
    expect(Object.values(inst.store.get().gradeHistory).flat()).toHaveLength(1);
  });
});
