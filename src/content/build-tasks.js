/* content/build-tasks.js - build-task (constructed-answer) authoring.
 *
 * A build task swaps the multiple-choice buttons for an interactive staff
 * (src/staff-editor.js): the learner nudges noteheads to construct the answer.
 * `choices`/`answer` are sentinels so core/validate.js keeps passing (the same
 * trick mic tasks use); the real grading is q.buildTask.target + spelling.
 */
import M from "../music.js";
import audio from "../audio.js";
import curriculum from "../core/curriculum-manifest.js";
import helpers from "./helpers.js";
import notationData from "./data/notation.js";

const { pick, staffBlock, aOrAn, cap, diatonicShift, keyName } = helpers;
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
  if (range && (M.spelledToMidi(s) < range.minMidi || M.spelledToMidi(s) > range.maxMidi)) {
    s = diatonicShift(target, -steps);
  }
  return s;
}

function buildQ(spec) {
  const clef = spec.clef || "treble";
  const range = EDITOR_RANGE[clef] || EDITOR_RANGE.treble;
  return {
    prompt: spec.prompt,
    a11yText: spec.a11yText,
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: spec.explanation,
    audio: spec.audio,
    meta: spec.meta,
    buildTask: {
      clef,
      columns: spec.columns,
      editableCols: spec.editableCols,
      range,
      spelling: spec.spelling || "exact",
      ignoreOctave: !!spec.ignoreOctave,
      ordered: !!spec.ordered,
      allowAccidentals: spec.allowAccidentals !== false,
      liveValidate: spec.liveValidate !== false,
      target: spec.target,
      answerText: spec.answerText || spec.target.map((n) => M.spelledName(n) + n.octave).join(" "),
      label: spec.a11yText || spec.prompt,
      keySignature: spec.keySignature || null,
      rhythm: spec.rhythm,
      timeSignature: spec.timeSignature,
      beams: spec.beams,
      barlines: spec.barlines,
      endBar: spec.endBar,
      tools: spec.tools,
      check: spec.check,
      piano: spec.piano,
    },
  };
}

// A rhythm build task: the learner edits a melody's rhythm (values, bar
// lines, beams or tuplets) and src/rhythm-model.js grades the result by
// `spec.check`. Live checking is off, since it would give the answer away.
function rhythmBuildQ(spec) {
  const clef = spec.clef || "treble";
  return {
    prompt: spec.prompt,
    a11yText: spec.a11yText,
    choices: ["Correct", "Not yet"],
    answer: "Correct",
    explanation: spec.explanation,
    audio: spec.audio,
    meta: spec.meta,
    buildTask: {
      clef,
      columns: spec.columns,
      editableCols: spec.editableCols,
      range: EDITOR_RANGE[clef] || EDITOR_RANGE.treble,
      allowAccidentals: false,
      liveValidate: false,
      rhythm: spec.rhythm,
      timeSignature: spec.timeSignature,
      barlines: spec.barlines || [],
      beams: spec.beams || [],
      tuplets: spec.tuplets || [],
      tools: spec.tools,
      durations: spec.durations,
      tuplet: spec.tuplet,
      endBar: "final",
      check: spec.check,
      piano: false,
      answerText: spec.answerText,
      label: spec.a11yText || spec.prompt,
    },
  };
}

// "Build the note X on the <clef> staff." Exact letter, any octave.
function buildNoteQuestion(rng, clef) {
  const c = clef || pick(rng, SCOPE[1].clefs);
  const [letter, octave] = pick(rng, NOTE_POOLS[c]);
  const target = [M.spelled(letter, 0, octave)];
  const start = [seedNote(target[0], pick(rng, [-3, -2, 2, 3]), EDITOR_RANGE[c])];
  return buildQ({
    clef: c,
    prompt: `Build the note <b>${letter}</b> on the <b>${c} clef</b>. Move the notehead with the arrow keys (or the buttons below it).`,
    a11yText: `Build the note ${letter} on the ${c} clef using the arrow keys to move the notehead up or down.`,
    columns: [start],
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `<b>${letter}</b> sits here on the ${c} clef.` + staffBlock({ clef: c, notes: target, accidentals: "none" }),
    audio: () => audio.note(target[0]),
  });
}

// "Build the tonic triad of <key> major" - three notes, any octave/voicing,
// spelt correctly (a set: root, 3rd, 5th).
// Every key in either list is equally likely.
function pickKeyAndMode(rng, majors, minors = []) {
  const minor = minors.length > 0 && rng.bool(minors.length / (majors.length + minors.length));
  const key = pick(rng, minor ? minors : majors);
  const mode = minor ? "minor" : "major";
  return { key, mode, label: `${keyName(key)} ${mode}` };
}

function pickScopeKey(rng, grade) {
  return pickKeyAndMode(rng, SCOPE[grade].majorKeys, SCOPE[grade].minorKeys);
}

function buildTonicTriadQuestion(rng, keys, minorKeys = []) {
  const { key, mode, label } = pickKeyAndMode(rng, keys, minorKeys);
  const target = M.triad(key, mode, 1);
  const start = M.chordTriad(M.spelled("C", 0, 4), "major");
  return buildQ({
    prompt: `Build the <b>tonic triad</b> of <b>${label}</b> - the key note with a 3rd and a 5th stacked above it.`,
    a11yText: `Build the tonic triad of ${label}. Three noteheads are stacked in one column; move each with the arrows to make the root, third and fifth.`,
    columns: [start],
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `The tonic triad of ${label} is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
    audio: () => audio.chord(target),
  });
}

const BUILD_INTERVALS = [
  [2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [5, "perfect"], [6, "major"],
];
// "Write the note a <quality> <number> above <root>" - root fixed, top editable,
// spelt exactly (so E, not Fb, for a major 3rd above C).
function buildIntervalAboveQuestion(rng, roots) {
  const root = M.parseSpelled(pick(rng, roots), 4);
  const [num, qual] = pick(rng, BUILD_INTERVALS);
  return buildIntervalQ(rng, root, M.transpose(root, num, qual));
}
function buildIntervalQ(rng, low, high, context) {
  const iv = M.interval(low, high);
  const a = aOrAn(iv.name);
  const start = seedNote(high, pick(rng, [-2, -1, 1, 2]), EDITOR_RANGE.treble);
  const target = [low, high];
  return buildQ({
    prompt: `Write the note ${a} <b>${iv.name}</b> above <b>${M.spelledName(low)}</b>. The lower note is fixed; build the upper one.`,
    a11yText: `Write the note ${a} ${iv.name} above ${M.spelledName(low, { unicode: false })} using the arrow keys. The lower note is fixed.`,
    columns: [[low], [start]],
    editableCols: [1],
    target,
    spelling: "exact",
    ordered: true,
    meta: { type: "interval", number: iv.number, quality: iv.quality },
    explanation: `${cap(a)} ${iv.name} above ${M.spelledName(low)} is <b>${M.spelledName(high)}</b>${context ? `, as in ${context}` : ""}.` + staffBlock({ clef: "treble", notes: target }),
    audio: () => audio.sequence(target),
  });
}

// "Raise the 7th to make <root> harmonic minor" - the natural minor scale is
// shown with only its 7th degree editable.
function buildHarmonicSeventhQuestion(rng) {
  const root = pick(rng, SCOPE[3].minorKeys);
  const natural = M.scale(root, "naturalMinor");
  const target = M.scale(root, "harmonicMinor");
  return buildQ({
    prompt: `This is the <b>${root} natural minor</b> scale. Raise its <b>7th</b> a semitone to make <b>${root} harmonic minor</b> (Shift+↑ raises the note).`,
    a11yText: `The ${root} natural minor scale is shown. Raise the seventh degree a semitone to make ${root} harmonic minor.`,
    columns: natural.map((n) => [n]),
    editableCols: [6],
    target,
    spelling: "exact",
    ordered: true,
    explanation: `Harmonic minor raises the 7th to <b>${M.spelledName(target[6])}</b>, a leading note a semitone below the tonic.` + staffBlock({ clef: "treble", notes: target }),
    audio: () => audio.sequence(target),
  });
}

// "Build the dominant 7th (V7) of <key> major" - four notes, any voicing.
function buildDominantSeventhQuestion(rng, keys) {
  const key = pick(rng, keys);
  const dom = M.triad(key, "major", 5);
  const seventh = M.transpose(dom[0], 7, "minor");
  const target = [dom[0], dom[1], dom[2], seventh];
  const start = [M.spelled("C", 0, 4), M.spelled("E", 0, 4), M.spelled("G", 0, 4), M.spelled("B", 0, 4)];
  return buildQ({
    prompt: `Build the <b>dominant seventh (V7)</b> of <b>${key} major</b> - the triad on the 5th degree with a minor 7th added on top.`,
    a11yText: `Build the dominant seventh chord of ${key} major. Four noteheads are stacked in one column; move each to make the dominant triad plus its seventh.`,
    columns: [start],
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    explanation: `The dominant 7th of ${key} major is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
    audio: () => audio.chord(target),
  });
}

const api = { EDITOR_RANGE, buildQ, rhythmBuildQ, buildNoteQuestion, pickKeyAndMode, pickScopeKey, buildTonicTriadQuestion,
  buildIntervalAboveQuestion, buildIntervalQ, buildHarmonicSeventhQuestion,
  buildDominantSeventhQuestion };

export default api;
