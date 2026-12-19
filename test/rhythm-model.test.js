import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";

const C4 = { letter: "C", accidental: 0, octave: 4 };

// "q 8 8 h." -> events; a trailing "r" makes a rest, each "." a dot.
function events(text) {
  return text.trim().split(/\s+/).map((tok) => {
    const rest = tok.endsWith("r");
    const body = rest ? tok.slice(0, -1) : tok;
    const dots = (body.match(/\./g) || []).length;
    return { notes: [C4], duration: body.replace(/\./g, ""), dots, rest, tie: false };
  });
}

function model(sig, text, extra) {
  return Object.assign({ timeSignature: sig, events: events(text), barlines: [], beams: [], tuplets: [] }, extra || {});
}

describe("rhythm-model - values", () => {
  it("counts dots and tuplets in whole ticks", () => {
    const q = RM.TICKS_PER_CROTCHET;
    expect(RM.valueTicks("q", 1)).toBe(1.5 * q);
    expect(RM.valueTicks("h", 2)).toBe(3.5 * q);
    expect(RM.valueTicks("32", 2)).toBe((7 / 32) * q);
    const spans = RM.spans(model("2/4", "8 8 8 q", { tuplets: [[0, 2, 2]] }));
    expect(spans.map(([a, b]) => b - a)).toEqual([q / 3, q / 3, q / 3, q]);
    const quintuplet = RM.spans(model("2/4", "16 16 16 16 16", { tuplets: [[0, 4, 4]] }));
    expect(quintuplet[4][1]).toBe(q);
  });

  it("names a beat by the time signature", () => {
    const q = RM.TICKS_PER_CROTCHET;
    expect(RM.metre("6/8")).toMatchObject({ compound: true, beat: 1.5 * q, bar: 3 * q });
    expect(RM.metre("3/8")).toMatchObject({ compound: false, beat: q / 2 });
    expect(RM.metre("12/16")).toMatchObject({ compound: true, beat: 0.75 * q });
  });
});

describe("rhythm-model - bar lines", () => {
  it("places a bar line after each full bar, not after the last note", () => {
    expect(RM.expectedBarlines(model("3/4", "q q q h q q 8 8 q"))).toEqual([2, 4]);
    expect(RM.expectedBarlines(model("6/8", "q. 8 8 8 h."))).toEqual([3]);
  });

  it("marks a missing bar line and one in the wrong place", () => {
    const m = model("2/4", "q q h q q", { barlines: [0] });
    const r = RM.checkBarlines(m);
    expect(r.correct).toBe(false);
    expect(r.marks.boundaries).toEqual({ 0: "this bar line is in the wrong place", 1: "a bar line is missing here", 2: "a bar line is missing here" });
    expect(r.message).toBe("2 bar lines are missing and 1 is in the wrong place.");
    expect(RM.checkBarlines(model("2/4", "q q h q q", { barlines: [1, 2] })).correct).toBe(true);
  });
});

describe("rhythm-model - bar totals", () => {
  it("accepts any values that fill the bar", () => {
    expect(RM.checkBarTotals(model("3/4", "q. 8 8r 8")).correct).toBe(true);
    expect(RM.checkBarTotals(model("4/4", "q 8 8 h")).correct).toBe(true);
  });

  it("says how far short a bar is and marks its last note", () => {
    const r = RM.checkBarTotals(model("3/4", "q 8"));
    expect(r.correct).toBe(false);
    expect(r.marks.columns).toEqual({ 1: "the bar is a dotted crotchet short" });
  });

  it("marks the notes that spill past the end of the bar", () => {
    const r = RM.checkBarTotals(model("2/4", "q 8 q"));
    expect(r.marks.columns).toEqual({ 2: "this goes past the end of the bar" });
    expect(r.message).toBe("A bar is a quaver too long.");
  });

  it("checks each bar between the learner's bar lines", () => {
    const r = RM.checkBarTotals(model("2/4", "q q q 8", { barlines: [1] }));
    expect(Object.keys(r.marks.columns)).toEqual(["3"]);
  });
});

describe("rhythm-model - beaming", () => {
  const beams = (sig, text, ranges, barlines) => RM.checkBeams(model(sig, text, { beams: ranges, barlines: barlines || [] }));

  it("accepts beams by the crotchet beat in simple time", () => {
    expect(beams("2/4", "8 8 16 16 8", [[0, 1], [2, 4]]).correct).toBe(true);
    expect(beams("3/4", "8. 16 q 8 8", [[0, 1], [3, 4]]).correct).toBe(true);
  });

  it("asks for notes in one beat to be beamed together", () => {
    const r = beams("2/4", "8 8 16 16 8", [[0, 1]]);
    expect(r.correct).toBe(false);
    expect(r.marks.boundaries).toEqual({ 2: "these notes share a beat, so beam them together", 3: "these notes share a beat, so beam them together" });
  });

  it("refuses a beam across the middle of a 4/4 bar", () => {
    const r = beams("4/4", "q 8 8 8 8 q", [[1, 4]]);
    expect(r.correct).toBe(false);
    expect(r.marks.boundaries[2]).toBe("this beam joins notes from different beats");
  });

  it("allows half-bar beams of plain quavers in 4/4", () => {
    expect(beams("4/4", "8 8 8 8 q q", [[0, 3]]).correct).toBe(true);
    expect(beams("4/4", "8 8 8 8 8 8 8 8", [[0, 3], [4, 7]]).correct).toBe(true);
    expect(beams("4/4", "8 8 16 16 8 q q", [[0, 4]]).correct).toBe(false);
  });

  it("allows a whole 2/4 or 3/4 bar of quavers under one beam, but not part of one", () => {
    expect(beams("3/4", "8 8 8 8 8 8", [[0, 5]]).correct).toBe(true);
    expect(beams("3/4", "8 8 8 8 8 8", [[0, 1], [2, 3], [4, 5]]).correct).toBe(true);
    expect(beams("3/4", "8 8 8 8 8 8", [[0, 3], [4, 5]]).correct).toBe(false);
    expect(beams("2/4", "8 8 8 8", [[0, 3]]).correct).toBe(true);
    expect(beams("3/4", "8 8 8 8 q", [[0, 3]]).correct).toBe(false);
  });

  it("beams compound time by the dotted beat", () => {
    expect(beams("6/8", "8 8 8 q 8", [[0, 2]]).correct).toBe(true);
    expect(beams("6/8", "8 8 8 8 8 8", [[0, 5]]).correct).toBe(false);
    expect(beams("6/8", "8 8 8 8 8 8", [[0, 1], [2, 4]]).correct).toBe(false);
    expect(beams("12/16", "16 16 16 8. 8 16 8.", [[0, 2], [4, 5]]).correct).toBe(true);
  });

  it("lets an irregular bar fall into any order of 2s and 3s", () => {
    expect(beams("7/8", "8 8 8 8 8 8 8", [[0, 1], [2, 3], [4, 6]]).correct).toBe(true);
    expect(beams("7/8", "8 8 8 8 8 8 8", [[0, 2], [3, 4], [5, 6]]).correct).toBe(true);
    expect(beams("7/8", "8 8 8 8 8 8 8", [[0, 3], [4, 6]]).correct).toBe(false);
    expect(beams("5/8", "8 8 8 8 8", [[0, 2], [3, 4]]).correct).toBe(true);
  });

  it("never beams across a bar line", () => {
    const r = beams("2/4", "q 8 8 8 8 q", [[2, 3]], [2]);
    expect(r.correct).toBe(false);
    expect(r.marks.boundaries[2]).toBeTruthy();
  });

  it("leaves rests out of beam groups", () => {
    expect(beams("2/4", "8 8r q", []).correct).toBe(true);
  });
});

describe("rhythm-model - tuplets", () => {
  it("compares tuplet groups with the target", () => {
    const m = model("2/4", "8 8 8 8 8", { tuplets: [[0, 2, 2]] });
    expect(RM.checkTuplets(m, [[0, 2, 2]]).correct).toBe(true);
    const wrong = RM.checkTuplets(Object.assign({}, m, { tuplets: [[1, 3, 2]] }), [[0, 2, 2]]);
    expect(wrong.correct).toBe(false);
    expect(wrong.marks.columns).toEqual({ 0: "this group needs a tuplet sign", 1: "this group does not need a tuplet sign" });
  });

  it("dispatches by check name and rejects an unknown one", () => {
    expect(RM.check({ check: "bar-total" }, model("2/4", "h")).correct).toBe(true);
    expect(() => RM.check({ check: "nope" }, model("2/4", "h"))).toThrow(/Unknown rhythm check/);
  });
});
