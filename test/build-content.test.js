import { describe, it, expect } from "vitest";

const { content, staffEditor: SE, music: M, validate, rng } = globalThis.MTT;
const H = content.helpers;
const TEST_META = { objectiveId: "test.build-helper", taskKind: "construct", strand: "notation", difficulty: 1 };

// Column-major flat notes with their originating column index, matching the
// order staffEditor uses for getNotes()/target.
function flatWithCols(columns) {
  const out = [];
  columns.forEach((col, ci) => col.forEach((n) => out.push({ n, col: ci })));
  return out;
}

// The last field says whether the task builds a chord, whose column takes
// extra notes from a click or a piano.
const GENERATORS = [
  ["buildNoteQuestion", (r) => H.buildNoteQuestion(r), false],
  ["buildTonicTriadQuestion", (r) => H.buildTonicTriadQuestion(r, 2), true],
  ["buildIntervalAboveQuestion", (r) => H.buildIntervalAboveQuestion(r, 3), false],
  ["buildHarmonicSeventhQuestion", (r) => H.buildHarmonicSeventhQuestion(r), false],
  ["buildDominantSeventhQuestion", (r) => H.buildDominantSeventhQuestion(r, ["C", "G", "F", "D"]), true],
];

describe("content - build-task generators", () => {
  for (const [name, gen, chord] of GENERATORS) {
    it(`${name} produces valid, solvable build tasks`, () => {
      const r = rng.create("build-" + name);
      for (let i = 0; i < 60; i++) {
        const q = gen(r);
        q.meta = Object.assign({}, q.meta, TEST_META);
        const v = validate.validateQuestion(q);
        expect(v.errors, name + " errors: " + v.errors.join("; ")).toEqual([]);

        const bt = q.buildTask;
        expect(Array.isArray(bt.target) && bt.target.length).toBeTruthy();
        const opts = { spelling: bt.spelling, ignoreOctave: bt.ignoreOctave, ordered: bt.ordered };

        // Every target note is inside the editor's compass and legally spelt,
        // so the learner can actually reach it with steps + accidentals.
        bt.target.forEach((n) => {
          const midi = M.spelledToMidi(n);
          expect(midi).toBeGreaterThanOrEqual(bt.range.minMidi);
          expect(midi).toBeLessThanOrEqual(bt.range.maxMidi);
          expect(Math.abs(n.accidental)).toBeLessThanOrEqual(2);
        });

        // Fixed (non-editable) notes must already equal the target at their
        // positions, so editing only the editable slots can complete the task.
        // A chord column may start with fewer notes and gain the rest.
        const editable = new Set(bt.editableCols);
        const start = flatWithCols(bt.columns);
        if (chord) expect(start.length).toBeLessThanOrEqual(bt.target.length);
        else expect(start.length).toBe(bt.target.length);
        start.forEach((slot, k) => {
          if (!editable.has(slot.col)) {
            expect(M.spelledName(slot.n) + slot.n.octave).toBe(M.spelledName(bt.target[k]) + bt.target[k].octave);
          }
        });

        expect(bt.resizable).toBe(chord);
        expect(SE.grade(start.map((slot) => slot.n), bt.target, opts), "starts solved").toBe(false);

        // The target grades itself as correct under its own policy.
        expect(SE.grade(bt.target, bt.target, opts)).toBe(true);
      }
    });
  }
});
