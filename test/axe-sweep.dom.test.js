// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import axe from "axe-core";
import answerModes from "../src/ui/quiz/answer-modes.js";
import { fakeStore, finishSession } from "./app-harness.js";

const { app, midiInput, quizResume, content, rng, diagnose } = globalThis.MTT;

// jsdom cannot run these, so they need a real browser:
// - color-contrast: jsdom does no layout or painting.
// - label-content-name-mismatch: detects icon ligatures through <canvas>.
const RULES_OFF = { "color-contrast": { enabled: false }, "label-content-name-mismatch": { enabled: false } };

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const page = html.slice(html.indexOf(">", html.indexOf("<html")) + 1, html.indexOf("</html>"));

let inst;
function boot() {
  document.documentElement.innerHTML = page;
  document.documentElement.lang = /<html lang="([^"]+)"/.exec(html)[1];
  localStorage.removeItem(quizResume.KEY);
  window.location.hash = "";
  inst = app.boot({
    document, seed: "axe", now: () => 1700000000000, midi: midiInput.create({ navigator: {} }),
    storage: fakeStore({ state: { stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true } } }),
  });
}

// Due, weak and strong objectives, misses and a repeated misconception: the
// cards home, learn and progress only show to a learner with history.
function giveHistory() {
  const store = inst.store;
  const [slip] = Object.keys(diagnose.MISCONCEPTIONS);
  const topics = [...content.grades.slice(0, 4), ...content.auralGrades.slice(0, 2)].flatMap((g) => g.topics);
  topics.forEach((topic, i) => {
    for (const objective of topic.objectives || []) {
      for (let n = 0; n < 4; n++) store.recordAnswer(objective.id, { correct: i % 3 !== 0, now: 1700000000000 - (i + n) * 86400000 });
    }
    if (i % 3 === 0) {
      store.recordMiss({ topicId: topic.id, topicTitle: topic.title, grade: 1, prompt: "Name this note", yourAnswer: "D", correctAnswer: "C", misconceptions: [slip] });
    }
  });
}

async function violations() {
  const result = await axe.run(document, { rules: RULES_OFF });
  return result.violations.map((v) => `${v.id}: ${v.help}\n  ` + v.nodes.map((n) => n.html.slice(0, 160)).join("\n  "));
}

const writtenTopics = content.grades.flatMap((g) => g.topics);
const auralTopics = content.auralGrades.flatMap((g) => g.topics);

const routes = [
  ...["home", "learn", "aural", "exams", "explore", "play", "progress", "placement", "reference", "data"].map((name) => [name]),
  ...writtenTopics.map((t) => ["learn", t.id]),
  ...auralTopics.map((t) => ["aural", t.id]),
  ["teach"], ...writtenTopics.map((t) => ["teach", t.id]),
  ...content.explainers.map((e) => ["explore", e.id]),
  ...content.reference.map((s) => ["reference", s.id]),
];

// One question for each way of answering, and for each shape of staff-writing
// task, so a new answer mode or build-task option is swept without listing it.
function sampleQuestions() {
  const samples = new Map();
  for (const topic of [...writtenTopics, ...auralTopics]) {
    for (const objective of topic.objectives || []) {
      const q = topic.questions.forObjective(objective.id, rng.create("axe"));
      if (!q) continue;
      const shape = answerModes.forQuestion(q).id + (q.buildTask ? " " + Object.keys(q.buildTask).sort().join(",") : "");
      if (!samples.has(shape)) samples.set(shape, { name: `${answerModes.forQuestion(q).id}: ${objective.id}`, topic, q });
    }
  }
  return [...samples.values()];
}

const sweepRoute = async (_, name, arg) => {
  inst.router.navigate(name, arg);
  expect(await violations()).toEqual([]);
};
const routeCases = (list) => list.map(([name, arg]) => [arg ? `${name}/${arg}` : name, name, arg]);

describe("axe rule sweep - new learner", () => {
  beforeAll(boot);

  it.each(routeCases(routes))("%s", sweepRoute);

  it.each(sampleQuestions().map((s) => [s.name, s]))("quiz %s, before and after the reveal", async (_, { topic, q }) => {
    inst.router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
    expect(await violations()).toEqual([]);
    const idk = document.querySelector(".idk-btn");
    if (idk) {
      idk.click();
      expect(await violations()).toEqual([]);
    }
  });
});

describe("axe rule sweep - returning learner", () => {
  beforeAll(() => { boot(); giveHistory(); });

  it.each(routeCases(["home", "learn", "aural", "progress", "data"].map((name) => [name])))("%s", sweepRoute);

  it("a taught step's question, its feedback and the end of the chapter", async () => {
    const press = (re) => [...document.querySelectorAll("#main button")].find((b) => re.test(b.textContent)).click();
    inst.router.navigate("teach", "g1-rhythm");
    press(/^Try a question$/);
    expect(await violations()).toEqual([]);
    document.querySelector(".idk-btn").click();
    expect(await violations()).toEqual([]);
    press(/^Next step$/);
    press(/^Skip the question$/);
    expect(document.querySelector("h1").textContent).toMatch(/Chapter done/);
    expect(await violations()).toEqual([]);
  });

  it("the end-of-session summary", async () => {
    inst.router.navigate("quiz");
    finishSession();
    expect(document.querySelector("#main .finish-card")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it("with the settings and library menus open", async () => {
    inst.router.navigate("home");
    document.getElementById("settings-toggle").click();
    document.getElementById("library-toggle").click();
    expect(await violations()).toEqual([]);
  });

  it("a mock paper: landing, questions, overview, hand-in and review", async () => {
    const press = (re) => [...document.querySelectorAll("#main button")].find((b) => re.test(b.textContent)).click();
    inst.router.navigate("mock");
    expect(await violations()).toEqual([]);
    press(/^Start the paper$/);
    const seen = new Set();
    while (!document.querySelector(".mock-overview")) {
      const kind = document.querySelector(".build-panel") ? "staff" : document.querySelector(".extract-part") ? "extract" : "choice";
      if (!seen.has(kind)) {
        seen.add(kind);
        if (kind !== "staff") document.querySelector(".mock-choice").click();
        document.querySelector(".mock-flag").click();
        expect(await violations()).toEqual([]);
      }
      press(/^Next →$|^Overview →$/);
    }
    expect([...seen].sort()).toEqual(["choice", "extract", "staff"]);
    expect(await violations()).toEqual([]);
    press(/^Hand in the paper$/);
    expect(await violations()).toEqual([]);
    press(/^Yes, hand it in$/);
    expect(document.querySelector(".mock-review")).not.toBeNull();
    expect(await violations()).toEqual([]);
  });

  it("an aural test: landing, each kind of part, and the result", async () => {
    const press = (re) => [...document.querySelectorAll("#main button")].find((b) => re.test(b.textContent)).click();
    inst.router.navigate("aural-test");
    expect(await violations()).toEqual([]);
    press(/^Start the tests$/);
    const seen = new Set();
    while (!document.querySelector(".mock-review")) {
      for (const item of document.querySelectorAll(".aural-test-item")) {
        const pick = item.querySelector(".mock-choice") || item.querySelector(".aural-test-self .choice") || item.querySelector(".describe-value");
        let kind = "performed";
        if (pick.classList.contains("mock-choice")) kind = "choice";
        else if (pick.classList.contains("describe-value")) kind = "describe";
        if (!seen.has(kind)) {
          seen.add(kind);
          expect(await violations()).toEqual([]);
        }
        pick.click();
      }
      press(/^Next →$|^Finish the tests$/);
    }
    expect([...seen].sort()).toEqual(["choice", "describe", "performed"]);
    expect(await violations()).toEqual([]);
  });

  it("with an explainer open in a modal", async () => {
    inst.router.navigate("learn", writtenTopics[0].id);
    document.querySelector(".dig-deeper").click();
    expect(document.querySelector(".explainer-modal-overlay")).not.toBeNull();
    expect(await violations()).toEqual([]);
    document.querySelector(".explainer-modal-close").click();
  });
});
