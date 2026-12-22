// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { bootApp, buttonByText, giveUp } from "./app-harness.js";

const main = () => document.getElementById("main");
const press = (re) => buttonByText(re).click();
const title = () => main().querySelector("h1").textContent;
const seenGrade = (state) => ({ stateVersion: 3, srs: {}, settings: { grade: 4, gradeChosen: true, sound: false }, ...state });
const answer = () => {
  main().querySelector(".choice:not(:disabled), .idk-btn:not(:disabled)").click();
  giveUp();
};

describe("a grade intro", () => {
  it("starts from Home, teaches, then asks with the lesson folded away, and scores nothing", () => {
    const { store } = bootApp({ seed: "teach" });
    const before = JSON.stringify([store.get().srs, store.get().totalAnswered, store.get().gradeHistory, store.get().misses]);
    press(/^Start$/);
    expect(title()).toBe("Grade 4: what's new");
    expect(main().querySelectorAll(".teach-chapter")).toHaveLength(12);
    press(/^Start: /);
    expect(main().querySelector(".teach-point")).toBeTruthy();
    expect(document.activeElement).toBe(main().querySelector("h1"));
    press(/^Try a question$/);
    expect(main().querySelector(".teach-point")).toBeNull();
    answer();
    expect(main().querySelector(".reveal")).toBeTruthy();
    expect(main().textContent).not.toMatch(/counts as a miss/);
    press(/^Finish the chapter$/);
    expect(title()).toMatch(/^Chapter done: /);
    expect(JSON.stringify([store.get().srs, store.get().totalAnswered, store.get().gradeHistory, store.get().misses])).toBe(before);
    expect(Object.keys(store.get().taught)).toEqual(["keys.scale-degree.names"]);
  });

  it("picks a chapter up where it was left", () => {
    const inst = bootApp({ state: seenGrade({ taught: { "notation.clef.alto": 1 } }) });
    inst.router.navigate("teach", "g4-alto-clef");
    expect(title()).toBe("Place notes in the alto clef");
    press(/^Previous step$/);
    expect(title()).toBe("Read the alto clef");
  });

  it("goes on to the next chapter, or can stop", () => {
    const inst = bootApp({ state: seenGrade() });
    inst.router.navigate("teach", "g4-degree-names");
    press(/^Skip the question$/);
    press(/^Next chapter: /);
    expect(inst.router.getParam()).toBe("g4-intervals");
  });

  it("offers another grade without switching to it", () => {
    const { chapters } = { chapters: globalThis.MTT.content.grades[0].topics };
    const taught = Object.fromEntries(chapters.flatMap((t) => (t.vocabulary ? t.vocabulary.map((g, i, all) => `${g.objectiveId}#${all.filter((x) => x.objectiveId === g.objectiveId).indexOf(g) + 1}`) : t.objectives.map((o) => o.id))).map((id) => [id, 1]));
    const inst = bootApp({ state: seenGrade({ taught }) });
    inst.router.navigate("teach", "grade-1");
    expect(title()).toBe("Grade 1: all covered");
    expect(inst.store.settings().grade).toBe(4);
    press(/^Make Grade 1 my grade/);
    expect(inst.store.settings().grade).toBe(1);
  });

  it("can be hidden from Home and stays in Learn", () => {
    const inst = bootApp({ state: seenGrade() });
    press(/^Hide$/);
    inst.router.navigate("home", undefined, { force: true });
    expect(main().querySelector(".grade-intro")).toBeNull();
    inst.router.navigate("learn");
    expect(main().querySelector(".grade-intro")).toBeTruthy();
    expect(main().querySelectorAll(".intro-picker .grade-pick")).toHaveLength(8);
  });

  it("gives a reading step to a topic with no questions", () => {
    const inst = bootApp({ state: seenGrade() });
    inst.router.navigate("teach", "g6-harmony-write");
    expect(buttonByText(/^Try a question$/)).toBeUndefined();
    press(/^Next$/);
    expect(title()).toMatch(/^Chapter done/);
  });
});

describe("a skill already taught", () => {
  it("is not introduced again in practice", () => {
    const ask = (state) => {
      const inst = bootApp({ seed: "x", state: seenGrade(state) });
      const topic = inst.ctx.topics.find(inst.ctx.content, "g4-alto-clef");
      inst.router.navigate("quiz", { single: inst.ctx.session.objectiveUnit(topic, "notation.clef.alto") });
      return main().querySelector(".micro-lesson");
    };
    expect(ask({}).textContent).toMatch(/Teach me step by step/);
    expect(ask({ taught: { "notation.clef.alto": 1 } })).toBeNull();
  });
});
