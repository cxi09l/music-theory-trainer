/* content/build-tasks.js - build-task (constructed-answer) authoring.
 *
 * A build task swaps the multiple-choice buttons for an interactive staff
 * (src/staff-editor.js): the learner nudges noteheads to construct the answer.
 * `choices`/`answer` are sentinels so core/validate.js keeps passing (the same
 * trick mic tasks use); the real grading is q.buildTask.target + spelling.
 */
import M from "../music.js";
import RM from "../rhythm-model.js";
import audio from "../audio.js";
import curriculum from "../core/curriculum-manifest.js";
import helpers from "./helpers.js";
import notationData from "./data/notation.js";

const { pick, pickAdded, staffBlock, aOrAn, cap, diatonicShift, keyName, notePair } = helpers;
const { READ_RANGES, ALTO_NOTES } = notationData;
const NOTE_POOLS = Object.assign({ alto: ALTO_NOTES }, READ_RANGES);
const SCOPE = curriculum.WRITTEN_SCOPE;

// Comfortable editable compass per clef (a little past the staff each way).
const EDITOR_RANGE = {
  treble: { minMidi: M.noteToMidi("A3"), maxMidi: M.noteToMidi("C6") },
  bass: { minMidi: M.noteToMidi("C2"), maxMidi: M.noteToMidi("E4") },
  alto: { minMidi: M.noteToMidi("B2"), maxMidi: M.noteToMidi("D5") },
  tenor: { minMidi: M.noteToMidi("G2"), maxMidi: M.noteToMidi("B4") },
};

// A start note `steps` away from `target`, flipped to stay inside `range`.
function seedNote(target, steps, range) {
  let s = diatonicShift(target, steps);
  if (range && !inRange(s, range)) {
    s = diatonicShift(target, -steps);
  }
  return s;
}

function inRange(n, range) {
  const midi = M.spelledToMidi(n);
  return midi >= range.minMidi && midi <= range.maxMidi;
}

// Seconds per crotchet: crotchet = 120 by default, never slower than crotchet = 60.
const PLAYBACK = { beatSec: 0.5, minTotalSec: 4, minNoteSec: 0.2, maxBeatSec: 1 };

function readableBeatSec(beats) {
  return paceFor(beats.reduce((t, b) => t + b, 0), Math.min(...beats));
}

// The same for music `total` beats long whose shortest note lasts `shortest`.
function paceFor(total, shortest) {
  const wanted = Math.max(PLAYBACK.beatSec, PLAYBACK.minTotalSec / total, PLAYBACK.minNoteSec / shortest);
  return Math.min(wanted, PLAYBACK.maxBeatSec);
}

// A question's audio for a written rhythm. `notes` defaults to the events' own
// pitches; give it to sound other pitches under the same rhythm.
function rhythmAudio(flat, { tuplets = [], notes = flat.events.map((e) => (e.rest ? null : e.note)) } = {}) {
  const beats = RM.spans({ events: flat.events, tuplets }).map(([a, b]) => (b - a) / RM.TICKS_PER_CROTCHET);
  const beatSec = readableBeatSec(beats);
  return () => audio.sequenceRhythm(notes, beats, beatSec);
}

// Plays a staff editor's getModel(): the learner's own rhythm.
function playModel(model) {
  rhythmAudio(model, { tuplets: model.tuplets, notes: model.events.map((e) => (e.rest ? null : e.notes[0])) })();
}

// The question around a build task. Everything in `spec` but the question's
// own fields goes to the task, and so on to the staff editor. A task with a
// `check` spec is graded by src/staff-check.js when submitted; one without
// is graded against `target`, and its `readBack(notes)` may say what a wrong
// answer actually is.
function buildQ(spec) {
  const { prompt, a11yText, explanation, audio: sound, meta, ...task } = spec;
  const clef = task.clef || "treble";
  return {
    prompt,
    a11yText,
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation,
    audio: sound,
    meta,
    buildTask: Object.assign({
      spelling: "exact",
      allowAccidentals: true,
      resizable: false,
      keySignature: null,
      answerText: task.target && task.target.map(M.spelledNoteName).join(" "),
      label: a11yText || prompt,
    }, task, { clef, range: task.range || EDITOR_RANGE[clef] || EDITOR_RANGE.treble }),
  };
}

// A rhythm build task: the learner edits a melody's rhythm (values, bar
// lines, beams or tuplets) and src/rhythm-model.js grades the result by
// `spec.check`.
function rhythmBuildQ(spec) {
  return buildQ(Object.assign({ allowAccidentals: false, piano: false, endBar: "final", barlines: [], beams: [], tuplets: [] }, spec));
}

// "Build the note X on the <clef> staff." Exact letter, any octave.
function buildNoteQuestion(rng, clef) {
  const c = clef || pick(rng, SCOPE[1].clefs);
  const [letter, octave] = pick(rng, NOTE_POOLS[c]);
  const target = [M.spelled(letter, 0, octave)];
  const start = [seedNote(target[0], pick(rng, [-3, -2, 2, 3]), EDITOR_RANGE[c])];
  return buildQ({
    clef: c,
    prompt: `Build the note <b>${letter}</b> on the <b>${c} clef</b>. Move the notehead up or down to its line or space.`,
    a11yText: `Build the note ${letter} on the ${c} clef by moving the notehead up or down.`,
    columns: [start],
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `<b>${letter}</b> sits here on the ${c} clef.` + staffBlock({ clef: c, notes: target, accidentals: "none" }),
    audio: () => audio.note(target[0]),
  });
}

const keyLabel = ({ key, mode }) => `${keyName(key)} ${mode}`;

// Every key in either list is equally likely.
function pickKeyAndMode(rng, majors, minors = []) {
  const minor = minors.length > 0 && rng.bool(minors.length / (majors.length + minors.length));
  const key = pick(rng, minor ? minors : majors);
  const mode = minor ? "minor" : "major";
  return { key, mode, label: keyLabel({ key, mode }) };
}

function pickScopeKey(rng, grade) {
  return pickKeyAndMode(rng, SCOPE[grade].majorKeys, SCOPE[grade].minorKeys);
}

// The chord degrees and inversions (0 root position, 1 first, 2 second) a
// grade sets, from its Roman numerals and a/b/c inversion letters.
function scopeChords(grade) {
  return {
    degrees: SCOPE[grade].chords.map(M.romanDegree),
    inversions: SCOPE[grade].inversions.map((letter) => "abc".indexOf(letter)),
  };
}

// One of a grade's `fact` list (its time signatures, say), weighted toward
// those the grade adds (see pickAdded). `keep` narrows the list to those a
// question can use.
function pickInScope(rng, grade, fact, keep = () => true) {
  return pickAdded(rng, SCOPE[grade][fact].filter(keep), SCOPE[grade].added[fact].filter(keep));
}

const keyEntries = ({ majorKeys, minorKeys }) => [
  ...majorKeys.map((key) => ({ key, mode: "major" })),
  ...minorKeys.map((key) => ({ key, mode: "minor" })),
];
const GRADE_KEYS = Object.fromEntries(Object.entries(SCOPE).map(([grade, scope]) => [grade, { all: keyEntries(scope), added: keyEntries(scope.added) }]));
/** A grade's keys as { key, mode }, majors first. */
const gradeKeys = (grade) => GRADE_KEYS[grade].all;

// A key of the grade, weighted toward the keys the grade adds (see pickAdded).
// `keep` narrows both lists to the keys a question can use.
function pickGradeKey(rng, grade, keep = () => true) {
  const { all, added } = GRADE_KEYS[grade];
  const { key, mode } = pickAdded(rng, all.filter(keep), added.filter(keep));
  return { key, mode, label: keyLabel({ key, mode }) };
}

const pickGradeMinor = (rng, grade) => pickGradeKey(rng, grade, ({ mode }) => mode === "minor").key;

// "Build the tonic triad of <key> major" - three notes, any octave/voicing,
// spelt correctly (a set: root, 3rd, 5th). Only the root's letter is given:
// pre-placing all three would start many keys already solved.
function buildTonicTriadQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const target = M.triad(key, mode, 1);
  return buildQ({
    prompt: `Build the <b>tonic triad</b> of <b>${label}</b> - the key note with a 3rd and a 5th stacked above it. The key note's letter is given: press <b>+</b> to stack each 3rd, then add any sharps or flats.`,
    a11yText: `Build the tonic triad of ${label}. The key note's letter is given without an accidental; press plus to stack each third above it, then add any sharps or flats with Shift and the arrows.`,
    columns: [[diatonicShift(target[0], 0)]],
    resizable: true,
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `The tonic triad of ${label} is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
    audio: () => audio.chord(target),
  });
}

// The scale forms a key's notes are drawn from, labelled for explanations.
// Intervals in a minor key use the harmonic or melodic form, whose
// descending form is the natural minor.
const KEY_FORMS = {
  major: [["major", "major"]],
  minor: [["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic minor (ascending)"], ["naturalMinor", "natural minor"]],
};
// Up to Grade 3 intervals are named above the key note.
function intervalAboveTonic(rng, grade) {
  const { key, mode } = pickGradeKey(rng, grade);
  const sc = M.scale(key, pick(rng, KEY_FORMS[mode])[0]);
  return { key, mode, low: sc[0], high: pick(rng, sc.slice(1)) };
}

// "Write the note a <quality> <number> above <tonic>" - tonic fixed, top
// editable, spelt exactly (so E, not Fb, for a major 3rd above C).
function buildIntervalAboveQuestion(rng, grade) {
  const { key, mode, low, high } = intervalAboveTonic(rng, grade);
  const q = buildIntervalQ(rng, low, high, keyLabel({ key, mode }));
  return Object.assign(q, { meta: { ...q.meta, key, mode } });
}
// Grades 1-2 name intervals above the key note by number alone, so the key
// decides the note's sharp or flat.
function buildNumberIntervalQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const clef = pick(rng, SCOPE[grade].clefs);
  const scale = M.keyScale(key, mode, clef === "bass" ? 2 : 4);
  const number = rng.int(2, 8);
  const [low, high] = [scale[0], scale[number - 1]];
  const name = M.ordinal(number);
  return buildQ({
    clef,
    prompt: `The key is <b>${label}</b>. Write the note ${aOrAn(name)} <b>${name}</b> above the key note, with a sharp or flat if it needs one. The lower note is fixed.`,
    a11yText: `The key is ${label}. Write the note ${aOrAn(name)} ${name} above the key note, with a sharp or flat if it needs one. The lower note is fixed; move the upper one.`,
    columns: [[low], [seedNote(high, pick(rng, [-2, -1, 1, 2]), EDITOR_RANGE[clef])]],
    editableCols: [1],
    target: [low, high],
    ordered: true,
    readBack: ([from, to]) => {
      const steps = M.diatonic(to) - M.diatonic(from);
      if (steps < 0) return `Your note is below ${M.spelledName(from)}, and it should be above.`;
      if (steps === number - 1) return `The number is right, but <b>${M.spelledName(to)}</b> is not in the scale of ${label}.`;
      return `<b>${M.spelledName(from)}</b> up to your <b>${M.spelledName(to)}</b> is ${aOrAn(M.ordinal(steps + 1))} <b>${M.ordinal(steps + 1)}</b>.`;
    },
    meta: { type: "intervalNumber", number, key, mode, about: [notePair(low, high)] },
    explanation: `Count ${M.spelledName(low)} as 1 and go up the scale of ${label}: number ${number} is <b>${M.spelledName(high)}</b>.` + staffBlock({ clef, notes: [low, high] }),
    audio: () => audio.sequence([low, high]),
  });
}
function buildIntervalQ(rng, low, high, context) {
  const iv = M.interval(low, high);
  const a = aOrAn(iv.name);
  const start = seedNote(high, pick(rng, [-2, -1, 1, 2]), EDITOR_RANGE.treble);
  const target = [low, high];
  return buildQ({
    prompt: `Write the note ${a} <b>${iv.name}</b> above <b>${M.spelledName(low)}</b>. The lower note is fixed; build the upper one.`,
    a11yText: `Write the note ${a} ${iv.name} above ${M.spelledName(low, { unicode: false })}. The lower note is fixed; move the upper one.`,
    columns: [[low], [start]],
    editableCols: [1],
    target,
    spelling: "exact",
    ordered: true,
    readBack: ([from, to]) => {
      if (M.diatonic(to) < M.diatonic(from)) return `Your note is below ${M.spelledName(from)}, and it should be above.`;
      const built = M.interval(from, to);
      return `<b>${M.spelledName(from)}</b> up to your <b>${M.spelledName(to)}</b> is ${aOrAn(built.name)} <b>${built.name}</b>.`;
    },
    meta: { type: "interval", number: iv.number, quality: iv.quality, about: [notePair(low, high)] },
    explanation: `${cap(a)} ${iv.name} above ${M.spelledName(low)} is <b>${M.spelledName(high)}</b>${context ? `, as in ${context}` : ""}.` + staffBlock({ clef: "treble", notes: target }),
    audio: () => audio.sequence(target),
  });
}

// "Build the dominant 7th (V7) of <key> major" - four notes, any voicing.
function buildDominantSeventhQuestion(rng, keys) {
  const key = pick(rng, keys);
  const dom = M.triad(key, "major", 5);
  const seventh = M.transpose(dom[0], 7, "minor");
  const target = [dom[0], dom[1], dom[2], seventh];
  return buildQ({
    prompt: `Build the <b>dominant seventh (V7)</b> of <b>${key} major</b> - the triad on the 5th degree with a minor 7th added on top. Move the note to the root, press <b>+</b> to stack each 3rd, then add any sharps or flats.`,
    a11yText: `Build the dominant seventh chord of ${key} major. Move the given note to the root, press plus to stack each third above it, then add any sharps or flats with Shift and the arrows.`,
    columns: [[M.spelled("C", 0, 4)]],
    editableCols: [0],
    resizable: true,
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `The dominant 7th of ${key} major is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
    audio: () => audio.chord(target),
  });
}

const api = { EDITOR_RANGE, inRange, readableBeatSec, paceFor, rhythmAudio, playModel, buildQ, rhythmBuildQ, buildNoteQuestion, keyLabel, gradeKeys, pickScopeKey, pickInScope, pickGradeKey, pickGradeMinor, scopeChords, KEY_FORMS, buildTonicTriadQuestion,
  intervalAboveTonic, buildIntervalAboveQuestion, buildNumberIntervalQuestion, buildIntervalQ,
  buildDominantSeventhQuestion };

export default api;
