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
import RM from "../../rhythm-model.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";
import rhythmBuild from "./rhythm-build.js";
import notationData from "../data/notation.js";
import instrumentData from "../data/instruments.js";

const { pick, staffBlock, keyName, aOrAn, cap, stepInKey } = helpers;
const { buildQ, pickKeyAndMode } = buildTasks;
const { composeBar, flatten } = rhythmBuild;
const { ENHARM } = notationData;
const { TRANSPOSERS } = instrumentData;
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
// Grade 4 its new keys or any key in the alto clef, Grade 5 its new keys or
// any key in the tenor clef.
function keySignatureBuildQuestion(rng, grade) {
  const scope = SCOPE[grade];
  const newClef = grade > 3 ? scope.added.clefs[0] : null;
  let keys = scope, clefs = scope.clefs;
  if (newClef && rng.bool()) clefs = [newClef];
  else if (newClef) { keys = scope.added; clefs = scope.clefs.filter((c) => c !== newClef); }
  const { key, mode, label } = pickKeyAndMode(rng, keys.majorKeys.filter((k) => k !== "C"), keys.minorKeys.filter((k) => k !== "A"));
  const clef = pick(rng, clefs);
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

// A short melody in a key: a bar of 4/4 or 3/4 (or two of 2/4) whose notes
// walk by steps and small leaps, starting on a note of the tonic triad,
// never more than MELODY_REACH steps from `centre` (a diatonic step).
function keyMelody(rng, key, mode, centre) {
  const sig = M.keySignature(key, mode);
  const scaleNotes = M.scale(key, mode === "minor" ? "harmonicMinor" : "major", 3);
  const spelling = Object.fromEntries(scaleNotes.slice(0, 7).map((n) => [n.letter, n.accidental]));
  const timeSignature = pick(rng, ["4/4", "3/4", "2/4"]);
  const bars = timeSignature === "2/4" ? 2 : 1;
  const tonicSteps = (k) => ((k - M.diatonic(scaleNotes[0])) % 7 + 7) % 7;
  let d = centre + rng.int(-2, 2);
  while (![0, 2, 4].includes(tonicSteps(d))) d += 1;
  const pitch = () => {
    const out = M.fromDiatonic(d);
    const step = pick(rng, [-2, -1, -1, 1, 1, 2, 3, -3]);
    d = Math.abs(d + step - centre) <= MELODY_REACH ? d + step : d - step;
    return M.spelled(out.letter, spelling[out.letter], out.octave);
  };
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

function rhythmAudio(melody, notes) {
  const beats = melody.flat.events.map((e) => RM.valueTicks(e.duration, e.dots) / RM.TICKS_PER_CROTCHET);
  return () => audio.sequenceRhythm(notes, beats);
}

// The editor for writing `target` under the melody's rhythm.
function melodyTask(clef, sig, melody, target) {
  const start = middleNote(clef, sig);
  return Object.assign(melodyFrame(clef, sig, melody), {
    rhythm: melody.flat.events.map((e) => ({ duration: e.duration, dots: e.dots })),
    columns: target.map(() => [start]),
    editableCols: target.map((_, i) => i),
    target,
    check: { check: "notes", target },
  });
}

const SHIFT_WORDS = { "-7": "an octave lower", 0: "at the same pitch", 7: "an octave higher" };

// The melody is centred between where it sits in the source clef and where
// it lands in the target clef. Pairs further apart than this would push it
// beyond two ledger lines in one clef or the other.
const MAX_REWRITE_GAP = 6;

// [from, to, octave shift in steps] for each rewrite a grade asks for: Grade
// 3 an octave between treble and bass, Grades 4 and 5 any rewrite involving
// the clef the grade adds.
function rewritePairs(grade) {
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
  const { key, mode, label } = pickKeyAndMode(rng, SCOPE[grade].majorKeys, SCOPE[grade].minorKeys);
  const melody = keyMelody(rng, key, mode, Math.round((N.middleLine(from) + N.middleLine(to) - shift) / 2));
  const target = melody.notes.map((n) => octaveShift(n, shift / 7));
  const source = melodySpec(from, melody.sig, melody, melody.notes);
  const shiftWords = SHIFT_WORDS[shift];
  return buildQ(Object.assign(melodyTask(to, melody.sig, melody, target), {
    prompt: `Rewrite this melody in <b>${label}</b> in the <b>${to} clef</b>, <b>${shiftWords}</b>. The key signature is already there; place each note with ↑ ↓.` + staffBlock(source),
    a11yText: `Rewrite this melody in ${label} in the ${to} clef, ${shiftWords}. Melody: ${N.describe(source)}`,
    explanation: `${shift ? "An octave transposition keeps every letter name and accidental; only the register moves" : "The pitches stay exactly the same; only the clef that names the lines changes"}. Middle C is the landmark: one ledger line below the treble stave, one above the bass, the middle line of the alto clef and the fourth line of the tenor.`
      + staffBlock(melodySpec(to, melody.sig, melody, target)),
    audio: rhythmAudio(melody, target),
  }));
}

// --- Transposing instruments ----------------------------------------------

// Every (instrument, concert key) whose written key has at most six sharps
// or flats.
const TRANSPOSITIONS = TRANSPOSERS.flatMap((inst) => SCOPE[5].majorKeys.flatMap((concertKey) => {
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
    audio: rhythmAudio(melody, toWritten ? melody.notes : target),
  }));
}

// --- Scales ----------------------------------------------------------------

const STEP_WORD = { 1: "semitone", 2: "tone", 3: "tone-and-a-half" };
const SCALE_NAME = { major: "major", harmonicMinor: "harmonic minor" };

// One octave, up or down, written with accidentals rather than a key
// signature. The first note is given; the rest start on it.
function scaleBuildQuestion(rng, keys, type, clefs) {
  const key = pick(rng, keys);
  const clef = pick(rng, clefs);
  const notes = centreOn(M.scale(key, type, 4), clef);
  const descending = rng.bool();
  const target = descending ? notes.slice().reverse() : notes;
  const label = `${keyName(key)} ${SCALE_NAME[type]}`;
  const way = descending ? "descending" : "ascending";
  const pattern = M.SCALE_STEPS[type].map((s) => STEP_WORD[s]).join(", ");
  return buildQ({
    clef,
    prompt: `Write one octave of the <b>${label}</b> scale, <b>${way}</b>, in the ${clef} clef. Use accidentals, not a key signature. The first note is given; place each of the others with ↑ ↓ and add sharps or flats with Shift+↑ ↓.`,
    a11yText: `Write one octave of the ${label} scale, ${way}, in the ${clef} clef, using accidentals. The first note is given.`,
    columns: target.map(() => [target[0]]),
    editableCols: target.map((_, i) => i).slice(1),
    target,
    check: { check: "notes", target },
    explanation: `Going up, a ${SCALE_NAME[type]} scale steps ${pattern}, using every letter once. From ${M.spelledName(notes[0])} that gives <b>${notes.map(M.spelledName).join(" ")}</b>.`
      + staffBlock({ clef, notes: target, accidentals: "all" }),
    audio: () => audio.sequence(target),
  });
}

// --- Triads ----------------------------------------------------------------

const INVERSION_WORDS = ["root position", "first inversion", "second inversion"];
const INVERSION_LETTER = ["a", "b", "c"];
const TRIAD_CLEFS = ["treble", "bass"];
const TRIAD_SCOPE = {
  4: { degrees: [1, 4, 5], inversions: [0] },
  5: { degrees: [1, 2, 4, 5], inversions: [0, 1, 2] },
};

// A triad on a degree of a key, in the key's signature, in a given
// position: graded from the bottom note up, in any octave.
function triadBuildQuestion(rng, grade) {
  const { degrees, inversions } = TRIAD_SCOPE[grade];
  const { key, mode, label } = pickKeyAndMode(rng, SCOPE[grade].majorKeys, SCOPE[grade].minorKeys);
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
    prompt: `In <b>${label}</b>, write <b>${name}</b> in the ${clef} clef, using the key signature. Add notes with + (or click a line or space) and move them with ↑ ↓.`,
    a11yText: `In ${label}, write ${name} in the ${clef} clef, using the key signature. Add notes with the plus button and move them with the arrow keys.`,
    columns: [[middleNote(clef, sig)]],
    editableCols: [0],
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
  triadBuildQuestion, enharmonicBuildQuestion, rewritePairs,
};

export default api;
