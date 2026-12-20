import { describe, it, expect } from "vitest";
import SC from "../src/staff-check.js";
import PB from "../src/content/generators/pitch-build.js";
import NG from "../src/content/generators/notation.js";
import N from "../src/notation.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, music: M, curriculum } = globalThis.MTT;
const SAMPLES = 80;
const IDS = [
  "keys.scale.construct.major.g1", "keys.scale.construct.harmonic-minor.g2", "keys.scale.construct.minor.g3",
  "keys.signature.construct.g3", "keys.signature.construct.g4", "keys.signature.construct.g5",
  "notation.rewrite.same-pitch.g2", "notation.rewrite.octave.g3", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5",
  "notation.transpose.melody", "notation.enharmonic.construct",
  "harmony.primary-triads.construct", "harmony.chord.construct-inversion",
  "notation.ledger-lines.construct.g2", "notation.ledger-lines.construct.g3", "keys.scale.chromatic.construct",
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
  else if (c.check === "chromatic") m.events.forEach((e, i) => { e.notes = [bt.target[i]]; });
  else m.events.forEach((e, i) => { e.notes = [c.target[i]]; });
  return m;
}

describe("pitch build drills", () => {
  it("are all registered", () => IDS.forEach((id) => expect(family(id), id).toBeTruthy()));

  it.each(IDS)("%s: valid, unsolved at the start, solved by its answer, inside the editor's range", (id) => {
    ask(id).forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const bt = q.buildTask;
      expect(bt.resizable, "takes a chord").toBe(bt.check.check === "chord");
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
    expect(PB.rewritePairs(2)).toEqual([["treble", "bass", 0], ["bass", "treble", 0]]);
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
    ["notation.rewrite.same-pitch.g2", "notation.rewrite.octave.g3", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5"].forEach((id) => {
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

  it("rewrites at Grade 2 at the same pitch, within two ledger lines in both clefs", () => {
    const asked = new Set();
    ask("notation.rewrite.same-pitch.g2", "same-pitch", 200).forEach((q) => {
      const source = staffSpecsIn(q.prompt)[0];
      const target = q.buildTask.check.target;
      asked.add(source.clef + ">" + q.buildTask.clef);
      source.notes.forEach((n, i) => {
        expect(M.sameSpelling(target[i], n)).toBe(true);
        ["treble", "bass"].forEach((clef) => {
          const d = M.diatonic(n), top = N.topLine(clef);
          const ledgers = d > top || d < top - 8 ? NG.ledgerPlace(n, clef).count : 0;
          expect(ledgers, `${M.spelledName(n)}${n.octave} in ${clef}`).toBeLessThanOrEqual(2);
        });
      });
    });
    expect(asked).toEqual(new Set(["treble>bass", "bass>treble"]));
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

  it("writes ledger-line notes at the reach each grade adds, on the side it names", () => {
    const N = globalThis.MTT.notation;
    [[2, [1, 2]], [3, [3, 4]]].forEach(([grade, counts]) => {
      ask("notation.ledger-lines.construct.g" + grade, "ledger" + grade, 200).forEach((q) => {
        const bt = q.buildTask;
        const n = bt.check.target[0];
        const top = N.topLine(bt.clef), bottom = top - 8, d = M.diatonic(n);
        const side = d < bottom ? "below" : "above";
        const lines = Math.floor((side === "below" ? bottom - d : d - top) / 2);
        expect(counts).toContain(lines);
        expect(q.prompt).toContain(`<b>${n.letter}</b> ${side} the <b>${bt.clef} staff</b>`);
        // Naming the side must pick out one note: any other note of that
        // letter on that side needs no ledger lines or more than four.
        [-7, 7].forEach((shift) => {
          const other = M.diatonic(n) + shift;
          const otherLines = side === "below" ? (other < bottom ? Math.floor((bottom - other) / 2) : 0) : (other > top ? Math.floor((other - top) / 2) : 0);
          expect(otherLines === 0 || otherLines > 4).toBe(true);
        });
      });
    });
  });

  it("asks to write an accidental, or to cancel one that is still in force", () => {
    const qs = ask("notation.accidentals.construct", "acc", 200);
    const cancel = qs.filter((q) => q.buildTask.check);
    const apply = qs.filter((q) => !q.buildTask.check);
    expect(cancel.length).toBeGreaterThan(40);
    expect(apply.length).toBeGreaterThan(40);
    cancel.forEach((q) => {
      const bt = q.buildTask;
      const [first, , , last] = bt.columns.map((c) => c[0]);
      expect(first.accidental).not.toBe(0);
      expect(M.sameSpelling(last, first)).toBe(true);
      expect(bt.check.target[3]).toEqual(Object.assign({}, first, { accidental: 0 }));
      expect(bt.editableCols).toEqual([3]);
      expect(SC.check(bt.check, startModel(bt)).correct).toBe(false);
      expect(SC.check(bt.check, solved(bt)).correct).toBe(true);
    });
    apply.forEach((q) => {
      const n = q.buildTask.target[0];
      expect(Math.abs(n.accidental)).toBe(1);
      expect(M.spelledToMidi(n) % 12).toSatisfy((pc) => [1, 3, 6, 8, 10].includes(pc));
    });
  });
});
