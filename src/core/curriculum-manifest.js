/* core/curriculum-manifest.js - the written-theory curriculum, stage by stage.
 *
 * Each objective records its stage, strand, required task forms, prerequisites,
 * which question families implement it, and the specification points it
 * covers. Statuses: "implemented" (every required task form has a family),
 * "partial" (some do), "planned" (none yet), "open" (open-ended written work
 * the app cannot mark). Descriptions and point names are neutral paraphrases,
 * never a publisher's syllabus wording.
 *
 * WRITTEN_SCOPE records, stage by stage, what written theory may draw on:
 * keys, time signatures, clefs, note values, rests, tuplets, intervals,
 * chords, cadences and transposing instruments. The content generators read
 * their pools from it.
 *
 * LISTENING lists the practical listening tasks with the parameters the
 * specification fixes for each, so tests can hold the generators to them.
 *
 * Default export: the module's API object.
 */
import objectives from "./objectives.js";

const REVIEW_DATE = "2026-12-19";

// Written-theory specification, 2020 edition.
// Keys are "stage.item"; stages 1-5 number their items, stages 6-8 do not,
// so there item 1 is the harmonic vocabulary and items 2-5 are the question
// types in the order the document lists them. Items 2.5 and 3.5 are not
// numbered in the document: stages 2 and 3 add to Grade 1 "as in Grade 1",
// which carries the melody questions forward, and the marking criteria assess
// music in context at every stage, so these stand for that carried-forward point.
const SPECIFICATION = Object.freeze({
  "1.1": ["note-values", "rests", "ties", "single-dots", "whole-bar-rest"],
  "1.2": ["simple-time-signatures", "bar-lines", "grouping"],
  "1.3": ["stave-and-clefs", "note-names", "accidentals"],
  "1.4": ["major-scale-construction", "key-signatures", "tonic-triads", "degree-numbers", "intervals-above-tonic"],
  "1.5": ["terms-and-signs", "melody-questions"],
  "2.1": ["simple-time-signatures", "grouping", "triplets", "triplets-with-rests"],
  "2.2": ["two-ledger-lines", "same-pitch-treble-bass"],
  "2.3": ["relative-keys", "harmonic-minor-construction", "key-signatures", "tonic-triads", "degree-numbers", "intervals-above-tonic"],
  "2.4": ["terms-and-signs"],
  "2.5": ["music-in-context"],
  "3.1": ["compound-time-signatures", "grouping", "demisemiquavers", "upbeat-opening"],
  "3.2": ["ledger-lines-beyond-two", "octave-transposition-treble-bass"],
  "3.3": ["key-signatures", "minor-scale-forms", "tonic-triads", "degree-numbers", "interval-number-and-type"],
  "3.4": ["terms-and-signs"],
  "3.5": ["music-in-context"],
  "4.1": ["all-simple-and-compound-metres", "grouping", "breve", "double-dots", "duplets"],
  "4.2": ["alto-clef", "same-pitch-different-clefs", "octave-transposition-alto", "double-accidentals", "cancelling-double-accidentals", "enharmonic-equivalents"],
  "4.3": ["key-signatures", "technical-names", "chromatic-scale", "intervals-within-octave"],
  "4.4": ["primary-triads", "primary-chords"],
  "4.5": ["terms-and-signs", "ornaments", "orchestral-instruments"],
  "5.1": ["irregular-time-signatures", "grouping", "irregular-divisions"],
  "5.2": ["tenor-clef", "four-clefs", "octave-transposition-any-clef", "instrument-transposition"],
  "5.3": ["key-signatures", "simple-and-compound-intervals"],
  "5.4": ["chord-inversions", "cadence-chord-choice", "cadences"],
  "5.5": ["terms-and-signs", "ornament-signs", "voices-and-instruments", "instrument-clefs-and-sound", "general-observation"],
  "6.1": ["triads-any-degree", "dominant-seventh-inversions", "supertonic-seventh", "figuring", "modulation", "cadences", "ornamentation", "melodic-decoration"],
  "6.2": ["four-part-chords-over-bass"],
  "6.3": ["melody-harmonisation"],
  "6.4": ["melody-composition"],
  "6.5": ["score-questions", "terms"],
  "7.1": ["secondary-sevenths", "neapolitan-and-diminished-seventh", "period-figuring"],
  "7.2": ["figuring-a-bass"],
  "7.3": ["suspensions-and-decoration"],
  "7.4": ["solo-continuation"],
  "7.5": ["score-questions", "terms"],
  "8.1": ["all-chords"],
  "8.2": ["trio-sonata-continuation"],
  "8.3": ["keyboard-outline"],
  "8.4": ["melody-continuation"],
  "8.5": ["score-questions", "terms"],
});

const TASK_FORMS = objectives.TASK_KINDS;

function family(objectiveId, taskForm) {
  return Object.freeze({ objectiveId, taskForm });
}

function objective(spec) {
  return Object.freeze({
    ...spec,
    requiredTaskForms: Object.freeze(spec.requiredTaskForms),
    prerequisiteIds: Object.freeze(spec.prerequisiteIds || []),
    implementations: Object.freeze(spec.implementations || []),
    sourceReferences: Object.freeze(spec.sourceReferences || []),
    lastReviewed: spec.lastReviewed || REVIEW_DATE,
  });
}

const MANIFEST = Object.freeze([
  objective({
    id: "notation.staff-pitch.g1",
    stage: 1,
    sourceReferences: ["1.3/stave-and-clefs", "1.3/note-names"],
    strand: "notation",
    objective: "Read and place notes in treble and bass clefs",
    requiredTaskForms: ["recognise", "construct"],
    implementations: [
      family("notation.note.read", "recognise"),
      family("notation.note.construct", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.note-values.g1",
    stage: 1,
    sourceReferences: ["1.1/note-values", "1.1/rests", "1.1/ties", "1.1/single-dots"],
    strand: "rhythm",
    objective: "Relate and complete basic note and rest values, ties, and single dots",
    requiredTaskForms: ["calculate", "construct"],
    implementations: [
      family("rhythm.note-values.g1", "calculate"),
      family("rhythm.bar-completion.construct.g1", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.whole-bar-rest.g1",
    stage: 1,
    sourceReferences: ["1.1/whole-bar-rest"],
    strand: "rhythm",
    objective: "Use the semibreve rest for a silent bar in any metre",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["rhythm.note-values.g1", "rhythm.simple-metre.g1"],
    implementations: [
      family("rhythm.whole-bar-rest.g1", "recognise"),
      family("rhythm.whole-bar-rest.construct.g1", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "intervals.tone-semitone.g1",
    stage: 1,
    sourceReferences: ["1.4/major-scale-construction"],
    strand: "intervals",
    objective: "Distinguish tones and semitones",
    requiredTaskForms: ["recognise"],
    implementations: [family("intervals.tone-semitone", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "notation.accidentals.g1",
    stage: 1,
    sourceReferences: ["1.3/accidentals"],
    strand: "notation",
    objective: "Apply and cancel single accidentals",
    requiredTaskForms: ["recognise", "construct"],
    implementations: [
      family("notation.accidentals.read", "recognise"),
      family("notation.accidentals.construct", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.major-scale-pattern.g1",
    stage: 1,
    sourceReferences: ["1.4/major-scale-construction"],
    strand: "keys",
    objective: "Construct a major scale from its step pattern",
    requiredTaskForms: ["construct"],
    implementations: [
      family("keys.scale.construct.major.g1", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.signatures.g1",
    stage: 1,
    sourceReferences: ["1.4/key-signatures"],
    strand: "keys",
    objective: "Recognise introductory major key signatures",
    requiredTaskForms: ["recognise"],
    implementations: [family("keys.signature.g1", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "intervals.number.g1",
    stage: 1,
    sourceReferences: ["1.4/intervals-above-tonic"],
    strand: "intervals",
    objective: "Count interval numbers above a tonic",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["notation.staff-pitch.g1"],
    implementations: [
      family("intervals.number.g1", "calculate"),
      family("intervals.number.construct.g1", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.degree-numbers.g1",
    stage: 1,
    sourceReferences: ["1.4/degree-numbers"],
    strand: "keys",
    objective: "Number the degrees of introductory major scales",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.signatures.g1"],
    implementations: [family("keys.degree-number.g1", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "keys.written-scales.g1",
    stage: 1,
    sourceReferences: ["1.4/major-scale-construction"],
    strand: "keys",
    objective: "Recognise, correct and complete written scales in the stage's keys",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.major-scale-pattern.g1"],
    implementations: [family("keys.scale.check.g1", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "rhythm.simple-metre.g1",
    stage: 1,
    sourceReferences: ["1.2/simple-time-signatures", "1.2/bar-lines", "1.2/grouping"],
    strand: "rhythm",
    objective: "Interpret and complete bars in introductory simple metres",
    requiredTaskForms: ["calculate", "construct"],
    implementations: [
      family("rhythm.time-signature.simple.g1", "calculate"),
      family("rhythm.bar-completion.g1", "calculate"),
      family("rhythm.barlines.g1", "construct"),
      family("rhythm.beaming.g1", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "harmony.tonic-triads.g1",
    stage: 1,
    sourceReferences: ["1.4/tonic-triads"],
    strand: "harmony",
    objective: "Recognise and construct root-position tonic triads",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["keys.signatures.g1"],
    implementations: [
      family("harmony.tonic-triad.identify.g1", "recognise"),
      family("harmony.tonic-triad.construct.g1", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.performance.g1",
    stage: 1,
    sourceReferences: ["1.5/terms-and-signs"],
    strand: "terminology",
    objective: "Recognise introductory performance terms and signs",
    requiredTaskForms: ["recognise"],
    implementations: [
      family("terminology.terms.g1", "recognise"),
      family("terminology.signs.g1", "recognise"),
    ],
    status: "implemented",
  }),
  objective({
    id: "analysis.melody.g1",
    stage: 1,
    sourceReferences: ["1.5/melody-questions"],
    strand: "notation",
    objective: "Answer simple questions about a short melody",
    requiredTaskForms: ["analyse"],
    prerequisiteIds: ["notation.staff-pitch.g1", "rhythm.simple-metre.g1", "terminology.performance.g1"],
    implementations: [family("analysis.extract.g1", "analyse")],
    status: "implemented",
  }),

  objective({
    id: "keys.signatures.g2",
    stage: 2,
    sourceReferences: ["2.3/key-signatures"],
    strand: "keys",
    objective: "Recognise stage-two major and minor key signatures",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.signatures.g1"],
    implementations: [
      family("keys.signature.major.g2", "recognise"),
      family("keys.signature.minor.g2", "recognise"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.minor-scale.g2",
    stage: 2,
    sourceReferences: ["2.3/harmonic-minor-construction"],
    strand: "keys",
    objective: "Construct the harmonic minor scale",
    requiredTaskForms: ["construct"],
    prerequisiteIds: ["keys.major-scale-pattern.g1", "keys.signatures.g1"],
    implementations: [
      family("keys.scale.construct.harmonic-minor.g2", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.relative.g2",
    stage: 2,
    sourceReferences: ["2.3/relative-keys"],
    strand: "keys",
    objective: "Pair relative major and minor keys",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.signatures.g1"],
    implementations: [family("keys.relative.g2", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "rhythm.simple-metre.g2",
    stage: 2,
    sourceReferences: ["2.1/simple-time-signatures", "2.1/grouping"],
    strand: "rhythm",
    objective: "Interpret and group stage-two simple metres",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["rhythm.simple-metre.g1"],
    implementations: [
      family("rhythm.time-signature.simple.g2", "calculate"),
      family("rhythm.barlines.g2", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.triplets.g2",
    stage: 2,
    sourceReferences: ["2.1/triplets", "2.1/triplets-with-rests"],
    strand: "rhythm",
    objective: "Recognise and construct triplet groups, including groups with rests",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["rhythm.note-values.g1"],
    implementations: [
      family("rhythm.tuplet.triplet", "recognise"),
      family("rhythm.tuplet.construct.triplet", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.ledger-lines.g2",
    stage: 2,
    sourceReferences: ["2.2/two-ledger-lines"],
    strand: "notation",
    objective: "Read notes up to two ledger lines beyond the staff",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["notation.staff-pitch.g1"],
    implementations: [
      family("notation.ledger-lines.read.g2", "recognise"),
      family("notation.ledger-lines.construct.g2", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.same-pitch-clefs.g2",
    stage: 2,
    sourceReferences: ["2.2/same-pitch-treble-bass"],
    strand: "notation",
    objective: "Rewrite notes at the same pitch between treble and bass clefs",
    requiredTaskForms: ["transcribe"],
    prerequisiteIds: ["notation.staff-pitch.g1", "notation.ledger-lines.g2"],
    implementations: [family("notation.rewrite.same-pitch.g2", "transcribe")],
    status: "implemented",
  }),
  objective({
    id: "intervals.number.g2",
    stage: 2,
    sourceReferences: ["2.3/intervals-above-tonic"],
    strand: "intervals",
    objective: "Count stage-two interval numbers",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["intervals.number.g1"],
    implementations: [
      family("intervals.number.g2", "calculate"),
      family("intervals.number.construct.g2", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.degree-numbers.g2",
    stage: 2,
    sourceReferences: ["2.3/degree-numbers"],
    strand: "keys",
    objective: "Number the degrees of stage-two major and minor scales",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.degree-numbers.g1", "keys.signatures.g2"],
    implementations: [family("keys.degree-number.g2", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "keys.written-scales.g2",
    stage: 2,
    sourceReferences: ["2.3/harmonic-minor-construction"],
    strand: "keys",
    objective: "Recognise, correct and complete written scales in the stage's keys",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.written-scales.g1", "keys.minor-scale.g2"],
    implementations: [family("keys.scale.check.g2", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "rhythm.note-values.g2",
    stage: 2,
    sourceReferences: ["2.1/grouping"],
    strand: "rhythm",
    objective: "Relate stage-two note and rest values",
    requiredTaskForms: ["calculate"],
    prerequisiteIds: ["rhythm.note-values.g1"],
    implementations: [family("rhythm.note-values.g2", "calculate")],
    status: "implemented",
  }),
  objective({
    id: "harmony.tonic-triads.g2",
    stage: 2,
    sourceReferences: ["2.3/tonic-triads"],
    strand: "harmony",
    objective: "Recognise and construct stage-two tonic triads",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["harmony.tonic-triads.g1", "keys.signatures.g2"],
    implementations: [
      family("harmony.tonic-triad.identify.g2", "recognise"),
      family("harmony.tonic-triad.construct.g2", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.performance.g2",
    stage: 2,
    sourceReferences: ["2.4/terms-and-signs"],
    strand: "terminology",
    objective: "Recognise stage-two performance terms and signs",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g1"],
    implementations: [
      family("terminology.terms.g2", "recognise"),
      family("terminology.signs.g2", "recognise"),
    ],
    status: "implemented",
  }),

  objective({
    id: "analysis.melody.g2",
    stage: 2,
    sourceReferences: ["2.5/music-in-context"],
    strand: "notation",
    objective: "Answer questions on a melody using stage-two keys and metres",
    requiredTaskForms: ["analyse"],
    prerequisiteIds: ["analysis.melody.g1", "keys.relative.g2"],
    implementations: [family("analysis.extract.g2", "analyse")],
    status: "implemented",
  }),
  objective({
    id: "keys.minor-scale-forms.g3",
    stage: 3,
    sourceReferences: ["3.3/minor-scale-forms"],
    strand: "keys",
    objective: "Recognise and construct minor-scale forms",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["keys.minor-scale.g2"],
    implementations: [
      family("keys.minor-scale.forms", "recognise"),
      family("keys.minor-scale.melodic-descending", "recognise"),
      family("keys.scale.construct.minor.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.signatures.g3",
    stage: 3,
    sourceReferences: ["3.3/key-signatures"],
    strand: "keys",
    objective: "Recognise stage-three major and minor key signatures",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["keys.signatures.g2"],
    implementations: [
      family("keys.signature.major.g3", "recognise"),
      family("keys.signature.minor.g3", "recognise"),
      family("keys.signature.construct.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.degree-numbers.g3",
    stage: 3,
    sourceReferences: ["3.3/degree-numbers"],
    strand: "keys",
    objective: "Number the degrees of stage-three major and minor scales",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.degree-numbers.g2", "keys.signatures.g3"],
    implementations: [family("keys.degree-number.g3", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "keys.written-scales.g3",
    stage: 3,
    sourceReferences: ["3.3/minor-scale-forms"],
    strand: "keys",
    objective: "Recognise, correct and complete written scales in the stage's keys",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.written-scales.g2", "keys.minor-scale-forms.g3"],
    implementations: [family("keys.scale.check.g3", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "harmony.tonic-triads.g3",
    stage: 3,
    sourceReferences: ["3.3/tonic-triads"],
    strand: "harmony",
    objective: "Recognise and construct stage-three tonic triads",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["harmony.tonic-triads.g2", "keys.signatures.g3"],
    implementations: [
      family("harmony.tonic-triad.identify.g3", "recognise"),
      family("harmony.tonic-triad.construct.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.compound-metre.g3",
    stage: 3,
    sourceReferences: ["3.1/compound-time-signatures", "3.1/grouping"],
    strand: "rhythm",
    objective: "Classify and group simple and compound metres",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["rhythm.simple-metre.g2"],
    implementations: [
      family("rhythm.metre.simple-compound", "recognise"),
      family("rhythm.barlines.g3", "construct"),
      family("rhythm.beaming.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.upbeat.g3",
    stage: 3,
    sourceReferences: ["3.1/upbeat-opening"],
    strand: "rhythm",
    objective: "Bar and complete music that opens with an upbeat",
    requiredTaskForms: ["construct"],
    prerequisiteIds: ["rhythm.simple-metre.g2", "rhythm.compound-metre.g3"],
    implementations: [
      family("rhythm.upbeat.barlines.g3", "construct"),
      family("rhythm.upbeat.complete.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.ledger-lines.g3",
    stage: 3,
    sourceReferences: ["3.2/ledger-lines-beyond-two"],
    strand: "notation",
    objective: "Read notes beyond two ledger lines",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["notation.ledger-lines.g2"],
    implementations: [
      family("notation.ledger-lines.read.g3", "recognise"),
      family("notation.ledger-lines.construct.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "intervals.quality.g3",
    stage: 3,
    sourceReferences: ["3.3/interval-number-and-type"],
    strand: "intervals",
    objective: "Identify and construct intervals by number and quality",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["intervals.number.g2"],
    implementations: [
      family("intervals.quality.identify.g3", "calculate"),
      family("intervals.quality.construct.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.demisemiquavers.g3",
    stage: 3,
    sourceReferences: ["3.1/demisemiquavers"],
    strand: "rhythm",
    objective: "Relate demisemiquaver note and rest values",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["rhythm.note-values.g2"],
    implementations: [
      family("rhythm.note-values.demisemiquaver", "calculate"),
      family("rhythm.note-values.construct.g3", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.octave-transposition.g3",
    stage: 3,
    sourceReferences: ["3.2/octave-transposition-treble-bass"],
    strand: "notation",
    objective: "Calculate and write octave transpositions",
    requiredTaskForms: ["calculate", "transcribe"],
    prerequisiteIds: ["notation.ledger-lines.g2", "notation.same-pitch-clefs.g2"],
    implementations: [
      family("notation.transpose.octave", "calculate"),
      family("notation.rewrite.octave.g3", "transcribe"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.performance.g3",
    stage: 3,
    sourceReferences: ["3.4/terms-and-signs"],
    strand: "terminology",
    objective: "Recognise stage-three performance terms and signs",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g2"],
    implementations: [
      family("terminology.terms.g3", "recognise"),
    ],
    status: "implemented",
  }),

  objective({
    id: "analysis.melody.g3",
    stage: 3,
    sourceReferences: ["3.5/music-in-context"],
    strand: "notation",
    objective: "Answer questions on a melody using stage-three keys, metres and intervals",
    requiredTaskForms: ["analyse"],
    prerequisiteIds: ["analysis.melody.g2", "intervals.quality.g3"],
    implementations: [family("analysis.extract.g3", "analyse")],
    status: "implemented",
  }),
  objective({
    id: "keys.scale-degree-functions.g4",
    stage: 4,
    sourceReferences: ["4.3/technical-names"],
    strand: "keys",
    objective: "Name diatonic scale-degree functions",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.minor-scale-forms.g3"],
    implementations: [family("keys.scale-degree.names", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "intervals.quality.g4",
    stage: 4,
    sourceReferences: ["4.3/intervals-within-octave"],
    strand: "intervals",
    objective: "Identify and construct intervals within an octave",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["intervals.quality.g3"],
    implementations: [
      family("intervals.quality.identify.g4", "calculate"),
      family("intervals.quality.construct.g4", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.signatures.g4",
    stage: 4,
    sourceReferences: ["4.3/key-signatures"],
    strand: "keys",
    objective: "Recognise and write stage-four key signatures",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["keys.signatures.g3"],
    implementations: [
      family("keys.signature.g4", "recognise"),
      family("keys.signature.construct.g4", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.written-scales.g4",
    stage: 4,
    sourceReferences: ["4.3/key-signatures", "4.3/technical-names"],
    strand: "keys",
    objective: "Recognise, correct and complete written scales in the stage's keys",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.written-scales.g3", "keys.signatures.g4"],
    implementations: [family("keys.scale.check.g4", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "notation.alto-clef.g4",
    stage: 4,
    sourceReferences: ["4.2/alto-clef"],
    strand: "notation",
    objective: "Read and place notes in the alto clef",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["notation.staff-pitch.g1"],
    implementations: [
      family("notation.clef.alto", "recognise"),
      family("notation.note.construct.alto", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.clef-transposition.g4",
    stage: 4,
    sourceReferences: ["4.2/same-pitch-different-clefs", "4.2/octave-transposition-alto"],
    strand: "notation",
    objective: "Rewrite pitches between treble, bass, and alto clefs",
    requiredTaskForms: ["transcribe"],
    prerequisiteIds: ["notation.octave-transposition.g3", "notation.alto-clef.g4"],
    implementations: [
      family("notation.rewrite.clef.g4", "transcribe"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.enharmonics.g4",
    stage: 4,
    sourceReferences: ["4.2/double-accidentals", "4.2/cancelling-double-accidentals", "4.2/enharmonic-equivalents"],
    strand: "notation",
    objective: "Resolve, write, and cancel double accidentals and enharmonic spellings",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["notation.accidentals.g1"],
    implementations: [
      family("notation.enharmonic.double-accidentals", "calculate"),
      family("notation.enharmonic.construct", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.extended-values.g4",
    stage: 4,
    sourceReferences: ["4.1/breve", "4.1/double-dots"],
    strand: "rhythm",
    objective: "Relate breve and double-dotted values",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["rhythm.demisemiquavers.g3"],
    implementations: [
      family("rhythm.note-values.breve", "calculate"),
      family("rhythm.note-values.double-dotted", "calculate"),
      family("rhythm.note-values.construct.g4", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.duplets.g4",
    stage: 4,
    sourceReferences: ["4.1/duplets"],
    strand: "rhythm",
    objective: "Recognise and construct duplet groups",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["rhythm.triplets.g2", "rhythm.compound-metre.g3"],
    implementations: [
      family("rhythm.tuplet.duplet", "recognise"),
      family("rhythm.tuplet.construct.duplet", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.metre.g4",
    stage: 4,
    sourceReferences: ["4.1/all-simple-and-compound-metres", "4.1/grouping"],
    strand: "rhythm",
    objective: "Interpret and group simple and compound metres",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["rhythm.compound-metre.g3"],
    implementations: [
      family("rhythm.metre.simple-compound.g4", "recognise"),
      family("rhythm.barlines.g4", "construct"),
      family("rhythm.beaming.g4", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "harmony.primary-triads.g4",
    stage: 4,
    sourceReferences: ["4.4/primary-triads", "4.4/primary-chords"],
    strand: "harmony",
    objective: "Identify and construct triads and chords on the primary degrees",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["harmony.tonic-triads.g2", "keys.scale-degree-functions.g4"],
    implementations: [
      family("harmony.primary-triads.function", "recognise"),
      family("harmony.primary-triads.construct", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.ornaments.g4",
    stage: 4,
    sourceReferences: ["4.5/ornaments"],
    strand: "terminology",
    objective: "Recognise ornament signs",
    requiredTaskForms: ["recognise"],
    implementations: [family("terminology.ornaments.sound", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "keys.chromatic-scale.g4",
    stage: 4,
    sourceReferences: ["4.3/chromatic-scale"],
    strand: "keys",
    objective: "Recognise and construct chromatic-scale spellings",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["notation.enharmonics.g4", "keys.signatures.g3"],
    implementations: [
      family("keys.scale.chromatic", "recognise"),
      family("keys.scale.chromatic.construct", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.instruments.g4",
    stage: 4,
    sourceReferences: ["4.5/orchestral-instruments"],
    strand: "terminology",
    objective: "Answer introductory orchestral-instrument questions",
    requiredTaskForms: ["recognise"],
    implementations: [
      family("terminology.instruments.passage", "recognise"),
      family("terminology.instruments.percussion", "recognise"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.performance.g4",
    stage: 4,
    sourceReferences: ["4.5/terms-and-signs"],
    strand: "terminology",
    objective: "Recognise stage-four performance terms and signs",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g3"],
    implementations: [
      family("terminology.terms.g4", "recognise"),
      family("terminology.signs.g4", "recognise"),
    ],
    status: "implemented",
  }),

  objective({
    id: "analysis.passage.g4",
    stage: 4,
    sourceReferences: ["4.5/orchestral-instruments"],
    strand: "notation",
    objective: "Answer questions on a melody or a passage for an orchestral instrument",
    requiredTaskForms: ["analyse"],
    prerequisiteIds: ["analysis.melody.g3", "terminology.instruments.g4", "terminology.ornaments.g4"],
    implementations: [family("analysis.extract.g4", "analyse")],
    status: "implemented",
  }),
  objective({
    id: "keys.identification.g5",
    stage: 5,
    sourceReferences: ["5.3/key-signatures"],
    strand: "keys",
    objective: "Identify and write stage-five keys",
    requiredTaskForms: ["recognise", "construct"],
    prerequisiteIds: ["keys.signatures.g4"],
    implementations: [
      family("keys.identify.g5", "recognise"),
      family("keys.signature.construct.g5", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "keys.written-scales.g5",
    stage: 5,
    sourceReferences: ["5.3/key-signatures"],
    strand: "keys",
    objective: "Recognise, correct and complete written scales in the stage's keys",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["keys.written-scales.g4", "keys.identification.g5"],
    implementations: [family("keys.scale.check.g5", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "intervals.complete.g5",
    stage: 5,
    sourceReferences: ["5.3/simple-and-compound-intervals"],
    strand: "intervals",
    objective: "Calculate, invert, and construct simple and compound intervals",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["intervals.quality.g4"],
    implementations: [
      family("intervals.quality.g5", "calculate"),
      family("intervals.inversion", "calculate"),
      family("intervals.compound", "calculate"),
      family("intervals.construct.g5", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "harmony.triad-inversions.g5",
    stage: 5,
    sourceReferences: ["5.4/chord-inversions"],
    strand: "harmony",
    objective: "Identify and construct primary triads in inversion",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["harmony.primary-triads.g4", "intervals.quality.g4"],
    implementations: [
      family("harmony.chord.function-inversion", "calculate"),
      family("harmony.chord.construct-inversion", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "harmony.cadences.g5",
    stage: 5,
    sourceReferences: ["5.4/cadences", "5.4/cadence-chord-choice"],
    strand: "harmony",
    objective: "Identify cadences and choose chords at cadence points",
    requiredTaskForms: ["recognise", "calculate"],
    prerequisiteIds: ["harmony.primary-triads.g4"],
    implementations: [
      family("harmony.cadence.identify", "recognise"),
      family("harmony.cadence.choose-chords", "calculate"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.ornaments.g5",
    stage: 5,
    sourceReferences: ["5.5/ornament-signs"],
    strand: "terminology",
    objective: "Match written ornaments to signs",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.ornaments.g4"],
    implementations: [family("terminology.ornaments.sign", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "notation.four-clefs.g5",
    stage: 5,
    sourceReferences: ["5.2/tenor-clef", "5.2/four-clefs", "5.2/octave-transposition-any-clef"],
    strand: "notation",
    objective: "Read and rewrite notation across four clefs",
    requiredTaskForms: ["recognise", "transcribe"],
    prerequisiteIds: ["notation.clef-transposition.g4"],
    implementations: [
      family("notation.clefs.four", "recognise"),
      family("notation.clefs.octave-rewrite", "recognise"),
      family("notation.rewrite.clef.g5", "transcribe"),
    ],
    status: "implemented",
  }),
  objective({
    id: "notation.transposition.g5",
    stage: 5,
    sourceReferences: ["5.2/instrument-transposition"],
    strand: "notation",
    objective: "Calculate and write melodic and instrumental transpositions",
    requiredTaskForms: ["calculate", "transcribe"],
    prerequisiteIds: ["notation.octave-transposition.g3", "intervals.quality.g4"],
    implementations: [
      family("notation.transpose.instrument", "calculate"),
      family("notation.transpose.interval", "calculate"),
      family("notation.transpose.melody", "transcribe"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.performance.g5",
    stage: 5,
    sourceReferences: ["5.5/terms-and-signs"],
    strand: "terminology",
    objective: "Recognise stage-five performance terms and signs",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g4"],
    implementations: [
      family("terminology.terms.g5", "recognise"),
      family("terminology.signs.g5", "recognise"),
    ],
    status: "implemented",
  }),
  objective({
    id: "terminology.instruments-voices.g5",
    stage: 5,
    sourceReferences: ["5.5/voices-and-instruments", "5.5/instrument-clefs-and-sound"],
    strand: "terminology",
    objective: "Classify instruments and voices, their clefs and sound production",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.instruments.g4"],
    implementations: [family("terminology.instruments-voices", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "rhythm.irregular-metre.g5",
    stage: 5,
    sourceReferences: ["5.1/irregular-time-signatures", "5.1/grouping"],
    strand: "rhythm",
    objective: "Interpret and group irregular metres",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["rhythm.metre.g4"],
    implementations: [
      family("rhythm.metre.irregular", "calculate"),
      family("rhythm.barlines.g5", "construct"),
      family("rhythm.beaming.g5", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "rhythm.irregular-divisions.g5",
    stage: 5,
    sourceReferences: ["5.1/irregular-divisions"],
    strand: "rhythm",
    objective: "Interpret and write irregular divisions of simple time values",
    requiredTaskForms: ["calculate", "construct"],
    prerequisiteIds: ["rhythm.metre.g4"],
    implementations: [
      family("rhythm.tuplet.irregular", "calculate"),
      family("rhythm.tuplet.construct.irregular", "construct"),
    ],
    status: "implemented",
  }),
  objective({
    id: "analysis.passage.g5",
    stage: 5,
    sourceReferences: ["5.5/general-observation"],
    strand: "notation",
    objective: "Apply theory to observation questions on a piano piece or instrumental passage",
    requiredTaskForms: ["analyse"],
    prerequisiteIds: ["analysis.passage.g4", "terminology.instruments-voices.g5"],
    implementations: [family("analysis.extract.g5", "analyse")],
    status: "implemented",
  }),

  objective({
    id: "harmony.figured-bass.g6",
    stage: 6,
    sourceReferences: ["6.1/triads-any-degree", "6.1/figuring"],
    strand: "harmony",
    objective: "Decode triad and dominant-seventh figures",
    requiredTaskForms: ["calculate"],
    prerequisiteIds: ["harmony.triad-inversions.g5"],
    implementations: [
      family("harmony.figured-bass.positions", "calculate"),
      family("harmony.dominant-seventh.positions", "calculate"),
    ],
    status: "implemented",
  }),
  objective({
    id: "harmony.seventh-chords.g6",
    stage: 6,
    sourceReferences: ["6.1/dominant-seventh-inversions", "6.1/supertonic-seventh"],
    strand: "harmony",
    objective: "Identify dominant and supertonic seventh chords",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["harmony.triad-inversions.g5"],
    implementations: [
      family("harmony.dominant-seventh.identify", "recognise"),
      family("harmony.supertonic-seventh.identify", "recognise"),
    ],
    status: "implemented",
  }),
  objective({
    id: "harmony.non-chord-notes.g6",
    stage: 6,
    sourceReferences: ["6.1/melodic-decoration"],
    strand: "harmony",
    objective: "Identify melodic decoration",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["harmony.cadences.g5"],
    implementations: [family("harmony.non-chord-notes", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "harmony.modulation.g6",
    stage: 6,
    sourceReferences: ["6.1/modulation"],
    strand: "harmony",
    objective: "Analyse closely related modulations",
    requiredTaskForms: ["calculate"],
    prerequisiteIds: ["keys.identification.g5", "harmony.cadences.g5"],
    implementations: [family("harmony.modulation.principles", "calculate")],
    status: "implemented",
  }),
  objective({
    id: "harmony.realisation.g6",
    stage: 6,
    sourceReferences: ["6.1/cadences", "6.2/four-part-chords-over-bass", "6.3/melody-harmonisation"],
    strand: "harmony",
    objective: "Realise harmony from a supplied bass or melody",
    requiredTaskForms: ["construct", "analyse"],
    prerequisiteIds: ["harmony.figured-bass.g6", "harmony.seventh-chords.g6", "harmony.non-chord-notes.g6"],
    status: "open",
    trackingIssue: 80,
  }),
  objective({
    id: "composition.melody.g6",
    stage: 6,
    sourceReferences: ["6.4/melody-composition"],
    strand: "harmony",
    objective: "Continue a melody with a planned modulation",
    requiredTaskForms: ["construct", "describe"],
    prerequisiteIds: ["harmony.modulation.g6", "harmony.non-chord-notes.g6"],
    status: "open",
    trackingIssue: 81,
  }),
  objective({
    id: "terminology.performance.g6",
    stage: 6,
    sourceReferences: ["6.5/terms"],
    strand: "terminology",
    objective: "Recognise stage-six performance terms",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g5"],
    implementations: [family("terminology.terms.g6", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "analysis.score.g6",
    stage: 6,
    sourceReferences: ["6.1/ornamentation", "6.5/score-questions"],
    strand: "harmony",
    objective: "Answer questions on a score extract, including ornament realisation and phrase structure",
    requiredTaskForms: ["analyse", "describe"],
    prerequisiteIds: ["analysis.passage.g5", "harmony.figured-bass.g6", "harmony.non-chord-notes.g6"],
    status: "open",
    trackingIssue: 81,
  }),

  objective({
    id: "harmony.chromatic-chords.g7",
    stage: 7,
    sourceReferences: ["7.1/neapolitan-and-diminished-seventh"],
    strand: "harmony",
    objective: "Identify diminished seventh and Neapolitan sixth chords",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["harmony.seventh-chords.g6"],
    implementations: [family("harmony.chromatic-chords.g7", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "harmony.secondary-sevenths.g7",
    stage: 7,
    sourceReferences: ["7.1/secondary-sevenths"],
    strand: "harmony",
    objective: "Analyse secondary seventh chords and inversions",
    requiredTaskForms: ["calculate"],
    prerequisiteIds: ["harmony.seventh-chords.g6"],
    implementations: [family("harmony.secondary-sevenths", "calculate")],
    status: "implemented",
  }),
  objective({
    id: "harmony.figured-bass.g7",
    stage: 7,
    sourceReferences: ["7.1/period-figuring"],
    strand: "harmony",
    objective: "Decode suspensions and advanced figured bass",
    requiredTaskForms: ["calculate"],
    prerequisiteIds: ["harmony.figured-bass.g6"],
    implementations: [
      family("harmony.figured-bass.suspensions", "calculate"),
      family("harmony.figured-bass.g7", "calculate"),
    ],
    status: "implemented",
  }),
  objective({
    id: "composition.harmony-melody.g7",
    stage: 7,
    sourceReferences: ["7.2/figuring-a-bass", "7.3/suspensions-and-decoration", "7.4/solo-continuation"],
    strand: "harmony",
    objective: "Write decorated harmony and continue a solo line",
    requiredTaskForms: ["construct", "analyse", "describe"],
    prerequisiteIds: ["harmony.realisation.g6", "composition.melody.g6", "harmony.figured-bass.g7"],
    status: "open",
    trackingIssue: 81,
  }),
  objective({
    id: "terminology.performance.g7",
    stage: 7,
    sourceReferences: ["7.5/terms"],
    strand: "terminology",
    objective: "Recognise stage-seven performance terms",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g6"],
    implementations: [family("terminology.terms.g7", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "analysis.score.g7",
    stage: 7,
    sourceReferences: ["7.5/score-questions"],
    strand: "harmony",
    objective: "Answer questions on a score extract using stage-seven harmony",
    requiredTaskForms: ["analyse", "describe"],
    prerequisiteIds: ["analysis.score.g6", "harmony.secondary-sevenths.g7", "harmony.chromatic-chords.g7"],
    status: "open",
    trackingIssue: 81,
  }),

  objective({
    id: "harmony.augmented-sixths.g8",
    stage: 8,
    sourceReferences: ["8.1/all-chords"],
    strand: "harmony",
    objective: "Identify augmented sixth chords",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["harmony.chromatic-chords.g7"],
    implementations: [family("harmony.augmented-sixths", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "harmony.secondary-dominants.g8",
    stage: 8,
    sourceReferences: ["8.1/all-chords"],
    strand: "harmony",
    objective: "Analyse secondary dominants",
    requiredTaskForms: ["calculate"],
    prerequisiteIds: ["harmony.secondary-sevenths.g7"],
    implementations: [family("harmony.secondary-dominants", "calculate")],
    status: "implemented",
  }),
  objective({
    id: "composition.stylistic-continuation.g8",
    stage: 8,
    sourceReferences: ["8.2/trio-sonata-continuation", "8.3/keyboard-outline", "8.4/melody-continuation"],
    strand: "harmony",
    objective: "Continue a texture or a melody in a stated style",
    requiredTaskForms: ["construct", "analyse", "describe"],
    prerequisiteIds: ["composition.harmony-melody.g7", "harmony.augmented-sixths.g8", "harmony.secondary-dominants.g8"],
    status: "open",
    trackingIssue: 81,
  }),
  objective({
    id: "terminology.performance.g8",
    stage: 8,
    sourceReferences: ["8.5/terms"],
    strand: "terminology",
    objective: "Recognise stage-eight performance terms",
    requiredTaskForms: ["recognise"],
    prerequisiteIds: ["terminology.performance.g7"],
    implementations: [family("terminology.terms.g8", "recognise")],
    status: "implemented",
  }),
  objective({
    id: "analysis.score.g8",
    stage: 8,
    sourceReferences: ["8.5/score-questions"],
    strand: "harmony",
    objective: "Analyse harmony, modulation, texture, and form in a score",
    requiredTaskForms: ["analyse", "describe"],
    prerequisiteIds: ["analysis.score.g7", "harmony.augmented-sixths.g8", "harmony.secondary-dominants.g8"],
    status: "open",
    trackingIssue: 81,
  }),
]);

const OPEN_ENDED_ALLOWLIST = Object.freeze([
  "harmony.realisation.g6",
  "composition.melody.g6",
  "analysis.score.g6",
  "composition.harmony-melody.g7",
  "analysis.score.g7",
  "composition.stylistic-continuation.g8",
  "analysis.score.g8",
]);

// Question families drilled beyond their stage's scope. They map to no
// objective, so they never count toward the level estimate.
const ENRICHMENT_FAMILIES = Object.freeze([
  "harmony.dominant-seventh.construct",
  "harmony.cadence.interrupted",
]);

// What written theory may draw on at each stage. Each list is cumulative (it
// repeats everything the stage before allowed) and a fact a stage leaves out
// is the previous stage's. `added` holds what is new at that stage, in the
// same order. Order is part of the data: generators draw from these lists by
// index with a seeded rng, so reordering one changes the questions it gives.
// From stage 6 any major or minor key may be set, which adds the seven
// sharp and seven flat keys, and harmony takes chords on any degree and the
// interrupted cadence. Every other fact beyond stage 5 is assumed knowledge
// rather than new material, so stages 6-8 keep stage 5's.
//
// Intervals are named by number and quality; stages 1 and 2 name the number
// only, so they draw on `intervalNumbers` and have no named intervals.
// Chords are Roman numerals by degree, whatever the chord's quality in the
// key, and `inversions` uses the a/b/c letters. `cadenceKeys` are the keys a
// cadence question may be set in; `transposingKeys` the instrument keys a
// transposition may be for.
const WRITTEN_FACTS = ["majorKeys", "minorKeys", "minorScaleForms", "timeSignatures", "clefs", "noteValues", "rests", "tuplets",
  "intervalNumbers", "intervals", "chords", "inversions", "cadences", "cadenceKeys", "transposingKeys"];

function writtenScope(stages) {
  const scope = {};
  let previous = Object.fromEntries(WRITTEN_FACTS.map((fact) => [fact, []]));
  Object.keys(stages).map(Number).sort((a, b) => a - b).forEach((stage) => {
    /** @type {Record<string, any[]>} */
    const facts = {};
    const added = {};
    WRITTEN_FACTS.forEach((fact) => {
      facts[fact] = Object.freeze((stages[stage][fact] || previous[fact]).slice());
      added[fact] = Object.freeze(facts[fact].filter((item) => !previous[fact].includes(item)));
    });
    scope[stage] = Object.freeze({ ...facts, added: Object.freeze(added) });
    previous = facts;
  });
  return Object.freeze(scope);
}

const VALUES_G1 = ["semibreve", "minim", "crotchet", "quaver", "semiquaver", "dotted minim", "dotted crotchet", "dotted quaver"];
const VALUES_G2 = [...VALUES_G1, "dotted semibreve"];
const VALUES_G3 = [...VALUES_G2, "demisemiquaver", "dotted semiquaver"];
const VALUES_G4 = [...VALUES_G3, "breve",
  "double-dotted semibreve", "double-dotted minim", "double-dotted crotchet", "double-dotted quaver"];
const RESTS_G1 = ["semibreve rest", "minim rest", "crotchet rest", "quaver rest", "semiquaver rest"];
const RESTS_G2 = [...RESTS_G1, "dotted crotchet rest", "dotted quaver rest"];
const RESTS_G3 = [...RESTS_G2, "demisemiquaver rest", "dotted semiquaver rest"];
const RESTS_G4 = [...RESTS_G3, "breve rest", "dotted minim rest"];

const INTERVALS_G3 = ["major 2nd", "minor 3rd", "major 3rd", "perfect 4th", "perfect 5th",
  "minor 6th", "major 6th", "minor 7th", "major 7th", "perfect octave"];
const INTERVALS_G4 = [...INTERVALS_G3, "minor 2nd", "augmented 2nd", "diminished 4th", "augmented 4th",
  "diminished 5th", "augmented 5th", "diminished 7th"];
const SIMPLE_G5 = [...INTERVALS_G4, "diminished 3rd", "augmented 3rd", "diminished 6th", "augmented 6th",
  "augmented 7th", "diminished octave", "augmented octave"];
// An octave above a simple interval, same quality: a major 2nd gives a major 9th.
const compound = (name) => {
  const [quality, number] = name.split(" ");
  return `${quality} ${number === "octave" ? 15 : parseInt(number, 10) + 7}th`;
};
const INTERVALS_G5 = [...SIMPLE_G5, ...SIMPLE_G5.map(compound)];
const G6_MAJORS = ["C", "G", "D", "A", "E", "B", "F#", "C#", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"];

const WRITTEN_SCOPE = writtenScope({
  1: {
    majorKeys: ["C", "G", "D", "F"],
    minorKeys: [],
    minorScaleForms: [],
    timeSignatures: ["2/4", "3/4", "4/4"],
    clefs: ["treble", "bass"],
    noteValues: VALUES_G1,
    rests: RESTS_G1,
    tuplets: [],
    intervalNumbers: ["2nd", "3rd", "4th", "5th", "6th", "7th", "octave"],
    intervals: [],
    chords: ["I"],
    inversions: ["a"],
    cadences: [],
    cadenceKeys: [],
    transposingKeys: [],
  },
  2: {
    majorKeys: ["C", "G", "D", "A", "F", "Bb", "Eb"],
    minorKeys: ["A", "E", "D"],
    minorScaleForms: ["harmonicMinor"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8"],
    noteValues: VALUES_G2,
    rests: RESTS_G2,
    tuplets: ["triplet"],
  },
  3: {
    // To four sharps or flats.
    majorKeys: ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"],
    minorKeys: ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"],
    minorScaleForms: ["harmonicMinor", "melodicMinor"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8"],
    noteValues: VALUES_G3,
    rests: RESTS_G3,
    intervals: INTERVALS_G3,
  },
  4: {
    // To five sharps or flats.
    majorKeys: ["C", "G", "D", "A", "E", "B", "F", "Bb", "Eb", "Ab", "Db"],
    minorKeys: ["A", "E", "B", "F#", "C#", "G#", "D", "G", "C", "F", "Bb"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8",
      "6/4", "9/4", "4/8", "6/16", "9/16", "12/16"],
    clefs: ["treble", "alto", "bass"],
    noteValues: VALUES_G4,
    rests: RESTS_G4,
    tuplets: ["triplet", "duplet"],
    intervals: INTERVALS_G4,
    chords: ["I", "IV", "V"],
  },
  5: {
    // To six sharps or flats.
    majorKeys: ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db", "Gb"],
    minorKeys: ["A", "E", "B", "F#", "C#", "G#", "D#", "D", "G", "C", "F", "Bb", "Eb"],
    timeSignatures: ["2/4", "3/4", "4/4", "2/2", "3/2", "4/2", "3/8", "6/8", "9/8", "12/8",
      "6/4", "9/4", "4/8", "6/16", "9/16", "12/16", "5/4", "7/8", "5/8", "7/4"],
    clefs: ["treble", "alto", "tenor", "bass"],
    tuplets: ["triplet", "duplet", "quintuplet", "sextuplet"],
    intervals: INTERVALS_G5,
    chords: ["I", "II", "IV", "V"],
    inversions: ["a", "b", "c"],
    cadences: ["perfect", "plagal", "imperfect"],
    cadenceKeys: ["C", "G", "D", "F"],
    transposingKeys: ["Bb", "A", "F"],
  },
  6: {
    majorKeys: G6_MAJORS,
    minorKeys: ["A", "E", "B", "F#", "C#", "G#", "D#", "A#", "D", "G", "C", "F", "Bb", "Eb", "Ab"],
    chords: ["I", "II", "III", "IV", "V", "VI", "VII"],
    cadences: ["perfect", "plagal", "imperfect", "interrupted"],
    cadenceKeys: G6_MAJORS,
  },
  7: {},
  8: {},
});

// Practical listening tasks, from the aural-test requirements shared by every
// instrument's practical syllabus, 2027-2028 edition. `test` is
// "grade/letter". Optional `params`:
//   phrases   number of echo phrases sung in one task
//   notes     number of notes in a sung sequence
//   maxRange  widest span, in semitones, of any sung line
//   metres    the clap-back or sight-singing metres, all of which must occur
//   modes     the key modes, all of which must occur
//   maxAccidentals  most sharps or flats in the key
//   startsOnTonic / endsOnTonic  the first sung line begins / ends on the tonic
//   maxInterval  widest step, in semitones, between adjacent sung notes
//   risingFourthToTonic  also allows a rising perfect 4th onto the tonic
//   answers   the permitted answers, all of which must occur; each choice is
//             compared lower-cased, without markup, parentheses or a leading
//             "modulates to the"
//   chords    the chord symbols an answer may name, compared case-insensitively
const DYNAMICS_G1_3 = ["loud", "quiet", "sudden", "gradual"];
const DYNAMICS = ["loud", "quiet", "getting louder", "getting quieter", "sudden", "gradual"];
const ARTICULATION = ["smooth", "detached"];
const TEMPO = ["getting faster", "getting slower", "staying the same"];
const TONALITY = ["major", "minor"];
const TWO_THREE = ["2", "3"];
const TWO_THREE_FOUR = ["2", "3", "4"];
const SIMPLE_CLAP = ["2/4", "3/4", "4/4"];
const OCTAVE = 12;
const MAJOR = ["major"];
const MAJOR_FROM_TONIC = { modes: MAJOR, startsOnTonic: true };
const THIRD = 4;

function listening(id, test, params = {}) {
  return Object.freeze({ id, grade: Number(test.split("/")[0]), test, params: Object.freeze(params) });
}

const LISTENING = Object.freeze([
  listening("aural-rhythm.pulse.perform.g0", "0/A"),
  listening("aural-rhythm.echo.perform.g0", "0/B"),
  listening("aural-pitch.echo.perform.g0", "0/C", { phrases: 2, maxRange: 4, ...MAJOR_FROM_TONIC }),
  listening("aural-features.identify.g0", "0/D", { answers: ["loud", "quiet", "smooth", "detached"] }),

  listening("aural-rhythm.pulse.perform.g1", "1/A"),
  listening("aural-rhythm.metre.identify.g1", "1/A", { answers: TWO_THREE }),
  listening("aural-pitch.echo.perform.g1", "1/B", { phrases: 3, maxRange: 4, ...MAJOR_FROM_TONIC }),
  listening("aural-pitch.change-location.g1", "1/C", { answers: ["at the beginning", "at the end"] }),
  listening("aural-features.dynamics.g1", "1/D", { answers: DYNAMICS_G1_3 }),
  listening("aural-features.articulation.g1", "1/D", { answers: ARTICULATION }),

  listening("aural-rhythm.pulse.perform.g2", "2/A"),
  listening("aural-rhythm.metre.identify.g2", "2/A", { answers: TWO_THREE }),
  listening("aural-pitch.echo.perform.g2", "2/B", { phrases: 3, maxRange: 7, ...MAJOR_FROM_TONIC }),
  listening("aural-pitch.change-type.g2", "2/C", { answers: ["a pitch change", "a rhythm change"] }),
  listening("aural-features.dynamics.g2", "2/D", { answers: DYNAMICS_G1_3 }),
  listening("aural-features.articulation.g2", "2/D", { answers: ARTICULATION }),
  listening("aural-features.tempo.g2", "2/D", { answers: TEMPO }),

  listening("aural-rhythm.pulse.perform.g3", "3/A"),
  listening("aural-rhythm.metre.identify.g3", "3/A", { answers: TWO_THREE_FOUR }),
  listening("aural-pitch.echo.perform.g3", "3/B", { phrases: 3, maxRange: OCTAVE, modes: TONALITY }),
  listening("aural-pitch.change-type.g3", "3/C", { answers: ["a pitch change", "a rhythm change"] }),
  listening("aural-features.dynamics.g3", "3/D", { answers: DYNAMICS_G1_3 }),
  listening("aural-features.articulation.g3", "3/D", { answers: ARTICULATION }),
  listening("aural-features.tempo.g3", "3/D", { answers: TEMPO }),
  listening("aural-features.tonality.g3", "3/D", { answers: TONALITY }),

  listening("aural-pitch.memory.perform.g4", "4/A", { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 }),
  listening("aural-pitch.sight-sing.perform.g4", "4/B", { notes: 5, maxRange: 7, ...MAJOR_FROM_TONIC, maxAccidentals: 1,
    endsOnTonic: true, maxInterval: THIRD }),
  listening("aural-features.dynamics.g4", "4/C", { answers: DYNAMICS }),
  listening("aural-features.articulation.g4", "4/C", { answers: ARTICULATION }),
  listening("aural-features.tempo.g4", "4/C", { answers: TEMPO }),
  listening("aural-features.tonality.g4", "4/C", { answers: TONALITY }),
  listening("aural-features.character.g4", "4/C"),
  listening("aural-rhythm.clap-metre.perform.g4", "4/C", { metres: SIMPLE_CLAP }),
  listening("aural-rhythm.metre.identify.g4", "4/C", { answers: TWO_THREE_FOUR }),

  listening("aural-pitch.memory.perform.g5", "5/A", { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3 }),
  listening("aural-pitch.sight-sing.perform.g5", "5/B", { notes: 6, maxRange: OCTAVE, ...MAJOR_FROM_TONIC, maxAccidentals: 2,
    endsOnTonic: true, maxInterval: THIRD, risingFourthToTonic: true }),
  listening("aural-features.dynamics.g5", "5/C", { answers: DYNAMICS }),
  listening("aural-features.articulation.g5", "5/C", { answers: ARTICULATION }),
  listening("aural-features.tempo.g5", "5/C", { answers: TEMPO }),
  listening("aural-features.tonality.g5", "5/C", { answers: TONALITY }),
  listening("aural-features.character.g5", "5/C"),
  listening("aural-features.style-devices.g5", "5/C"),
  listening("aural-rhythm.clap-metre.perform.g5", "5/C", { metres: SIMPLE_CLAP }),
  listening("aural-rhythm.metre.identify.g5", "5/C", { answers: TWO_THREE_FOUR }),

  listening("aural-pitch.echo-upper.perform.g6", "6/A", { maxRange: OCTAVE }),
  listening("aural-pitch.sight-sing.perform.g6", "6/B", { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 3, metres: SIMPLE_CLAP }),
  listening("aural-harmony.cadence.identify.g6", "6/C", { answers: ["perfect cadence", "imperfect cadence"] }),
  listening("aural-features.texture.g6", "6/D"),
  listening("aural-features.structure.g6", "6/D"),
  listening("aural-features.dynamics.g6", "6/D", { answers: DYNAMICS }),
  listening("aural-features.articulation.g6", "6/D", { answers: ARTICULATION }),
  listening("aural-features.tempo.g6", "6/D", { answers: TEMPO }),
  listening("aural-features.tonality.g6", "6/D", { answers: TONALITY }),
  listening("aural-features.character.g6", "6/D"),
  listening("aural-features.style-devices.g6", "6/D"),
  listening("aural-rhythm.clap-metre.perform.g6", "6/D", { metres: SIMPLE_CLAP }),
  listening("aural-rhythm.metre.identify.g6", "6/D", { answers: TWO_THREE_FOUR }),

  listening("aural-pitch.echo-lower.perform.g7", "7/A", { maxRange: OCTAVE }),
  listening("aural-pitch.sight-sing-upper.perform.g7", "7/B", { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 4, metres: SIMPLE_CLAP }),
  listening("aural-harmony.cadence.identify.g7", "7/C", { answers: ["perfect cadence", "imperfect cadence", "interrupted cadence"] }),
  listening("aural-harmony.cadence-chords.g7", "7/C", { chords: ["I", "IV", "V", "V7", "VI"] }),
  listening("aural-harmony.modulation.g7", "7/C", { answers: ["dominant", "subdominant", "relative minor"] }),
  listening("aural-features.texture.g7", "7/D"),
  listening("aural-features.structure.g7", "7/D"),
  listening("aural-features.dynamics.g7", "7/D", { answers: DYNAMICS }),
  listening("aural-features.articulation.g7", "7/D", { answers: ARTICULATION }),
  listening("aural-features.tempo.g7", "7/D", { answers: TEMPO }),
  listening("aural-features.tonality.g7", "7/D", { answers: TONALITY }),
  listening("aural-features.character.g7", "7/D"),
  listening("aural-features.style-devices.g7", "7/D"),
  listening("aural-rhythm.clap-metre.perform.g7", "7/D", { metres: [...SIMPLE_CLAP, "6/8"] }),
  listening("aural-rhythm.metre-six-eight.g7", "7/D", { answers: ["two time", "three time", "four time", "6/8 time"] }),

  listening("aural-pitch.echo-lowest.perform.g8", "8/A", { maxRange: OCTAVE }),
  listening("aural-harmony.cadence.identify.g8", "8/A", { answers: ["perfect cadence", "imperfect cadence", "interrupted cadence", "plagal cadence"] }),
  listening("aural-harmony.cadential-progression.g8", "8/A", { chords: ["Ia", "Ib", "Ic", "IIa", "IIb", "IVa", "Va", "Vb", "Vc", "V7a", "VIa"] }),
  listening("aural-pitch.sight-sing-lower.perform.g8", "8/B", { maxRange: OCTAVE, modes: TONALITY, maxAccidentals: 4, metres: SIMPLE_CLAP }),
  listening("aural-harmony.modulation.g8", "8/C", { answers: ["dominant", "subdominant", "relative minor", "relative major"] }),
  listening("aural-features.describe-multiple.g8", "8/D"),
]);

/** Whether a question family goes past what its grade asks for. */
const isEnrichment = (familyId) => ENRICHMENT_FAMILIES.includes(familyId);

const api = {
  TASK_FORMS,
  SPECIFICATION,
  MANIFEST,
  OPEN_ENDED_ALLOWLIST,
  ENRICHMENT_FAMILIES,
  isEnrichment,
  WRITTEN_FACTS,
  WRITTEN_SCOPE,
  LISTENING,
};

export default api;
