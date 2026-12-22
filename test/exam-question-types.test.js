import { describe, expect, it } from "vitest";
import examForms from "../src/content/exam-forms.js";
import rhythmBuild from "../src/content/generators/rhythm-build.js";
import { families } from "./choice-checks.js";
import { clefsOf, keyOf } from "./scope-checks.js";

const { content, rng, validate, curriculum } = globalThis.MTT;
const { WRITTEN_SCOPE } = curriculum;
const GRADES = [1, 2, 3, 4, 5];

const written = content.grades.filter((g) => g.grade <= 5)
  .flatMap((g) => families([g]).map((f) => ({ ...f, grade: g.grade })));

// The question forms the written papers use, and the skill that asks each at
// every grade it applies to: [grade, objective id] pairs. `form` is the name in
// content/exam-forms.js; a type without one is how the skill asks anyway.
// `reaches` lists the parts of the grade's scope the form must range over, so
// that a form follows the syllabus and not the handful of keys or metres one
// paper happened to use; `except` drops the values it cannot use.
const by = (...pairs) => pairs;
const METRES = by([1, "rhythm.time-signature.simple.g1"], [2, "rhythm.time-signature.simple.g2"], [3, "rhythm.metre.simple-compound"],
  [4, "rhythm.metre.simple-compound.g4"], [5, "rhythm.metre.irregular"]);
const from = (grade, pairs) => pairs.filter(([g]) => g >= grade);
const READING = by([1, "notation.note.read"], [2, "notation.ledger-lines.read.g2"], [3, "notation.ledger-lines.read.g3"],
  [4, "notation.clef.alto"], [5, "notation.clefs.four"]);
const OCTAVES = by([3, "notation.transpose.octave"], [4, "notation.clef.alto"], [5, "notation.clefs.octave-rewrite"]);
const SIGNATURES = by([1, "keys.signature.g1"], [2, "keys.signature.major.g2"], [2, "keys.signature.minor.g2"],
  [3, "keys.signature.major.g3"], [3, "keys.signature.minor.g3"], [4, "keys.signature.g4"], [5, "keys.identify.g5"]);
const SCALES = GRADES.map((g) => [g, `keys.scale.check.g${g}`]);
const TRIADS = by([1, "harmony.tonic-triad.identify.g1"], [2, "harmony.tonic-triad.identify.g2"], [3, "harmony.tonic-triad.identify.g3"],
  [4, "harmony.primary-triads.function"], [5, "harmony.chord.function-inversion"]);
const TERMS = GRADES.map((g) => [g, `terminology.terms.g${g}`]);
const NO_SIGNATURE = ["C major", "A minor"];

const TYPES = [
  { type: "name the time signature of a bar", form: "bar-time-signature", at: METRES, reaches: ["metres"] },
  { type: "choose the bar whose notes are grouped correctly", form: "grouping", at: METRES, reaches: ["metres"], except: "beaming" },
  { type: "say whether a rest is right", form: "rests", at: METRES, reaches: ["metres"] },
  { type: "add the missing bar-lines", at: GRADES.map((g) => [g, `rhythm.barlines.g${g}`]) },
  { type: "count one value in another", at: by([1, "rhythm.note-values.g1"], [2, "rhythm.note-values.g2"], [3, "rhythm.note-values.demisemiquaver"], [4, "rhythm.note-values.breve"]) },
  { type: "put note values in order of length", form: "value-order", at: by([1, "rhythm.note-values.g1"], [2, "rhythm.note-values.g2"], [3, "rhythm.note-values.demisemiquaver"], [4, "rhythm.note-values.breve"]) },
  { type: "rewrite in half or twice the value", form: "value-rewrite", at: by([2, "rhythm.note-values.g2"], [3, "rhythm.note-values.demisemiquaver"], [4, "rhythm.note-values.breve"], [5, "rhythm.metre.irregular"]) },
  { type: "describe a time signature", at: by([3, "rhythm.metre.simple-compound"], [4, "rhythm.metre.simple-compound.g4"], [5, "rhythm.metre.irregular"]) },
  { type: "rewrite between simple and compound time", form: "simple-compound", at: from(4, METRES) },
  { type: "name a written note", at: READING },
  { type: "say which of two notes is higher or lower", form: "compare-pitch", at: READING, reaches: ["clefs"] },
  { type: "choose the clef that makes a note", form: "clef-for-note", at: READING, reaches: ["clefs"] },
  { type: "compare the pitch of bars", form: "compare-bars", at: OCTAVES, reaches: ["clefs"] },
  { type: "choose the bar moved by an octave", form: "octave-copy", at: OCTAVES, reaches: ["clefs"] },
  { type: "find an enharmonic equivalent", at: by([4, "notation.enharmonic.double-accidentals"]) },
  { type: "find the mistake in a transposed bar", form: "transposed-mistake", at: by([5, "notation.transpose.instrument"]) },
  { type: "choose the correct key signature", form: "signature-choice", at: SIGNATURES, reaches: ["keys", "clefs"], except: "signature" },
  { type: "name the notes that need accidentals", form: "accidentals-needed", at: SIGNATURES, reaches: ["keys"], except: "signature" },
  { type: "name the note that needs no accidental", form: "accidentals-spare", at: SIGNATURES.filter(([g, id]) => g >= 2 && !id.includes("major")) },
  { type: "name the key of a melody", form: "melody-key", at: SIGNATURES, reaches: ["keys", "clefs"] },
  { type: "judge a statement about a degree", form: "degree-statement", at: by([1, "keys.degree-number.g1"], [2, "keys.degree-number.g2"], [3, "keys.degree-number.g3"], [4, "keys.scale-degree.names"], [5, "keys.identify.g5"]), reaches: ["keys", "clefs"] },
  { type: "choose the correct scale", form: "scale-choice", at: SCALES, reaches: ["keys", "clefs"] },
  { type: "find the wrong notes in a scale", form: "wrong-notes", at: SCALES, reaches: ["keys", "clefs"] },
  { type: "give the missing notes of a scale", form: "missing-notes", at: SCALES, reaches: ["keys", "clefs"] },
  { type: "find the semitones in a scale", form: "semitone-pairs", at: SCALES, reaches: ["keys", "clefs"] },
  { type: "judge a statement about a scale", form: "scale-statement", at: from(4, SCALES), reaches: ["keys", "clefs"] },
  { type: "choose the clef that makes a scale", form: "clef-for-scale", at: from(4, SCALES) },
  { type: "check a chromatic scale", at: by([4, "keys.scale.chromatic"]) },
  { type: "write an interval above the key note", at: by([1, "intervals.number.construct.g1"], [2, "intervals.number.construct.g2"], [3, "intervals.quality.construct.g3"], [4, "intervals.quality.construct.g4"], [5, "intervals.construct.g5"]) },
  { type: "name an interval", at: by([1, "intervals.number.g1"], [2, "intervals.number.g2"], [3, "intervals.quality.identify.g3"], [4, "intervals.quality.identify.g4"], [5, "intervals.quality.g5"], [5, "intervals.compound"]) },
  { type: "judge a named triad", form: "triad-statement", at: TRIADS, reaches: ["keys", "clefs"] },
  { type: "name the key of a tonic triad", form: "triad-key", at: TRIADS, reaches: ["keys", "clefs"] },
  { type: "name a chord in a passage", form: "passage-chord", at: from(4, TRIADS), reaches: ["keys"] },
  { type: "name a cadence or choose its chords", at: by([5, "harmony.cadence.identify"], [5, "harmony.cadence.choose-chords"]) },
  { type: "give the meaning of a term", at: TERMS },
  { type: "find a term of similar meaning", form: "similar-term", at: TERMS },
  { type: "judge the meaning of a term", form: "term-statement", at: TERMS },
  { type: "name a sign", at: [1, 2, 4, 5].map((g) => [g, `terminology.signs.g${g}`]) },
  { type: "name an ornament", at: by([4, "terminology.ornaments.sound"], [5, "terminology.ornaments.sign"]) },
  { type: "judge a statement about an instrument or voice", form: "instrument-statement", at: by([4, "terminology.instruments.passage"], [5, "terminology.instruments-voices"]) },
  { type: "answer questions on a melody", at: GRADES.map((g) => [g, `analysis.extract.g${g}`]) },
];

const SAMPLES = 400;
const formOf = (grade, id, form) => (id.startsWith("keys.scale.check") ? examForms.scaleForms(grade) : examForms.FORMS[id])[form];
const drawn = new Map();
function sample(grade, id, form) {
  const name = `${id} ${form}`;
  if (!drawn.has(name)) {
    const r = rng.create(name);
    drawn.set(name, Array.from({ length: SAMPLES }, () => {
      const q = formOf(grade, id, form)(r);
      return { ...q, meta: { ...q.meta, objectiveId: id, taskKind: "recognise", strand: "keys", difficulty: grade } };
    }));
  }
  return drawn.get(name);
}

const cases = TYPES.flatMap((t) => t.at.map(([grade, id]) => [`Grade ${grade}: ${t.type} (${id})`, grade, id, t]));
const formCases = cases.filter(([, , , t]) => t.form);

const PARTS = {
  metres: { of: (scope) => scope.timeSignatures, seen: (q) => [q.meta.sig] },
  clefs: { of: (scope) => scope.clefs, seen: (q) => clefsOf(q.choices.some((c) => c.includes("data-staff")) ? { prompt: q.prompt + q.choices.join("") } : q)
    .concat(q.choices.flatMap((c) => /^(\w+) clef$/.exec(c)?.[1] || [])) },
  keys: { of: (scope) => [...scope.majorKeys.map((k) => `${k} major`), ...scope.minorKeys.map((k) => `${k} minor`)],
    seen: (q) => [keyOf(q)].filter(Boolean).map((k) => `${k.key} ${k.mode}`) },
};
const EXCEPT = {
  beaming: (grade) => WRITTEN_SCOPE[grade].timeSignatures.filter((sig) => !rhythmBuild.SETTLED_BEAMING.includes(sig)),
  signature: () => NO_SIGNATURE,
};

describe("exam question types", () => {
  it.each(cases)("%s", (_, grade, id, t) => {
    expect(written.some((f) => f.id === id && f.grade === grade), `${id} is a Grade ${grade} skill`).toBe(true);
    if (t.form) expect(formOf(grade, id, t.form), `${id} asks ${t.form}`).toBeTypeOf("function");
  });

  it("carries each form through every grade from its first", () => {
    const LAST = { "value-order": 4, "compare-bars": 5 };
    TYPES.filter((t) => t.form).forEach((t) => {
      const grades = [...new Set(t.at.map(([g]) => g))];
      const last = LAST[t.form] || 5;
      expect(grades, t.type).toEqual(GRADES.filter((g) => g >= grades[0] && g <= last));
    });
  });

  it("lists every form a skill asks", () => {
    const listed = new Set(formCases.map(([, , id, t]) => `${id} ${t.form}`));
    const asked = Object.entries(examForms.FORMS).concat(GRADES.map((g) => [`keys.scale.check.g${g}`, examForms.scaleForms(g)]))
      .flatMap(([id, forms]) => Object.keys(forms).map((form) => `${id} ${form}`));
    expect(asked.filter((f) => !listed.has(f))).toEqual([]);
  });

  it("asks about half a skill's questions in its exam forms", () => {
    Object.keys(examForms.FORMS).forEach((id) => {
      const { topic } = written.find((f) => f.id === id);
      const r = rng.create("share-" + id);
      const share = Array.from({ length: 100 }, () => topic.questions.forObjective(id, r)).filter((q) => q.meta.form).length;
      expect(share, id).toBeGreaterThan(30);
      expect(share, id).toBeLessThan(70);
    });
  });
});

describe("exam question types range over the grade's syllabus", () => {
  it.each(formCases)("%s", (_, grade, id, t) => {
    const qs = sample(grade, id, t.form);
    qs.forEach((q) => expect(validate.validateQuestion(q).errors).toEqual([]));
    const mode = /\.(major|minor)\./.exec(id)?.[1] || (id === "keys.signature.g1" ? "major" : "");
    (t.reaches || []).forEach((part) => {
      const except = t.except ? EXCEPT[t.except](grade) : [];
      const want = PARTS[part].of(WRITTEN_SCOPE[grade]).filter((v) => !except.includes(v) && (part !== "keys" || v.endsWith(mode)));
      const seen = new Set(qs.flatMap(PARTS[part].seen));
      expect(want.filter((v) => !seen.has(v)), `${part} never asked`).toEqual([]);
    });
  });
});
