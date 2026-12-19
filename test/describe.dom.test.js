// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { bootApp, buttonByText } from "./app-harness.js";

const OBJECTIVE = "aural-features.describe-multiple.g8";
const LOUD = "Loud (forte)";
const VALUES = {
  dynamics: [LOUD, "Quiet (piano)", "Getting louder (crescendo)", "Getting quieter (diminuendo)"],
  tonality: ["Major", "Minor"],
  articulation: ["Smooth (legato)", "Detached (staccato)"],
  texture: ["A single melodic line", "A melody with chordal accompaniment", "Two independent moving lines"],
};
const ANSWERS = { dynamics: LOUD, tonality: "Minor", articulation: "Smooth (legato)", texture: "A single melodic line" };
const LABELS = { dynamics: "Dynamics", tonality: "Tonality", articulation: "Articulation", texture: "Texture" };

function describeTopic() {
  const categories = Object.keys(VALUES).map((id) => ({
    id, label: LABELS[id], values: VALUES[id], answer: ANSWERS[id], explanation: `Why ${id}.`,
  }));
  return {
    id: "describe-test",
    grade: 8,
    title: "Describe test",
    questions: () => ({
      prompt: "Listen, then describe the music.",
      describe: { open: true, require: 3, categories },
      answer: categories.map((c) => `${c.label}: ${c.answer}`).join("; "),
      explanation: `<ul class="describe-model"><li>Model.</li></ul>`,
      meta: { objectiveId: OBJECTIVE, taskKind: "describe", strand: "aural-features", difficulty: 8 },
    }),
  };
}

const main = () => document.getElementById("main");
const field = (label) => [...main().querySelectorAll(".describe-cat")].find((f) => f.querySelector("legend").textContent === label);
const chip = (label, value) => [...field(label).querySelectorAll(".describe-value")].find((b) => b.textContent === value);
function type(label, text) {
  const input = field(label).querySelector("input");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return field(label).querySelector(".describe-read").textContent;
}
const submit = () => buttonByText(/^Submit description$/).click();

let inst;
beforeEach(() => {
  inst = bootApp({ seed: "describe-dom", state: { stateVersion: 3, srs: {}, settings: { grade: 8, gradeChosen: true, sound: false } } });
  inst.router.navigate("quiz", { single: describeTopic() });
});

describe("DOM - describing the music", () => {
  it("offers each feature as a category, with nothing marked or modelled before submitting", () => {
    expect(main().querySelectorAll(".describe-cat")).toHaveLength(4);
    expect(main().textContent).toMatch(/0 described, at least 3 asked for/);
    expect(main().querySelector(".describe-model")).toBeNull();
    expect(main().querySelector(".describe-mark")).toBeNull();
  });

  it("says how typed words read, and keeps a pick and typed words from both counting", () => {
    expect(type("Dynamics", "loud then fading")).toBe("Read as: Getting quieter (diminuendo).");
    expect(type("Dynamics", "loud and quiet")).toMatch(/Could mean Loud \(forte\) or Quiet \(piano\)/);
    expect(type("Dynamics", "purple")).toMatch(/Not a word this knows/);
    expect(type("Dynamics", "forte")).toBe("Read as: Loud (forte).");
    expect(main().textContent).toMatch(/1 described/);
    chip("Dynamics", "Quiet (piano)").click();
    expect(field("Dynamics").querySelector("input").value).toBe("");
    expect(chip("Dynamics", "Quiet (piano)").getAttribute("aria-pressed")).toBe("true");
    expect(main().textContent).toMatch(/1 described/);
  });

  it("asks for the required number of features before marking", () => {
    type("Dynamics", "loud");
    submit();
    expect(main().querySelector(".describe-short").textContent).toMatch(/at least 3/);
    expect(main().querySelector(".describe-mark")).toBeNull();
    expect(main().querySelector(".reveal")).toBeNull();
  });

  it("marks each category, gives partial credit and then shows the model description", () => {
    type("Dynamics", "strong and bold");
    chip("Tonality", "Minor").click();
    type("Texture", "two independent lines");
    submit();
    expect(field("Dynamics").classList.contains("ok")).toBe(true);
    expect(field("Tonality").classList.contains("ok")).toBe(true);
    expect(field("Texture").classList.contains("bad")).toBe(true);
    expect(field("Texture").textContent).toContain("The answer: A single melodic line");
    expect(field("Articulation").textContent).toContain("Not described.");
    expect(main().querySelector(".reveal").textContent).toMatch(/2 of 3 features right/);
    expect(main().querySelector(".describe-model")).not.toBeNull();
    expect(field("Dynamics").querySelector("input").disabled).toBe(true);
    expect(inst.ctx.store.cardFor(OBJECTIVE).earned).toBeCloseTo(2 / 3);
  });

  it("shows nothing as described after giving up, and the model description", () => {
    chip("Tonality", "Minor").click();
    buttonByText(/^I don't know - show me$/).click();
    expect(chip("Tonality", "Minor").getAttribute("aria-pressed")).toBe("false");
    expect(field("Tonality").textContent).toContain("Not described.");
    expect(main().querySelector(".describe-model")).not.toBeNull();
  });

  it("counts a fully right description as correct", () => {
    ["Dynamics", "Tonality", "Articulation"].forEach((label) => {
      const id = Object.keys(LABELS).find((k) => LABELS[k] === label);
      chip(label, ANSWERS[id]).click();
    });
    submit();
    expect(main().querySelector(".reveal").classList.contains("good")).toBe(true);
  });
});
