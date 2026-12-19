import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { plain, soundOf, SPELLING_IS_THE_SKILL } from "./choice-checks.js";

const { music: M, staffEditor, srs, rng, validate, content } = globalThis.MTT;

// A fixed seed keeps CI reproducible; set FC_SEED to explore other inputs.
// fast-check reports the seed, path and shrunk counterexample on failure.
const SEED = Number(process.env.FC_SEED) || 20261219;
const check = (prop, numRuns = 2000) => fc.assert(prop, { seed: SEED, numRuns });

const LETTERS = M.LETTERS;
const note = (minAcc = -1, maxAcc = 1) => fc.record({
  letter: fc.constantFrom(...LETTERS),
  accidental: fc.integer({ min: minAcc, max: maxAcc }),
  octave: fc.integer({ min: 2, max: 6 }),
});
const name = (n) => n.letter + n.accidental + "@" + n.octave;

// Two notes written upward. Intervals past doubly augmented or diminished
// (Fb up to B#) have no name, so they are left out.
const ascendingPair = fc.tuple(note(), note()).filter(([a, b]) => M.diatonic(b) > M.diatonic(a)
  && M.spelledToMidi(b) > M.spelledToMidi(a) && M.interval(a, b).quality !== null);

const QUALITIES = {
  perfect: ["diminished", "perfect", "augmented"],
  imperfect: ["diminished", "minor", "major", "augmented"],
};
const simpleInterval = fc.integer({ min: 2, max: 8 }).chain((number) => fc.record({
  number: fc.constant(number),
  quality: fc.constantFrom(...([1, 4, 5, 8].includes(number) ? QUALITIES.perfect : QUALITIES.imperfect)),
}));

describe("properties - intervals", () => {
  it("an interval's semitones are the MIDI distance between its notes", () => {
    check(fc.property(note(-2, 2), note(-2, 2), (a, b) => {
      expect(M.interval(a, b).semitones).toBe(M.spelledToMidi(b) - M.spelledToMidi(a));
    }));
  });

  it("transposing a note by the interval to another note reaches that note", () => {
    check(fc.property(ascendingPair, ([a, b]) => {
      const iv = M.interval(a, b);
      expect(name(M.transpose(a, iv.number, iv.quality))).toBe(name(b));
    }));
  });

  it("transposing up then down by the same interval is the identity, spelling included", () => {
    check(fc.property(note(), simpleInterval, (n, iv) => {
      const up = M.transpose(n, iv.number, iv.quality);
      expect(name(M.transpose(up, iv.number, iv.quality, -1))).toBe(name(n));
    }));
  });

  it("inverting an interval twice returns it", () => {
    check(fc.property(simpleInterval, (iv) => {
      const once = M.invertInterval(iv.number, iv.quality);
      const twice = M.invertInterval(once.number, once.quality);
      expect([twice.number, twice.quality]).toEqual([iv.number, iv.quality]);
    }));
  });

  it("a simple interval and its inversion add up to an octave", () => {
    check(fc.property(simpleInterval, (iv) => {
      const inv = M.invertInterval(iv.number, iv.quality);
      expect(iv.number + inv.number).toBe(9);
      expect(M.intervalSemitones(iv.number, iv.quality) + M.intervalSemitones(inv.number, inv.quality)).toBe(12);
    }));
  });
});

const MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES);
const MINOR_KEYS = ["A", "E", "B", "F#", "C#", "G#", "D#", "A#", "D", "G", "C", "F", "Bb", "Eb", "Ab"];
const key = fc.oneof(
  fc.record({ tonic: fc.constantFrom(...MAJOR_KEYS), mode: fc.constant("major") }),
  fc.record({ tonic: fc.constantFrom(...MINOR_KEYS), mode: fc.constant("minor") }),
);

describe("properties - scales and triads", () => {
  it("every major and natural minor scale has seven letters spelled by its key signature", () => {
    check(fc.property(key, ({ tonic, mode }) => {
      const sc = M.scale(tonic, mode === "minor" ? "naturalMinor" : "major").slice(0, 7);
      expect(new Set(sc.map((n) => n.letter)).size).toBe(7);
      const sig = M.keySignature(tonic, mode);
      sc.forEach((n) => expect(n.accidental).toBe(M.keyAccidental(sig, n.letter)));
    }), 200);
  });

  it("a triad on any degree of any key is stacked in thirds", () => {
    check(fc.property(key, fc.integer({ min: 1, max: 7 }), ({ tonic, mode }, degree) => {
      const [root, third, fifth] = M.triad(tonic, mode, degree);
      expect(M.interval(root, third).number).toBe(3);
      expect(M.interval(third, fifth).number).toBe(3);
    }), 500);
  });
});

describe("properties - staff editor grading", () => {
  const POLICIES = [
    {}, { ordered: true }, { spelling: "pitch" }, { ignoreOctave: true },
    { spelling: "pitch", ignoreOctave: true }, { spelling: "pitch", ordered: true },
  ];
  const target = fc.array(note(), { minLength: 1, maxLength: 5 });

  it("a target always matches itself", () => {
    check(fc.property(target, fc.constantFrom(...POLICIES), (notes, policy) => {
      expect(staffEditor.grade(notes, notes, policy)).toBe(true);
    }));
  });

  it("moving any one note to a pitch class the target lacks fails, under every policy", () => {
    const pc = (n) => ((M.spelledToMidi(n) % 12) + 12) % 12;
    check(fc.property(target, fc.nat(), fc.integer({ min: 1, max: 11 }), fc.constantFrom(...POLICIES),
      (notes, at, shift, policy) => {
        const i = at % notes.length;
        const moved = Object.assign({}, notes[i], { accidental: notes[i].accidental + shift });
        fc.pre(!notes.some((n) => pc(n) === pc(moved)));
        const changed = notes.map((n, j) => (j === i ? moved : n));
        expect(staffEditor.grade(changed, notes, policy)).toBe(false);
      }));
  });
});

describe("properties - spaced repetition", () => {
  const answer = fc.record({
    correct: fc.boolean(),
    quality: fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }),
    confidence: fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }),
    responseMs: fc.option(fc.integer({ min: 0, max: 120000 }), { nil: undefined }),
    gap: fc.integer({ min: 0, max: 40 * srs.DAY }),
  });

  it("an answer moves a card at most one box, and never schedules it in the past", () => {
    check(fc.property(fc.array(answer, { minLength: 1, maxLength: 25 }), (answers) => {
      let card = srs.defaultCard();
      let now = 1700000000000;
      for (const a of answers) {
        now += a.gap;
        const next = srs.update(card, Object.assign({}, a, { now }));
        expect(Math.abs(next.box - card.box)).toBeLessThanOrEqual(1);
        expect(next.dueAt).toBeGreaterThanOrEqual(now);
        card = next;
      }
    }), 500);
  });
});

function families(grades) {
  return (grades || []).flatMap((g) => g.topics
    .filter((t) => typeof t.questions === "function" && typeof t.questions.forObjective === "function")
    .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, topic: t }))));
}
const FAMILIES = families(content.grades).concat(families(content.auralGrades));

describe("properties - question generators", () => {
  it("every objective, from any seed, builds a valid question whose choices are all different", () => {
    expect(FAMILIES.length).toBeGreaterThan(100);
    check(fc.property(fc.constantFrom(...FAMILIES), fc.integer(), (family, seed) => {
      const q = family.topic.questions.forObjective(family.id, rng.create(seed));
      const result = validate.validateQuestion(q);
      expect(result.errors).toEqual([]);
      if (!Array.isArray(q.choices)) return;
      expect(q.choices).toContain(q.answer);
      const texts = q.choices.map(plain);
      expect(new Set(texts).size).toBe(texts.length);
      if (SPELLING_IS_THE_SKILL.has(family.id)) return;
      const sounds = q.choices.map(soundOf).filter((s) => s !== null);
      expect(new Set(sounds).size).toBe(sounds.length);
    }), 3000);
  });
});
