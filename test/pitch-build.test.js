import { describe, it, expect } from "vitest";
import SC from "../src/staff-check.js";
import PB from "../src/content/generators/pitch-build.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, music: M, curriculum } = globalThis.MTT;
const SAMPLES = 80;
const IDS = [
  "keys.scale.construct.major.g1", "keys.scale.construct.harmonic-minor.g2",
  "keys.signature.construct.g3", "keys.signature.construct.g4", "keys.signature.construct.g5",
  "notation.rewrite.octave.g3", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5",
  "notation.transpose.melody", "notation.enharmonic.construct",
  "harmony.primary-triads.construct", "harmony.chord.construct-inversion",
];
const ALL = families(content.grades);
const family = (id) => ALL.find((f) => f.id === id);
const ask = (id, seed, count = SAMPLES) => {
  const r = rng.create(seed || "pitch-" + id);
  return Array.from({ length: count }, () => family(id).topic.questions.forObjective(id, r));
};

function startModel(bt) {
  return {
    timeSignature: bt.timeSignature || null,
    events: bt.columns.map((notes, i) => Object.assign({ notes, duration: "q", dots: 0, rest: false, tie: false }, (bt.rhythm || [])[i])),
    barlines: bt.barlines || [], beams: bt.beams || [], tuplets: [], signature: [],
  };
}

function solved(bt) {
  const m = startModel(bt);
  const c = bt.check;
  if (c.check === "signature") m.signature = c.target;
  else if (c.check === "chord") m.events[0].notes = c.target;
  else if (c.check === "enharmonic") m.events[0].notes = bt.target;
  else m.events.forEach((e, i) => { e.notes = [c.target[i]]; });
  return m;
}

describe("pitch build drills", () => {
  it("are all registered", () => IDS.forEach((id) => expect(family(id), id).toBeTruthy()));

  it.each(IDS)("%s: valid, unsolved at the start, solved by its answer, inside the editor's range", (id) => {
    ask(id).forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const bt = q.buildTask;
      expect(bt.liveValidate).toBe(false);
      expect(SC.check(bt.check, startModel(bt)).correct, "starts solved").toBe(false);
      expect(SC.check(bt.check, solved(bt)).correct, q.prompt).toBe(true);
      const notes = bt.check.check === "signature" ? bt.check.target : solved(bt).events.flatMap((e) => e.notes);
      if (bt.check.check !== "signature") {
        notes.forEach((n) => {
          expect(M.spelledToMidi(n)).toBeGreaterThanOrEqual(bt.range.minMidi);
          expect(M.spelledToMidi(n)).toBeLessThanOrEqual(bt.range.maxMidi);
        });
      }
    });
  });

  it("asks each grade for the key signatures and clefs it adds", () => {
    const scope = curriculum.WRITTEN_SCOPE;
    const g3 = ask("keys.signature.construct.g3", "sig3", 200);
    g3.forEach((q) => expect(["treble", "bass"]).toContain(q.buildTask.clef));
    [4, 5].forEach((grade) => {
      const newClef = scope[grade].added.clefs[0];
      const qs = ask("keys.signature.construct.g" + grade, "sig" + grade, 200);
      expect(qs.some((q) => q.buildTask.clef === newClef)).toBe(true);
      qs.filter((q) => q.buildTask.clef !== newClef).forEach((q) => {
        const added = scope[grade].added.majorKeys.concat(scope[grade].added.minorKeys);
        expect(added.some((k) => q.buildTask.check.label.startsWith(k.replace("b", "♭").replace("#", "♯") + " "))).toBe(true);
      });
    });
  });

  it("asks every rewrite a grade lists, each involving the clef the grade adds", () => {
    expect(PB.rewritePairs(3)).toEqual([["treble", "bass", -7], ["bass", "treble", 7]]);
    [4, 5].forEach((grade) => {
      const pairs = PB.rewritePairs(grade);
      const newClef = curriculum.WRITTEN_SCOPE[grade].added.clefs[0];
      pairs.forEach((p) => expect(p.slice(0, 2)).toContain(newClef));
      const asked = new Set(ask("notation.rewrite.clef.g" + grade, "pairs" + grade, 400).map((q) => {
        const source = staffSpecsIn(q.prompt)[0];
        const shift = M.diatonic(q.buildTask.check.target[0]) - M.diatonic(source.notes[0]);
        return [source.clef, q.buildTask.clef, shift].join();
      }));
      expect(asked).toEqual(new Set(pairs.map((p) => p.join())));
    });
  });

  it("rewrites a melody keeping each letter and accidental, moved only by octaves", () => {
    ["notation.rewrite.octave.g3", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5"].forEach((id) => {
      ask(id).forEach((q) => {
        const source = staffSpecsIn(q.prompt)[0];
        const target = q.buildTask.check.target;
        const shifts = new Set(source.notes.map((n, i) => M.diatonic(target[i]) - M.diatonic(n)));
        expect(shifts.size).toBe(1);
        expect([-7, 0, 7]).toContain([...shifts][0]);
        source.notes.forEach((n, i) => expect(target[i].accidental).toBe(n.accidental));
        expect(q.buildTask.clef).not.toBe(source.clef);
      });
    });
  });

  it("transposes a melody by the instrument's interval, into the matching key", () => {
    ask("notation.transpose.melody").forEach((q) => {
      const source = staffSpecsIn(q.prompt)[0];
      const target = q.buildTask.check.target;
      const iv = M.interval(source.notes[0], target[0]);
      const ivDown = M.interval(target[0], source.notes[0]);
      const sizes = new Set(source.notes.map((n, i) => M.spelledToMidi(target[i]) - M.spelledToMidi(n)));
      expect(sizes.size).toBe(1);
      expect(["major 2nd", "minor 3rd", "perfect 5th"]).toContain((M.spelledToMidi(target[0]) > M.spelledToMidi(source.notes[0]) ? iv : ivDown).name);
      target.forEach((n) => expect(n.accidental).toBe(M.keyAccidental(q.buildTask.keySignature, n.letter)));
    });
  });

  it("writes Grade 5 chords in every position and Grade 4 triads in root position", () => {
    const g4 = ask("harmony.primary-triads.construct");
    g4.forEach((q) => expect(M.triadQuality(q.buildTask.check.target)).toBeTruthy());
    const g5 = ask("harmony.chord.construct-inversion", "inv", 200);
    expect(new Set(g5.map((q) => /root position|first inversion|second inversion/.exec(q.prompt)[0])).size).toBe(3);
  });

  it("offers every enharmonic spelling as an answer", () => {
    ask("notation.enharmonic.construct").forEach((q) => {
      const given = q.buildTask.check.given;
      q.buildTask.answerText.split(" or ").forEach((text) => {
        const n = M.parseSpelled(text.slice(0, -1), Number(text.slice(-1)));
        expect(M.spelledToMidi(n)).toBe(M.spelledToMidi(given));
        expect(n.letter).not.toBe(given.letter);
      });
    });
  });
});
