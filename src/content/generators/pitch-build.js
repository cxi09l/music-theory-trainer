/* content/generators/pitch-build.js - constructed pitch drills.
 *
 * The learner writes pitches on a staff editor and src/staff-check.js grades
 * the result: a key signature sign by sign, a melody rewritten in another
 * clef or for a transposing instrument, a scale, a triad in a given position,
 * an enharmonic respelling. Each check marks the notes or signs that are
 * wrong once the answer is submitted; nothing is judged while it is built.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";
import rhythmBuild from "./rhythm-build.js";
import notationData from "../data/notation.js";
import notationGen from "./notation.js";

const { pick, staffBlock, keyName, aOrAn, cap, stepInKey, keyPitches, keyWalk, diatonicShift } = helpers;
const { buildQ, pickGradeKey, pickInScope, scopeChords, rhythmAudio, EDITOR_RANGE } = buildTasks;
const { composeBar, flatten } = rhythmBuild;
const { ENHARM, LEDGER_NOTES, READ_RANGES } = notationData;
const { ledgerPlace, ledgerExplanation, BLACK_KEY_SKIPS, G5_TRANSPOSERS } = notationGen;
const SCOPE = curriculum.WRITTEN_SCOPE;

const noteText = M.spelledNoteName;
const octaveShift = (n, octaves) => Object.assign({}, n, { octave: n.octave + octaves });

// Where every editable note starts, so each must be placed.
function middleNote(clef, sig) { return stepInKey(M.fromDiatonic(N.middleLine(clef)), 0, sig); }

// The notes moved by whole octaves so they sit around the middle line.
function centreOn(notes, clef) {
  const mean = notes.reduce((sum, n) => sum + M.diatonic(n), 0) / notes.length;
  const octaves = Math.round((N.middleLine(clef) - mean) / 7);
  return notes.map((n) => octaveShift(n, octaves));
}

// --- Write the key signature ---------------------------------------------

// Each grade asks for what it adds: Grade 3 its keys in treble and bass,
// Grade 4 any of its keys in the alto clef or its new keys in the others,
// Grade 5 the same with the tenor clef. Keys lean toward the new ones.
function keySignatureBuildQuestion(rng, grade) {
  const { clefs, added } = SCOPE[grade];
  const newClef = grade > 3 ? added.clefs[0] : null;
  const clef = newClef && rng.bool() ? newClef : pick(rng, clefs.filter((c) => c !== newClef));
  const onlyAdded = newClef && clef !== newClef;
  const { key, mode, label } = pickGradeKey(rng, grade, (k) => M.keySignature(k.key, k.mode).count !== 0
    && (!onlyAdded || added[`${k.mode}Keys`].includes(k.key)));
  const sig = M.keySignature(key, mode);
  const target = N.keySignatureNotes(sig, clef);
  const order = (sig.type === "sharp" ? M.SHARP_ORDER : M.FLAT_ORDER).join(" ");
  return buildQ({
    clef,
    prompt: `Write the <b>key signature</b> of <b>${label}</b> in the <b>${clef} clef</b>. Add each sign with the ♯ or ♭ button (or the # and b keys), then move it to its line or space with ↑ ↓.`,
    a11yText: `Write the key signature of ${label} in the ${clef} clef. Add each sign with the sharp or flat button, or the # and b keys, then move it with the up and down arrows.`,
    columns: [],
    editableCols: [],
    tools: ["keysig"],
    piano: false,
    answerText: `${M.sigCount(sig)}: ${target.map(M.spelledName).join(", ")}`,
    check: { check: "signature", target, label },
    explanation: `${label} has <b>${M.sigCount(sig)}</b>. ${cap(sig.type)}s are always written in the same order (${order}), each on the same line or space every time, so the pattern can be read at a glance.`
      + staffBlock({ clef, keySignature: sig }),
  });
}

// --- Melodies --------------------------------------------------------------

// Beat patterns for melodies: a crotchet twice as often as two quavers.
const MELODY_PATTERNS = [[["q"]], [["8"], ["8"]], [["q"]]];
const MELODY_REACH = 4;

// The next-note function for a melody held between diatonic steps `low` and
// `high`: steps and small leaps, starting on a note of the tonic triad (any
// five neighbouring letters hold one).
function spanWalk(rng, pitches, [low, high]) {
  const steps = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  let d = pick(rng, steps.filter((s) => [1, 3, 5].includes(pitches.degree(s))));
  return () => {
    const out = pitches.at(d);
    d = pick(rng, steps.filter((s) => s !== d && Math.abs(s - d) <= 2));
    return out;
  };
}

// A short melody in a key: a bar of 4/4 or 3/4 (or two of 2/4) whose notes
// walk by steps and small leaps, starting on a note of the tonic triad,
// never more than MELODY_REACH steps from `centre` (a diatonic step), or
// kept within `span` when one is given.
function keyMelody(rng, key, mode, centre, span) {
  const sig = M.keySignature(key, mode);
  const timeSignature = pick(rng, ["4/4", "3/4", "2/4"]);
  const bars = timeSignature === "2/4" ? 2 : 1;
  const pitches = keyPitches(key, mode);
  const pitch = span ? spanWalk(rng, pitches, span) : keyWalk(rng, pitches, centre, MELODY_REACH);
  const groups = Array.from({ length: bars }, () => composeBar(rng, timeSignature, pitch, { rests: false, patterns: MELODY_PATTERNS, noLong: true }));
  const flat = flatten(groups);
  return { sig, timeSignature, flat, notes: flat.events.map((e) => e.note) };
}

// What a melody's staff and its editor share: clef, key, metre, bar lines.
function melodyFrame(clef, sig, melody) {
  const { flat, timeSignature } = melody;
  return { clef, keySignature: sig, timeSignature, barlines: flat.barlines, beams: flat.beams, endBar: "final" };
}

function melodySpec(clef, sig, melody, notes) {
  const events = melody.flat.events;
  return Object.assign(melodyFrame(clef, sig, melody), {
    accidentals: "bar",
    notes: notes.map((n, i) => Object.assign({}, n, { duration: events[i].duration, dots: events[i].dots })),
  });
}

// The clef's editor range, stretched to reach any note of `notes` (a flat
// on the lowest letter can fall a semitone below it).
function coverRange(clef, notes) {
  const midis = notes.map(M.spelledToMidi);
  const base = EDITOR_RANGE[clef];
  return { minMidi: Math.min(base.minMidi, ...midis), maxMidi: Math.max(base.maxMidi, ...midis) };
}

// The editor for writing `target` under the melody's rhythm.
function melodyTask(clef, sig, melody, target) {
  const start = middleNote(clef, sig);
  return Object.assign(melodyFrame(clef, sig, melody), {
    range: coverRange(clef, target),
    rhythm: melody.flat.events.map((e) => ({ duration: e.duration, dots: e.dots })),
    columns: target.map(() => [start]),
    editableCols: target.map((_, i) => i),
    target,
    check: { check: "notes", target },
  });
}

const MIDDLE_C = {
  treble: "one ledger line below the treble stave", bass: "one ledger line above the bass stave",
  alto: "the middle line of the alto clef", tenor: "the fourth line of the tenor clef",
};

const SHIFT_WORDS = { "-7": "an octave lower", 0: "at the same pitch", 7: "an octave higher" };

// The melody is centred between where it sits in the source clef and where
// it lands in the target clef. Pairs further apart than this would push it
// beyond two ledger lines in one clef or the other.
const MAX_REWRITE_GAP = 6;

// The notes both treble and bass can show within two ledger lines: A below
// middle C (two below the treble staff) up to E above it (two above the bass).
const SAME_PITCH_SPAN = [M.diatonic(M.spelled("A", 0, 3)), M.diatonic(M.spelled("E", 0, 4))];

// [from, to, octave shift in steps] for each rewrite a grade asks for: Grade
// 2 the same pitch between treble and bass, Grade 3 an octave between them,
// Grades 4 and 5 any rewrite involving the clef the grade adds.
function rewritePairs(grade) {
  if (grade === 2) return [["treble", "bass", 0], ["bass", "treble", 0]];
  const { clefs, added } = SCOPE[grade];
  const shifts = grade === 3 ? [-7, 7] : [-7, 0, 7];
  const pairs = [];
  clefs.forEach((from) => clefs.forEach((to) => shifts.forEach((shift) => {
    if (from === to) return;
    if (grade > 3 && !added.clefs.some((c) => c === from || c === to)) return;
    if (Math.abs(N.middleLine(from) - (N.middleLine(to) - shift)) > MAX_REWRITE_GAP) return;
    pairs.push([from, to, shift]);
  })));
  return pairs;
}

function rewriteMelodyQuestion(rng, grade) {
  const [from, to, shift] = pick(rng, rewritePairs(grade));
  const { key, mode, label } = pickGradeKey(rng, grade);
  const melody = keyMelody(rng, key, mode, Math.round((N.middleLine(from) + N.middleLine(to) - shift) / 2),
    grade === 2 ? SAME_PITCH_SPAN : null);
  const target = melody.notes.map((n) => octaveShift(n, shift / 7));
  const source = melodySpec(from, melody.sig, melody, melody.notes);
  const shiftWords = SHIFT_WORDS[shift];
  return buildQ(Object.assign(melodyTask(to, melody.sig, melody, target), {
    prompt: `Rewrite this melody in <b>${label}</b> in the <b>${to} clef</b>, <b>${shiftWords}</b>. The key signature is already there; place each note with ↑ ↓.` + staffBlock(source),
    a11yText: `Rewrite this melody in ${label} in the ${to} clef, ${shiftWords}. Melody: ${N.describe(source)}`,
    explanation: `${shift ? "An octave transposition keeps every letter name and accidental; only the register moves" : "The pitches stay exactly the same; only the clef that names the lines changes"}. Middle C is the landmark: ${M.andList(SCOPE[grade].clefs.map((c) => MIDDLE_C[c]))}.`
      + staffBlock(melodySpec(to, melody.sig, melody, target)),
    audio: rhythmAudio(melody.flat, { notes: target }),
  }));
}

// --- Transposing instruments ----------------------------------------------

// Every (instrument, concert key) whose written key has at most six sharps
// or flats.
const TRANSPOSITIONS = G5_TRANSPOSERS.flatMap((inst) => SCOPE[5].majorKeys.flatMap((concertKey) => {
  const writtenKey = M.spelledName(M.transpose(M.parseSpelled(concertKey, 4), inst.number, inst.quality, 1), { unicode: false });
  let writtenSig;
  try { writtenSig = M.keySignature(writtenKey, "major"); } catch { return []; }
  if (Math.abs(writtenSig.count) > 6) return [];
  return [{ inst, concert: { key: concertKey, sig: M.keySignature(concertKey, "major") }, written: { key: writtenKey, sig: writtenSig } }];
}));

// A melody at concert pitch rewritten at the written pitch a transposing
// instrument reads (up by its interval), or the reverse. The new key
// signature is supplied. Melodies sit a step or two to the side of the
// middle line that leaves room for the move.
function transposeMelodyQuestion(rng) {
  const { inst, concert, written } = pick(rng, TRANSPOSITIONS);
  const toWritten = rng.bool();
  const [from, to] = toWritten ? [concert, written] : [written, concert];
  const melody = keyMelody(rng, from.key, "major", N.middleLine("treble") + (toWritten ? -2 : 2));
  const target = melody.notes.map((n) => M.transpose(n, inst.number, inst.quality, toWritten ? 1 : -1));
  const source = melodySpec("treble", from.sig, melody, melody.notes);
  const interval = `${aOrAn(inst.quality)} ${inst.quality} ${M.ordinal(inst.number)}`;
  const ask = toWritten
    ? `This melody is at concert pitch. Rewrite it at the <b>written pitch</b> for <b>${inst.name}</b>, which ${inst.blurb}.`
    : `This melody is written for <b>${inst.name}</b>, which ${inst.blurb}. Rewrite it at <b>concert pitch</b>.`;
  return buildQ(Object.assign(melodyTask("treble", to.sig, melody, target), {
    prompt: `${ask} The new key signature (${keyName(to.key)} major) is already there.` + staffBlock(source),
    a11yText: `${ask.replace(/<[^>]+>/g, "")} The new key signature, ${keyName(to.key)} major, is already there. Melody: ${N.describe(source)}`,
    explanation: `${cap(inst.name)} sounds ${interval} lower than written, so its part is written ${interval} <i>higher</i> than concert pitch. Every note moves by the same interval, letter names and all, and the key moves with it: ${keyName(from.key)} major becomes <b>${keyName(to.key)} major</b>.`
      + staffBlock(melodySpec("treble", to.sig, melody, target)),
    audio: rhythmAudio(melody.flat, { notes: toWritten ? melody.notes : target }),
    meta: { transposingKey: inst.key },
  }));
}

// --- Scales ----------------------------------------------------------------

const STEP_WORD = { 1: "semitone", 2: "tone", 3: "tone-and-a-half" };
const SCALE_NAME = { major: "major", harmonicMinor: "harmonic minor", melodicMinor: "melodic minor" };

function scaleExplanation(type, descending, notes) {
  const lead = type !== "melodicMinor"
    ? `Going up, a ${SCALE_NAME[type]} scale steps ${M.SCALE_STEPS[type].map((s) => STEP_WORD[s]).join(", ")}, using every letter once.`
    : descending
      ? "Coming down, melodic minor drops the raised 6th and 7th it uses going up, so it is spelled like the natural minor, following the key signature."
      : "Going up, melodic minor raises both the 6th and the 7th: the 7th to give a leading note, the 6th to avoid the augmented 2nd of harmonic minor.";
  return `${lead} From ${M.spelledName(notes[0])} that gives <b>${notes.map(M.spelledName).join(" ")}</b>.`;
}

// One octave, up or down, written with accidentals rather than a key
// signature. The first note is given and the rest start on their letters, so
// the task is the sharps and flats; a scale with none would start solved.
function scaleBuildQuestion(rng, grade, types) {
  const type = pick(rng, types);
  const descending = rng.bool();
  const key = pickInScope(rng, grade, type === "major" ? "majorKeys" : "minorKeys", (k) => M.scaleInDirection(k, type, descending).some((n) => n.accidental));
  const clef = pick(rng, SCOPE[grade].clefs);
  const target = centreOn(M.scaleInDirection(key, type, descending), clef);
  const label = `${keyName(key)} ${SCALE_NAME[type]}`;
  const way = descending ? "descending" : "ascending";
  return buildQ({
    clef,
    prompt: `Write one octave of the <b>${label}</b> scale, <b>${way}</b>, in the ${clef} clef. Use accidentals, not a key signature. The first note is given and the others are on their letters; add the sharps or flats.`,
    a11yText: `Write one octave of the ${label} scale, ${way}, in the ${clef} clef, using accidentals. The first note is given and the others are placed without accidentals; add sharps or flats with Shift and the arrows.`,
    columns: target.map((n, i) => [i ? diatonicShift(n, 0) : n]),
    editableCols: target.map((_, i) => i).slice(1),
    target,
    check: { check: "notes", target },
    explanation: scaleExplanation(type, descending, target) + staffBlock({ clef, notes: target, accidentals: "all" }),
    audio: () => audio.sequence(target),
  });
}

// --- Triads ----------------------------------------------------------------

const INVERSION_WORDS = ["root position", "first inversion", "second inversion"];
const INVERSION_LETTER = ["a", "b", "c"];
const TRIAD_CLEFS = ["treble", "bass"];

// A triad on a degree of a key, in the key's signature, in a given
// position: graded from the bottom note up, in any octave.
function triadBuildQuestion(rng, grade) {
  const { degrees, inversions } = scopeChords(grade);
  const { key, mode, label } = pickGradeKey(rng, grade);
  const degree = pick(rng, degrees);
  const inversion = pick(rng, inversions);
  const clef = pick(rng, TRIAD_CLEFS);
  const sig = M.keySignature(key, mode);
  const target = centreOn(M.triad(key, mode, degree, inversion, 4), clef);
  const numeral = M.romanNumeral(key, mode, degree);
  const name = inversions.length === 1
    ? `the ${M.degreeName(degree)} triad (${numeral})`
    : `chord ${numeral}${INVERSION_LETTER[inversion]} (${INVERSION_WORDS[inversion]})`;
  return buildQ({
    clef,
    keySignature: sig,
    prompt: `In <b>${label}</b>, write <b>${name}</b> in the ${clef} clef, using the key signature. Add the notes and move each one to its line or space.`,
    a11yText: `In ${label}, write ${name} in the ${clef} clef, using the key signature. Add the notes and move each one to its line or space.`,
    columns: [[middleNote(clef, sig)]],
    editableCols: [0],
    resizable: true,
    target,
    check: { check: "chord", target },
    answerText: target.map(M.spelledName).join(", ") + " from the bottom up",
    explanation: `${numeral} in ${label} is <b>${M.triad(key, mode, degree, 0).map((n) => M.spelledName(n)).join(" - ")}</b>`
      + (inversion ? `; in ${INVERSION_WORDS[inversion]} its ${inversion === 1 ? "3rd" : "5th"}, <b>${M.spelledName(target[0])}</b>, is the lowest note.` : ", with the root at the bottom.")
      + (mode === "minor" && degree === 5 ? " In a minor key the dominant takes the raised 7th of the harmonic minor, which needs an accidental." : "")
      + staffBlock({ clef, keySignature: sig, notes: [target] }),
    audio: () => audio.chord(target),
  });
}

// --- Ledger lines ----------------------------------------------------------

// Room to overshoot the furthest ledger-line notes by a few steps.
const LEDGER_RANGE = {
  treble: { minMidi: M.noteToMidi("A2"), maxMidi: M.noteToMidi("C7") },
  bass: { minMidi: M.noteToMidi("C1"), maxMidi: M.noteToMidi("E5") },
};

// Grade 2 writes notes up to two ledger lines from the staff, Grade 3 three
// or four. Naming the side of the staff picks out one note: the only one of
// its letter that needs ledger lines there, within four of them.
function ledgerBuildQuestion(rng, grade) {
  const clef = pick(rng, ["treble", "bass"]);
  const [letter, octave] = pick(rng, LEDGER_NOTES[grade][clef]);
  const target = [M.spelled(letter, 0, octave)];
  const { side } = ledgerPlace(target[0], clef);
  return buildQ({
    clef,
    prompt: `Write the note <b>${letter}</b> ${side} the <b>${clef} staff</b>, where it needs ledger lines. Move the notehead with ↑ ↓: ledger lines are added as it leaves the staff.`,
    a11yText: `Write the note ${letter} ${side} the ${clef} staff, where it needs ledger lines, by moving the notehead with the up and down arrows.`,
    columns: [[middleNote(clef, null)]],
    editableCols: [0],
    range: LEDGER_RANGE[clef],
    clickStepsAbove: 11,
    allowAccidentals: false,
    target,
    check: { check: "notes", target },
    explanation: `${letter} ${side} the ${clef} staff is <b>${noteText(target[0])}</b>. ${ledgerExplanation(target[0], clef)}`
      + staffBlock({ clef, notes: target }),
    audio: () => audio.note(target[0]),
  });
}

// --- Accidentals -----------------------------------------------------------

const SIGN_NAME = { 1: "sharp", "-1": "flat" };

// Grade 1: write a note with a sharp or flat, or cancel one with a natural.
// The cancelling task is a bar of crotchets, so the earlier accidental is
// still in force on the note to change.
function accidentalBuildQuestion(rng) {
  const clef = pick(rng, SCOPE[1].clefs);
  const pool = READ_RANGES[clef];
  const acc = pick(rng, [1, -1]);
  const [letter, octave] = pick(rng, pool.filter(([l]) => !BLACK_KEY_SKIPS[acc].includes(l)));
  const marked = M.spelled(letter, acc, octave);
  const sign = SIGN_NAME[acc];
  if (rng.bool()) {
    return buildQ({
      clef,
      prompt: `Write <b>${M.spelledName(marked)}</b> on the <b>${clef} staff</b>, in any octave. Move the notehead with ↑ ↓ and add the ${sign} with its button (or Shift+${acc > 0 ? "↑" : "↓"}).`,
      a11yText: `Write ${letter} ${sign} on the ${clef} staff, in any octave.`,
      columns: [[middleNote(clef, null)]],
      editableCols: [0],
      target: [marked],
      ignoreOctave: true,
      explanation: `A ${sign} goes just before the notehead, on the same line or space, and ${acc > 0 ? "raises" : "lowers"} the note by a semitone: <b>${M.spelledName(marked)}</b> is the black key just ${acc > 0 ? "above" : "below"} ${letter}.`
        + staffBlock({ clef, notes: [marked] }),
      audio: () => audio.note(marked),
    });
  }
  const others = pool.filter(([l]) => l !== letter).map(([l, o]) => M.spelled(l, 0, o));
  const plain = M.spelled(letter, 0, octave);
  const notes = [marked, pick(rng, others), pick(rng, others)];
  const target = notes.concat([plain]);
  return buildQ({
    clef,
    timeSignature: "4/4",
    rhythm: target.map(() => ({ duration: "q" })),
    endBar: "final",
    prompt: `Make the last note a plain <b>${letter}</b>, not ${M.spelledName(marked)}. Select it and use the ♮ button (or Shift+${acc > 0 ? "↓" : "↑"}).`,
    a11yText: `In this bar the first note is ${letter} ${sign}. Make the last note a plain ${letter}, not ${letter} ${sign}.`,
    columns: notes.concat([marked]).map((n) => [n]),
    editableCols: [3],
    target,
    check: { check: "notes", target },
    explanation: `The ${sign} on the first ${letter} lasts until the bar line, so the last ${letter} would be ${M.spelledName(marked)} too. A natural sign cancels it for that note and the rest of the bar.`
      + staffBlock({ clef, timeSignature: "4/4", notes: target, accidentals: "bar", endBar: "final" }),
    audio: () => audio.sequence(target),
  });
}

// --- Chromatic scale -------------------------------------------------------

// One spelling that keeps the rules: each letter twice except the 5th.
const CHROMATIC_STEPS = [
  [1, "perfect"], [2, "minor"], [2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [4, "augmented"],
  [5, "perfect"], [6, "minor"], [6, "major"], [7, "minor"], [7, "major"], [8, "perfect"],
];
const CHROMATIC_TONICS = ["C", "D", "Eb", "E", "F", "G", "A", "Bb"];

// Grade 4: a chromatic scale written from a given note, graded by its rules
// rather than against one spelling. The notes are crotchets in one bar, so
// accidentals carry and naturals show as they would on paper.
function chromaticBuildQuestion(rng) {
  const clef = pick(rng, ["treble", "bass"]);
  const base = M.parseSpelled(pick(rng, CHROMATIC_TONICS), 4);
  const up = centreOn(CHROMATIC_STEPS.map(([num, qual]) => M.transpose(base, num, qual)), clef);
  const descending = rng.bool();
  const example = descending ? up.slice().reverse() : up;
  const tonic = example[0];
  const way = descending ? "descending" : "ascending";
  return buildQ({
    clef,
    rhythm: example.map(() => ({ duration: "q" })),
    prompt: `Write a <b>chromatic scale</b> ${way} from <b>${M.spelledName(tonic)}</b>, one octave, in the ${clef} clef. The first note is given; set each of the others with ↑ ↓ and the accidental buttons (or Shift+↑ ↓).`,
    a11yText: `Write a chromatic scale ${way} from ${M.spelledName(tonic, { unicode: false })}, one octave, in the ${clef} clef. The first note is given.`,
    columns: example.map(() => [tonic]),
    editableCols: example.map((_, i) => i).slice(1),
    target: example,
    check: { check: "chromatic", tonic, descending },
    answerText: `for example ${example.map(M.spelledName).join(" ")}`,
    explanation: `More than one spelling is right. Each note must be a semitone from the one before, no letter name may appear more than twice, and the top and bottom notes share one spelling. One way that works:`
      + staffBlock({ clef, notes: example, accidentals: "bar" }),
    audio: () => audio.sequence(example, 0.3, 0.34),
  });
}

// --- Enharmonics -----------------------------------------------------------

function enharmonicBuildQuestion(rng) {
  const e = pick(rng, ENHARM);
  const given = M.parseSpelled(e.a, (e._oct || [4, 4])[0]);
  const others = M.spellingsOf(M.spelledToMidi(given)).filter((n) => n.letter !== given.letter);
  return buildQ({
    clef: "treble",
    prompt: `Rewrite <b>${noteText(given)}</b> as an <b>enharmonic equivalent</b>: the same pitch with a different letter name. Respell it with R (or ⇄), or move it and change its accidental.`,
    a11yText: `Rewrite ${M.spelledName(given, { unicode: false })}${given.octave} as an enharmonic equivalent: the same pitch with a different letter name.`,
    columns: [[given]],
    editableCols: [0],
    target: [others[0]],
    check: { check: "enharmonic", given },
    answerText: others.map(noteText).join(" or "),
    explanation: `${noteText(given)} sounds the same as <b>${others.map(noteText).join("</b> or <b>")}</b>: ${e.why}.`
      + staffBlock({ clef: "treble", notes: [given].concat(others), accidentals: "all" }),
    audio: () => audio.note(given),
  });
}

const api = {
  keySignatureBuildQuestion, rewriteMelodyQuestion, transposeMelodyQuestion, scaleBuildQuestion,
  triadBuildQuestion, enharmonicBuildQuestion, ledgerBuildQuestion, accidentalBuildQuestion, chromaticBuildQuestion,
  rewritePairs,
};

export default api;
