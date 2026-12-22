import { describe, it, expect } from "vitest";
import NG from "../src/content/generators/notation.js";
import { staffSpecsIn } from "./staff-specs.js";
import { families, ownForm } from "./choice-checks.js";

const { rng, validate, content, music: M, notation: N } = globalThis.MTT;
const ALL = families(content.grades);
const asker = (id, seed) => {
  const r = rng.create(seed);
  const topic = ALL.find((f) => f.id === id).topic;
  return () => ownForm(() => topic.questions.forObjective(id, r));
};

describe("ledger-line reading", () => {
  it.each([[2, [1, 2]], [3, [3, 4]]])("Grade %i asks notes %j ledger lines from the staff", (grade, counts) => {
    const next = asker("notation.ledger-lines.read.g" + grade, "ledger-read" + grade);
    for (let i = 0; i < 150; i++) {
      const q = next();
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const [spec] = staffSpecsIn(q.prompt);
      const n = spec.notes[0];
      expect(q.answer).toBe(n.letter);
      expect(counts).toContain(NG.ledgerPlace(n, spec.clef).count);
    }
  });

  it("counts out the ledger lines from the staff", () => {
    const place = NG.ledgerPlace(M.spelled("G", 0, 3), "treble");
    expect(place).toEqual({ side: "below", count: 2, lines: ["C", "A"], edgeLetter: "E", onLine: false });
    expect(NG.ledgerPlace(M.spelled("E", 0, 4), "bass")).toMatchObject({ side: "above", count: 2, lines: ["C", "E"], onLine: true });
    expect(N.topLine("treble") - 8).toBe(M.diatonic(M.spelled("E", 0, 4)));
  });
});

describe("accidental reading", () => {
  // An independent reading of a bar: an accidental holds on its line or space
  // until the bar line.
  function soundingName(spec, index) {
    const target = spec.notes[index];
    const bar = (i) => spec.barlines.filter((b) => b < i).length;
    const earlier = spec.notes.slice(0, index).filter((n, i) => bar(i) === bar(index) && n.letter === target.letter && n.octave === target.octave);
    return { target, carried: earlier.length > 0 ? earlier[earlier.length - 1].accidental : 0 };
  }

  it("names the note as it sounds after the accidentals before it", () => {
    const next = asker("notation.accidentals.read", "acc-read");
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      const q = next();
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const [spec] = staffSpecsIn(q.prompt);
      const index = ["first", "second", "third", "fourth"].indexOf(/the <b>(\w+) note/.exec(q.prompt)[1]);
      const { target, carried } = soundingName(spec, index);
      expect(q.answer).toBe(M.spelledName(target));
      seen.add(target.accidental === 0 ? (carried ? "cancel" : "next-bar") : "carry");
      expect(q.choices).toHaveLength(3);
    }
    expect(seen).toEqual(new Set(["carry", "cancel", "next-bar"]));
  });

  it("keeps Grade 1 sharps and flats on black keys", () => {
    const r = rng.create("acc-black");
    for (let i = 0; i < 200; i++) {
      const [spec] = staffSpecsIn(NG.accidentalReadQuestion(r).prompt);
      spec.notes.filter((n) => n.accidental).forEach((n) => expect([1, 3, 6, 8, 10]).toContain(M.spelledToMidi(n) % 12));
    }
  });
});
