/* content/exam-forms.js - which skills also ask the question forms a written
 * exam uses.
 *
 * A skill's own generator teaches it in the app's way. The forms here put the
 * same knowledge the way a paper does: choose the correct bar, find the wrong
 * notes, judge a statement. The syllabus is cumulative, so a form runs from
 * the first grade whose syllabus supports it up to Grade 5, and its generator
 * draws on all that grade's WRITTEN_SCOPE rather than on what any one paper
 * happened to ask.
 *
 * Default export: { FORMS, withForms }.
 */
import curriculum from "../core/curriculum-manifest.js";
import helpers from "./helpers.js";
import rhythm from "./generators/rhythm-forms.js";
import pitch from "./generators/pitch-forms.js";
import keys from "./generators/keys-forms.js";
import harmony from "./generators/harmony-forms.js";
import terminology from "./generators/terminology-forms.js";

const SCOPE = curriculum.WRITTEN_SCOPE;
const at = (generator, ...args) => (rng) => generator(rng, ...args);

const metre = (grade) => ({
  "bar-time-signature": at(rhythm.barTimeSignatureQuestion, grade),
  grouping: at(rhythm.groupingQuestion, grade),
  rests: at(rhythm.restQuestion, grade),
  ...(SCOPE[grade].tuplets.includes("duplet") && { "simple-compound": at(rhythm.simpleCompoundQuestion, grade) }),
});
const rewrite = (grade) => ({ "value-rewrite": at(rhythm.valueRewriteQuestion, grade) });
const values = (grade) => ({
  "value-order": at(rhythm.valueOrderQuestion, grade),
  ...(grade >= 2 && rewrite(grade)),
});
const reading = (grade) => ({
  "compare-pitch": at(pitch.pairQuestion, grade),
  "clef-for-note": at(pitch.clefForNoteQuestion, grade),
});
const octaves = (grade) => ({
  "compare-bars": at(pitch.compareBarsQuestion, grade),
  "octave-copy": at(pitch.octaveCopyQuestion, grade),
});
const signatures = (grade, mode) => ({
  "signature-choice": at(keys.signatureChoiceQuestion, grade, mode),
  "accidentals-needed": at(keys.accidentalsNeededQuestion, grade, mode),
  "melody-key": at(keys.melodyKeyQuestion, grade, mode),
  ...(grade >= 2 && mode !== "major" && { "accidentals-spare": at(keys.accidentalsSpareQuestion, grade) }),
});
const scales = (grade) => ({
  "scale-choice": at(keys.scaleChoiceQuestion, grade),
  "wrong-notes": at(keys.wrongNotesQuestion, grade),
  "missing-notes": at(keys.missingNotesQuestion, grade),
  "semitone-pairs": at(keys.semitonePairsQuestion, grade),
  ...(grade >= 4 && { "scale-statement": at(keys.scaleStatementQuestion, grade), "clef-for-scale": at(keys.clefForScaleQuestion, grade) }),
});
const degrees = (grade) => ({ "degree-statement": at(keys.degreeStatementQuestion, grade) });
const triads = (grade) => ({
  "triad-statement": at(harmony.triadStatementQuestion, grade),
  "triad-key": at(harmony.triadKeyQuestion, grade),
  ...(SCOPE[grade].chords.length > 1 && { "passage-chord": at(harmony.passageChordQuestion, grade) }),
});
const terms = (grade) => ({
  "similar-term": at(terminology.similarTermQuestion, grade),
  "term-statement": at(terminology.termStatementQuestion, grade),
});
const mistakes = { "transposed-mistake": pitch.transposedMistakeQuestion };

const FORMS = Object.freeze({
  "rhythm.time-signature.simple.g1": metre(1),
  "rhythm.time-signature.simple.g2": metre(2),
  "rhythm.metre.simple-compound": metre(3),
  "rhythm.metre.simple-compound.g4": metre(4),
  "rhythm.metre.irregular": { ...metre(5), ...rewrite(5) },
  "rhythm.note-values.g1": values(1),
  "rhythm.note-values.g2": values(2),
  "rhythm.note-values.demisemiquaver": values(3),
  "rhythm.note-values.breve": values(4),
  "notation.note.read": reading(1),
  "notation.ledger-lines.read.g2": reading(2),
  "notation.ledger-lines.read.g3": reading(3),
  "notation.clef.alto": { ...reading(4), ...octaves(4) },
  "notation.clefs.four": reading(5),
  "notation.transpose.octave": octaves(3),
  "notation.clefs.octave-rewrite": octaves(5),
  "notation.transpose.instrument": mistakes,
  "keys.signature.g1": signatures(1, "major"),
  "keys.signature.major.g2": signatures(2, "major"),
  "keys.signature.minor.g2": signatures(2, "minor"),
  "keys.signature.major.g3": signatures(3, "major"),
  "keys.signature.minor.g3": signatures(3, "minor"),
  "keys.signature.g4": signatures(4),
  "keys.identify.g5": { ...signatures(5), ...degrees(5) },
  "keys.scale.check.g1": scales(1),
  "keys.scale.check.g2": scales(2),
  "keys.scale.check.g3": scales(3),
  "keys.scale.check.g4": scales(4),
  "keys.scale.check.g5": scales(5),
  "keys.degree-number.g1": degrees(1),
  "keys.degree-number.g2": degrees(2),
  "keys.degree-number.g3": degrees(3),
  "keys.scale-degree.names": degrees(4),
  "harmony.tonic-triad.identify.g1": triads(1),
  "harmony.tonic-triad.identify.g2": triads(2),
  "harmony.tonic-triad.identify.g3": triads(3),
  "harmony.primary-triads.function": triads(4),
  "harmony.chord.function-inversion": triads(5),
  "terminology.terms.g1": terms(1),
  "terminology.terms.g2": terms(2),
  "terminology.terms.g3": terms(3),
  "terminology.terms.g4": terms(4),
  "terminology.terms.g5": terms(5),
  "terminology.instruments.passage": { "instrument-statement": at(terminology.instrumentStatementQuestion, 4) },
  "terminology.instruments-voices": { "instrument-statement": at(terminology.instrumentStatementQuestion, 5) },
});

// Picks a form evenly and records which in the question's meta.
function anyOf(forms) {
  const entries = Object.entries(forms);
  return (rng) => {
    const [form, generator] = helpers.pick(rng, entries);
    const q = generator(rng);
    return Object.assign(q, { meta: { ...q.meta, examForm: form } });
  };
}

// A skill's generator, asking in one of its exam forms half the time, or
// always where it has no other generator.
function withForms(id, generator) {
  if (!FORMS[id]) return generator;
  const inForm = anyOf(FORMS[id]);
  if (!generator) return inForm;
  return (rng) => (rng.bool() ? inForm(rng) : generator(rng));
}

const api = { FORMS, withForms };

export default api;
