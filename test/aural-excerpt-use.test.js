import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import stimulus from "../src/content/aural/stimulus.js";
import harmony from "../src/content/aural/generators/harmony.js";
import rhythm from "../src/content/aural/generators/rhythm.js";
import features from "../src/content/aural/generators/features.js";

const { rng } = globalThis.MTT;

const excerptOf = (q) => ["cadence", "metre", "dynamics"].flatMap((use) => excerpts.matching(use))
  .find((e) => e.id === q.meta.stimulus.excerptId);

function realDraws(gen, seed, n) {
  const r = rng.create(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const q = gen(r);
    if (q.meta.stimulus.source === "excerpt") out.push(q);
  }
  return out;
}

describe("real cadences keep to the exam's chords", () => {
  it("plays only root-position cadences at Grades 6 and 7", () => {
    for (const [gen, seed] of [[harmony.g6CadenceQuestion, "g6"], [harmony.g7CadenceQuestion, "g7"]]) {
      const real = realDraws(gen, `cadence-${seed}`, 300);
      expect(real.length).toBeGreaterThan(30);
      for (const q of real) for (const c of excerptOf(q).facts.cadence.chords) expect(c.inversion, q.meta.stimulus.excerptId).toBe(0);
    }
  });

  it("can play a real cadence in the Grade 7 mock, naming the chords that closed it", () => {
    const r = rng.create("g7-mock-cadence");
    let real = 0;
    for (let i = 0; i < 300; i++) {
      const { cadence, chords } = harmony.g7CadenceAndChords(r);
      if (cadence.meta.stimulus.source !== "excerpt") continue;
      real += 1;
      const ex = excerptOf(cadence);
      expect(chords.meta.stimulus.excerptId).toBe(ex.id);
      expect(ex.facts.cadence.chords.every((c) => c.inversion === 0)).toBe(true);
      expect(chords.choices).toContain(chords.answer);
    }
    expect(real).toBeGreaterThan(20);
  });
});

describe("the pulse test", () => {
  it("is sometimes tapped to real music, at a tappable steady beat covering the whole excerpt", () => {
    const r = rng.create("pulse-real");
    let real = 0;
    for (let i = 0; i < 300; i++) {
      const q = rhythm.g3PulseTapQuestion(r);
      expect(q.micTask.beatMs).toBeGreaterThanOrEqual(500);
      expect(q.micTask.beatMs).toBeLessThanOrEqual(1000);
      if (q.meta.stimulus.source !== "excerpt") continue;
      real += 1;
      const ex = excerptOf(q);
      expect(q.micTask.beatsPerBar).toBe(ex.beatsPerBar);
      expect(q.micTask.totalBeats).toBe(ex.beatsPerBar * excerpts.bars(ex));
    }
    expect(real).toBeGreaterThan(30);
  });
});

describe("choosing an excerpt by its answer", () => {
  it("leaves out an answer heard in fewer than three pieces, however many excerpts it has", () => {
    const ex = (answer, file) => ({ answer, provenance: { file } });
    const pool = [
      ...Array.from({ length: 6 }, () => ex("one piece", "a")),
      ex("three pieces", "b"), ex("three pieces", "c"), ex("three pieces", "d"),
      ex("also three", "e"), ex("also three", "f"), ex("also three", "g"),
    ];
    const r = rng.create("by-piece");
    for (let i = 0; i < 200; i++) expect(stimulus.pickByAnswer(r, pool, (e) => e.answer).answer).not.toBe("one piece");
  });
});

describe("sudden and gradual changes of loudness", () => {
  it("are asked of real music, answered by the excerpt's marks", () => {
    const answers = { Sudden: 0, Gradual: 0 };
    for (const q of realDraws(features.dynamicsQuestion(2), "manner-real", 400)) {
      if (!/sudden/.test(q.prompt)) continue;
      expect(q.answer).toBe(excerptOf(q).facts.dynamics.change === "sudden" ? "Sudden" : "Gradual");
      answers[q.answer] += 1;
    }
    expect(answers.Sudden).toBeGreaterThan(5);
    expect(answers.Gradual).toBeGreaterThan(5);
  });
});

describe("structure from real music", () => {
  it("names the form a real passage has, at Grades 6 and 7", () => {
    for (const grade of [6, 7]) {
      const answers = new Set();
      for (const q of realDraws(features.structureQuestion(grade), `structure-${grade}`, 300)) {
        const ex = excerpts.matching("structure").find((e) => e.id === q.meta.stimulus.excerptId);
        expect(q.answer.startsWith(ex.facts.structure.form + " "), ex.id).toBe(true);
        answers.add(q.answer);
      }
      expect(answers.size, `Grade ${grade}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("pairs of features from one real piece", () => {
  // Each pair a grade's features test asks, which real music should be able to carry.
  const PAIRS = [
    [3, ["tempo", "tonality"]], [3, ["articulation", "tonality"]], [3, ["dynamics", "tonality"]],
    [4, ["tonality", "character"]], [6, ["structure", "dynamics"]], [6, ["structure", "texture"]],
    [6, ["structure", "tonality"]], [7, ["character", "structure"]], [7, ["style", "structure"]],
  ];
  it.each(PAIRS)("Grade %i: %j", (grade, pair) => {
    const r = rng.create(`pair-${grade}-${pair.join("-")}`);
    let real = 0;
    for (let i = 0; i < 200; i++) {
      const p = features.piece(r, grade, pair, ["2/4", "3/4", "4/4"]);
      if (!p || p.stim.source.kind !== "excerpt") continue;
      real += 1;
      for (const f of pair) {
        const q = features.ask(r, p, f);
        expect(q.choices).toContain(q.answer);
      }
    }
    expect(real).toBeGreaterThan(30);
  });

  it("asks about structure with character or period only of real music", () => {
    expect(features.clash("character", "structure")).toBe(false);
    expect(features.clash("style", "structure")).toBe(false);
  });
});
