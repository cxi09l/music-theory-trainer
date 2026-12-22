// @vitest-environment jsdom
import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
import { bootApp, buttonByText, finishSession } from "./app-harness.js";

const OBJECTIVE = "analysis.extract.g1";
const { music: M, notation: N } = globalThis.MTT;

const PARTS = [
  { prompt: "Which key is this melody in?", choices: ["C major", "G major", "F major"], answer: "G major", explanation: "One sharp." },
  { prompt: "Name the first note of bar 2.", choices: ["E", "F♯", "D"], answer: "F♯", explanation: "From the key signature." },
  { prompt: "Is the curved line a tie or a slur?", choices: ["a tie", "a slur"], answer: "a tie", explanation: "Same pitch." },
];

let asked = PARTS;
let credit;

function extractTopic() {
  return {
    id: "extract-test",
    grade: 1,
    title: "Extract test",
    questions: () => ({
      prompt: "Read this melody, then answer the questions about it.",
      extract: { parts: asked.map((p) => Object.assign({}, p)) },
      explanation: credit,
      meta: { objectiveId: OBJECTIVE, taskKind: "analyse", strand: "notation", difficulty: 1 },
    }),
  };
}

const main = () => document.getElementById("main");
const enabledChoices = () => [...main().querySelectorAll(".extract-part .choice:not(:disabled)")];
const pick = (text) => enabledChoices().find((b) => b._choice === text).click();
const nextPart = () => main().querySelector(".extract-next:not(:disabled)").click();

let instance;
beforeEach(() => {
  instance = bootApp({ seed: "extract-dom", state: { stateVersion: 2, srs: {}, settings: { grade: 1, gradeChosen: true, sound: false } } });
  instance.router.navigate("quiz", { single: extractTopic() });
});

describe("DOM - extract sets", () => {
  it("asks one part at a time under the extract", () => {
    expect(main().querySelector(".quiz-prompt").textContent).toContain("Read this melody");
    expect(main().querySelectorAll(".extract-part")).toHaveLength(1);
    expect(main().textContent).toContain("Question 1 of 3");
    expect(enabledChoices().map((b) => b._choice)).toEqual(["C major", "G major", "F major"]);
  });

  it("marks each part as it is answered, before the set is scored", () => {
    pick("C major");
    const feedback = main().querySelector(".extract-feedback");
    expect(feedback.classList.contains("bad")).toBe(true);
    expect(feedback.textContent).toContain("G major");
    expect(feedback.textContent).toContain("One sharp.");
    expect(main().querySelector(".reveal")).toBeNull();
    nextPart();
    expect(main().querySelectorAll(".extract-part")).toHaveLength(2);
    expect(main().textContent).toContain("Question 2 of 3");
  });

  it("answers the current part from the number keys", () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
    expect(main().querySelector(".extract-feedback").classList.contains("good")).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    expect(main().querySelectorAll(".extract-feedback")).toHaveLength(1);
  });

  it("scores a set with every part right as correct", () => {
    pick("G major"); nextPart();
    pick("F♯"); nextPart();
    pick("a tie");
    const reveal = main().querySelector(".reveal");
    expect(reveal.classList.contains("good")).toBe(true);
    const card = instance.ctx.store.cardFor(OBJECTIVE);
    expect(card.earned).toBeCloseTo(1);
  });

  it("scores a part-right set as a miss with partial credit and logs every part", () => {
    pick("G major"); nextPart();
    pick("E"); nextPart();
    main().querySelector(".extract-part:last-child .idk-btn").click();
    const reveal = main().querySelector(".reveal");
    expect(reveal.classList.contains("bad")).toBe(true);
    expect(reveal.textContent).toContain("1 of 3 right");
    expect(instance.ctx.store.cardFor(OBJECTIVE).earned).toBeCloseTo(1 / 3);
    const miss = instance.ctx.store.get().misses[0];
    expect(miss.yourAnswer).toBe("1. G major · 2. E · 3. (said I don't know)");
    expect(miss.correctAnswer).toBe("1. G major · 2. F♯ · 3. a tie");
  });

  it("lets the session helpers run a whole session of sets", () => {
    finishSession();
    expect(main().querySelector(".finish-card")).toBeTruthy();
    expect(buttonByText(/Practise again/)).toBeTruthy();
  });
});

describe("DOM - real music in an extract set", () => {
  beforeAll(() => { credit = `<p class="excerpt-credit">A. Composer: A Song.</p>`; });
  afterAll(() => { credit = undefined; });

  it("is credited once, when the last part is answered", () => {
    const credits = () => main().querySelectorAll(".excerpt-credit");
    pick("G major"); nextPart();
    pick("F♯"); nextPart();
    expect(credits()).toHaveLength(0);
    pick("a tie");
    expect(credits()).toHaveLength(1);
    expect(main().querySelector(".reveal").contains(credits()[0])).toBe(true);
  });
});

describe("DOM - notated choices", () => {
  const bar = (letter) => N.staffHTML({ clef: "treble", notes: [M.spelled(letter, 0, 4), M.spelled(letter, 0, 5)] });
  const STAFF_PART = { prompt: "Which of these sounds the same as bar 1?", choices: [bar("C"), bar("D"), bar("E")], answer: bar("D"), explanation: "Same pitches." };
  beforeAll(() => { asked = [STAFF_PART, PARTS[0]]; });
  afterAll(() => { asked = PARTS; });

  it("draws each choice as a labelled stave, picked by number key", () => {
    const labels = enabledChoices().map((b) => b.querySelector('.staff[role="img"]').getAttribute("aria-label"));
    expect(labels).toEqual(["Treble clef. Notes: C4, C5.", "Treble clef. Notes: D4, D5.", "Treble clef. Notes: E4, E5."]);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    const feedback = main().querySelector(".extract-feedback");
    expect(feedback.classList.contains("bad")).toBe(true);
    expect(feedback.textContent).toContain("the answer is choice 2");
  });

  it("logs a notated answer as its stave's text", () => {
    pick(bar("C")); nextPart();
    pick("G major");
    const miss = instance.ctx.store.get().misses[0];
    expect(miss.yourAnswer).toBe("1. Treble clef. Notes: C4, C5. · 2. G major");
    expect(miss.correctAnswer).toBe("1. Treble clef. Notes: D4, D5. · 2. G major");
  });
});
