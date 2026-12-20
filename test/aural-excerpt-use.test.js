import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import stimulus from "../src/content/aural/stimulus.js";
import harmony from "../src/content/aural/generators/harmony.js";
import rhythm from "../src/content/aural/generators/rhythm.js";

const { rng } = globalThis.MTT;

const excerptOf = (q) => excerpts.matching("cadence").concat(excerpts.matching("metre"))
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
      expect(q.micTask.totalBeats).toBe(ex.beatsPerBar * (ex.last - ex.first + 1));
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
