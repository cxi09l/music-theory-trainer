import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import SC from "../src/staff-check.js";
import RB from "../src/content/generators/rhythm-build.js";

import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, curriculum } = globalThis.MTT;
const SAMPLES = 80;

const RHYTHM_BUILD = families(content.grades).filter((f) => /^rhythm\.(barlines|beaming|bar-completion\.construct|tuplet\.construct|note-values\.construct)\./.test(f.id));

function startModel(bt) {
  return {
    timeSignature: bt.timeSignature,
    events: bt.columns.map((col, i) => Object.assign({ notes: col }, bt.rhythm[i], { tie: false })),
    barlines: bt.barlines, beams: bt.beams, tuplets: bt.tuplets,
  };
}

// The worked answer each explanation draws, as a model.
function answerModel(q) {
  const spec = staffSpecsIn(q.explanation)[0];
  return {
    timeSignature: spec.timeSignature,
    events: spec.notes.map((n) => ({ notes: [n], duration: n.duration, dots: n.dots || 0, rest: !!n.rest, tie: false })),
    barlines: spec.barlines || [], beams: spec.beams || [], tuplets: spec.tuplets || [],
  };
}

describe("rhythm build drills", () => {
  it("covers bar lines, beaming, bar completion, note values and tuplets at every grade they belong to", () => {
    expect(RHYTHM_BUILD.map((f) => f.id).sort()).toEqual([
      "rhythm.bar-completion.construct.g1",
      "rhythm.barlines.g1", "rhythm.barlines.g2", "rhythm.barlines.g3", "rhythm.barlines.g4", "rhythm.barlines.g5",
      "rhythm.beaming.g1", "rhythm.beaming.g3", "rhythm.beaming.g4", "rhythm.beaming.g5",
      "rhythm.note-values.construct.g3", "rhythm.note-values.construct.g4",
      "rhythm.tuplet.construct.duplet", "rhythm.tuplet.construct.irregular", "rhythm.tuplet.construct.triplet",
    ]);
  });

  it.each(RHYTHM_BUILD.map((f) => [f.id, f]))("%s: valid, unsolved at the start, solved by its worked answer", (id, f) => {
    const r = rng.create("rhythm-build-" + id);
    for (let i = 0; i < SAMPLES; i++) {
      const q = f.topic.questions.forObjective(id, r);
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const bt = q.buildTask;
      expect(bt.liveValidate).toBe(false);
      expect(bt.columns.length).toBe(bt.rhythm.length);
      expect(SC.check(bt.check, startModel(bt)).correct, "starts solved").toBe(false);

      const answer = answerModel(q);
      expect(RM.checkBarTotals(Object.assign({}, answer, { barlines: RM.expectedBarlines(answer) })).correct, "bars add up").toBe(true);
      if (["bar-total", "gap"].includes(bt.check.check)) {
        expect(SC.check(bt.check, answer).correct).toBe(true);
        const value = (e) => [e.duration, e.dots, e.rest];
        const fixed = (events) => events.filter((_, i) => i < bt.columns.length && !bt.editableCols.includes(i)).map(value);
        expect(fixed(answer.events)).toEqual(fixed(startModel(bt).events));
      } else {
        const solved = Object.assign(startModel(bt), { barlines: answer.barlines, beams: answer.beams, tuplets: answer.tuplets });
        expect(SC.check(bt.check, solved).correct, JSON.stringify(solved)).toBe(true);
      }
    }
  });

  it("asks for bar lines only in the time signatures each grade adds", () => {
    const scope = curriculum.WRITTEN_SCOPE;
    [1, 2, 3, 4, 5].forEach((grade) => {
      const f = RHYTHM_BUILD.find((x) => x.id === "rhythm.barlines.g" + grade);
      const r = rng.create("bar-sigs-" + grade);
      const seen = new Set(Array.from({ length: 120 }, () => f.topic.questions.forObjective(f.id, r).buildTask.timeSignature));
      const want = grade === 1 ? scope[1].timeSignatures : scope[grade].added.timeSignatures;
      expect([...seen].sort()).toEqual([...want].sort());
    });
  });

  it("beams only in metres whose grouping rules are settled", () => {
    const allowed = { 1: ["2/4", "3/4", "4/4"], 3: ["6/8", "9/8", "12/8"], 4: ["6/16", "9/16", "12/16"], 5: ["5/8", "7/8"] };
    Object.entries(allowed).forEach(([grade, sigs]) => {
      const f = RHYTHM_BUILD.find((x) => x.id === "rhythm.beaming.g" + grade);
      const r = rng.create("beam-sigs-" + grade);
      Array.from({ length: 60 }, () => f.topic.questions.forObjective(f.id, r))
        .forEach((q) => expect(sigs).toContain(q.buildTask.timeSignature));
    });
  });

  it("composes every bar to exactly the bar's length", () => {
    const r = rng.create("compose");
    const sigs = curriculum.WRITTEN_SCOPE[5].timeSignatures;
    sigs.forEach((sig) => {
      for (let i = 0; i < 40; i++) {
        const pitch = () => ({ letter: "C", accidental: 0, octave: 4 });
        const flat = RB.flatten([RB.composeBar(r, sig, pitch)]);
        const total = flat.events.reduce((t, e) => t + RM.valueTicks(e.duration, e.dots), 0);
        expect(total, sig).toBe(RM.metre(sig).bar);
      }
    });
  });
});

describe("fill the gap with one note", () => {
  const ask = (grade, n = 200) => {
    const id = "rhythm.note-values.construct.g" + grade;
    const fam = RHYTHM_BUILD.find((f) => f.id === id);
    const r = rng.create("gap" + grade);
    return Array.from({ length: n }, () => fam.topic.questions.forObjective(id, r));
  };
  const VALUES = { 3: ["w", "h", "q", "8", "16", "32"], 4: ["breve", "w", "h", "q", "8", "16", "32"] };

  it.each([3, 4])("Grade %i: one value, and only one, fills the bar", (grade) => {
    const seen = new Set();
    ask(grade).forEach((q) => {
      const bt = q.buildTask;
      expect(bt.editableCols).toHaveLength(1);
      expect(bt.tools).toEqual(["duration", "dot"]);
      const answer = answerModel(q).events[bt.editableCols[0]];
      const start = bt.rhythm[bt.editableCols[0]];
      expect([start.duration, start.dots]).not.toEqual([answer.duration, answer.dots]);
      const ticks = RM.valueTicks(answer.duration, answer.dots);
      const fits = VALUES[grade].flatMap((d) => Array.from({ length: bt.maxDots + 1 }, (_, dots) => [d, dots]))
        .filter(([d, dots]) => RM.valueTicks(d, dots) === ticks);
      expect(fits).toEqual([[answer.duration, answer.dots]]);
      seen.add(RM.valueName(answer));
      const marked = SC.check(bt.check, startModel(bt)).marks.columns;
      expect(Object.keys(marked)).toEqual([String(bt.editableCols[0])]);
    });
    const expected = grade === 3
      ? ["demisemiquaver", "dotted semiquaver"]
      : ["double-dotted quaver", "double-dotted crotchet", "double-dotted minim", "double-dotted semibreve", "breve"];
    expect([...seen].sort()).toEqual(expected.sort());
  });
});


describe("gap features", () => {
  const UNIT = { crotchet: 1, minim: 2 };
  it.each(Object.entries(RB.GAP_FEATURES).flatMap(([grade, list]) => list.map((f) => [grade, f])))("Grade %s %j fills the beats it spans", (_, f) => {
    const ticks = f.notes.reduce((t, [d, dots]) => t + RM.valueTicks(d, dots || 0), 0);
    expect(ticks).toBe(f.beats * UNIT[f.unit] * RM.TICKS_PER_CROTCHET);
  });
});
