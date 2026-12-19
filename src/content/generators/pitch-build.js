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

const { pick, staffBlock, keyName, aOrAn } = helpers;
const { buildQ, EDITOR_RANGE, pickKeyAndMode } = buildTasks;
const { composeBar, flatten } = rhythmBuild;
const { ENHARM } = notationData;
const { TRANSPOSERS } = instrumentData;
const SCOPE = curriculum.WRITTEN_SCOPE;

const noteText = (n) => M.spelledName(n) + n.octave;

// The middle line's note, with the key's accidental for that letter.
function middleNote(clef, sig) {
  const n = M.fromDiatonic(N.middleLine(clef));
  return M.spelled(n.letter, M.keyAccidental(sig, n.letter), n.octave);
}

function inRange(n, clef) {
  const r = EDITOR_RANGE[clef];
  const midi = M.spelledToMidi(n);
  return midi >= r.minMidi && midi <= r.maxMidi;
}

// --- Write the key signature ---------------------------------------------

// Each grade asks for what it adds: Grade 3 its keys in treble and bass,
// Grade 4 its new keys or any key in the alto clef, Grade 5 its new keys or
// any key in the tenor clef.
function keySignatureBuildQuestion(rng, grade) {
  const scope = SCOPE[grade];
  const newClef = scope.added.clefs[0];
  let majors = scope.majorKeys, minors = scope.minorKeys, clefs = scope.clefs.filter((c) => c !== newClef || grade === 3);
  if (grade > 3 && rng.bool()) clefs = [newClef];
  else if (grade > 3) { majors = scope.added.majorKeys; minors = scope.added.minorKeys; }
  majors = majors.filter((k) => k !== "C");
  minors = minors.filter((k) => k !== "A");
  const { key, mode, label } = pickKeyAndMode(rng, majors, minors);
  const clef = pick(rng, clefs);
  const sig = M.keySignature(key, mode);
  const target = N.keySignatureNotes(sig, clef);
  const order = sig.type === "sharp" ? "F C G D A E B" : "B E A D G C F";
  return buildQ({
    clef,
    prompt: `Write the <b>key signature</b> of <b>${label}</b> in the <b>${clef} clef</b>. Add each sign with the ♯ or ♭ button (or the # and b keys), then move it to its line or space with ↑ ↓.`,
    a11yText: `Write the key signature of ${label} in the ${clef} clef. Add each sign with the sharp or flat button, or the # and b keys, then move it with the up and down arrows.`,
    columns: [],
    editableCols: [],
    tools: ["keysig"],
    piano: false,
    target: [],
    liveValidate: false,
    answerText: `${M.sigCount(sig)}: ${target.map((n) => M.spelledName(n)).join(", ")}`,
    check: { check: "signature", target, label },
    explanation: `${label} has <b>${M.sigCount(sig)}</b>. ${cap(sig.type)}s are always written in the same order (${order}), each on the same line or space every time, so the pattern can be read at a glance.`
      + staffBlock({ clef, keySignature: sig }),
  });
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// --- Melodies --------------------------------------------------------------

const MELODY_PATTERNS = [[["q"]], [["8"], ["8"]], [["q"]]];

// A short melody in a key: a bar of 4/4 or 3/4 (or two of 2/4) whose notes
// walk by steps and small leaps around `centre` (a diatonic step) without
// straying more than `reach` from it.
function keyMelody(rng, key, mode, centre, reach) {
  const sig = M.keySignature(key, mode);
  const scaleNotes = M.scale(key, mode === "minor" ? "harmonicMinor" : "major", 3);
  const spelling = Object.fromEntries(scaleNotes.slice(0, 7).map((n) => [n.letter, n.accidental]));
  const sig2 = pick(rng, ["4/4", "3/4", "2/4"]);
  const bars = sig2 === "2/4" ? 2 : 1;
  let d = centre + rng.int(-2, 2);
  const tonicSteps = (k) => ((k - M.diatonic(scaleNotes[0])) % 7 + 7) % 7;
  while (tonicSteps(d) !== 0 && tonicSteps(d) !== 2 && tonicSteps(d) !== 4) d += 1;
  const pitch = () => {
    const out = M.fromDiatonic(d);
    const step = pick(rng, [-2, -1, -1, 1, 1, 2, 3, -3]);
    d = Math.abs(d + step - centre) <= reach ? d + step : d - step;
    return M.spelled(out.letter, spelling[out.letter], out.octave);
  };
  const groups = Array.from({ length: bars }, () => composeBar(rng, sig2, pitch, { rests: false, patterns: MELODY_PATTERNS, noLong: true }));
  const flat = flatten(groups);
  return { sig, timeSignature: sig2, flat, notes: flat.events.map((e) => e.note) };
}

function melodySpec(clef, sig, melody, notes) {
  return {
    clef, keySignature: sig, timeSignature: melody.timeSignature, accidentals: "bar", endBar: "final",
    notes: notes.map((n, i) => Object.assign({}, n, { duration: melody.flat.events[i].duration, dots: melody.flat.events[i].dots })),
    barlines: melody.flat.barlines, beams: melody.flat.beams,
  };
}

function rhythmAudio(melody, notes) {
  const beats = melody.flat.events.map((e) => RM.valueTicks(e.duration, e.dots) / RM.TICKS_PER_CROTCHET);
  return () => audio.sequenceRhythm(notes, beats);
}

// The editor for writing `target` under the same rhythm: every note starts
// on the middle line, so each must be placed.
function melodyTask(clef, sig, melody, target) {
  return {
    clef,
    keySignature: sig,
    timeSignature: melody.timeSignature,
    rhythm: melody.flat.events.map((e) => ({ duration: e.duration, dots: e.dots })),
    beams: melody.flat.beams,
    barlines: melody.flat.barlines,
    endBar: "final",
    columns: target.map(() => [middleNote(clef, sig)]),
    editableCols: target.map((_, i) => i),
    target,
    liveValidate: false,
    check: { check: "notes", target },
  };
}

const CLEF_CENTRE = { treble: N.middleLine("treble"), bass: N.middleLine("bass"), alto: N.middleLine("alto"), tenor: N.middleLine("tenor") };
const SHIFT_WORDS = { "-7": "an octave lower", 0: "at the same pitch", 7: "an octave higher" };

// Pairs of [from, to, octave shift in steps] each grade asks for.
function rewritePairs(grade) {
  if (grade === 3) return [["treble", "bass", -7], ["bass", "treble", 7]];
  const clefs = grade === 4 ? ["treble", "bass", "alto"] : SCOPE[5].clefs;
  const pairs = [];
  clefs.forEach((from) => clefs.forEach((to) => {
    if (from === to) return;
    [-7, 0, 7].forEach((shift) => pairs.push([from, to, shift]));
  }));
  return grade === 4 ? pairs.filter((p) => p.includes("alto")) : pairs.filter((p) => p.includes("tenor"));
}

function rewriteMelodyQuestion(rng, grade) {
  const pairs = rewritePairs(grade);
  for (;;) {
    const [from, to, shift] = pick(rng, pairs);
    const { key, mode, label } = pickKeyAndMode(rng, SCOPE[grade].majorKeys, SCOPE[grade].minorKeys);
    const melody = keyMelody(rng, key, mode, CLEF_CENTRE[to] - shift, 4);
    const target = melody.notes.map((n) => M.fromDiatonic(M.diatonic(n) + shift)).map((n, i) => M.spelled(n.letter, melody.notes[i].accidental, n.octave));
    const seed = middleNote(to, melody.sig);
    const fits = melody.notes.every((n) => Math.abs(M.diatonic(n) - CLEF_CENTRE[from]) <= 7)
      && target.every((n) => inRange(n, to) && Math.abs(M.diatonic(n) - CLEF_CENTRE[to]) <= 6)
      && !target.every((n) => M.spelledToMidi(n) === M.spelledToMidi(seed));
    if (!fits) continue;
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
}

// --- Transposing instruments ----------------------------------------------

// A melody at concert pitch rewritten at the written pitch a transposing
// instrument reads (up by its interval), or the reverse. The new key
// signature is supplied.
function transposeMelodyQuestion(rng) {
  for (;;) {
    const inst = pick(rng, TRANSPOSERS);
    const toWritten = rng.bool();
    const concertKey = pick(rng, SCOPE[5].majorKeys);
    const writtenKey = M.spelledName(M.transpose(M.parseSpelled(concertKey, 4), inst.number, inst.quality, 1), { unicode: false });
    let writtenSig;
    try { writtenSig = M.keySignature(writtenKey, "major"); } catch { continue; }
    if (Math.abs(writtenSig.count) > 6) continue;
    const [fromKey, toKey] = toWritten ? [concertKey, writtenKey] : [writtenKey, concertKey];
    const dir = toWritten ? 1 : -1;
    const melody = keyMelody(rng, fromKey, "major", CLEF_CENTRE.treble + (toWritten ? -2 : 2), 4);
    const target = melody.notes.map((n) => M.transpose(n, inst.number, inst.quality, dir));
    if (!target.every((n) => inRange(n, "treble") && Math.abs(M.diatonic(n) - CLEF_CENTRE.treble) <= 7)) continue;
    const toSig = M.keySignature(toKey, "major");
    const source = melodySpec("treble", melody.sig, melody, melody.notes);
    const interval = `${aOrAn(inst.quality)} ${inst.quality} ${M.ordinal(inst.number)}`;
    const ask = toWritten
      ? `This melody is at concert pitch. Rewrite it at the <b>written pitch</b> for <b>${inst.name}</b>, which ${inst.blurb}.`
      : `This melody is written for <b>${inst.name}</b>, which ${inst.blurb}. Rewrite it at <b>concert pitch</b>.`;
    return buildQ(Object.assign(melodyTask("treble", toSig, melody, target), {
      prompt: `${ask} The new key signature (${keyName(toKey)} major) is already there.` + staffBlock(source),
      a11yText: `${ask.replace(/<[^>]+>/g, "")} The new key signature, ${keyName(toKey)} major, is already there. Melody: ${N.describe(source)}`,
      explanation: `${cap(inst.name)} sounds ${interval} lower than written, so its part is written ${interval} <i>higher</i> than concert pitch. Every note moves by the same interval, letter names and all, and the key moves with it: ${keyName(fromKey)} major becomes <b>${keyName(toKey)} major</b>.`
        + staffBlock(melodySpec("treble", toSig, melody, target)),
      audio: rhythmAudio(melody, toWritten ? melody.notes : target),
    }));
  }
}

// --- Scales ----------------------------------------------------------------

// One octave, up or down, written with accidentals rather than a key
// signature. The first note is given; the rest start on it.
function scaleBuildQuestion(rng, keys, type, clefs) {
  const key = pick(rng, keys);
  const clef = pick(rng, clefs);
  const octave = clef === "bass" ? 2 : 4;
  let notes = M.scale(key, type, octave);
  if (!notes.every((n) => inRange(n, clef))) notes = M.scale(key, type, octave + (clef === "bass" ? 1 : -1));
  const descending = rng.bool();
  const target = descending ? notes.slice().reverse() : notes;
  const label = `${keyName(key)} ${type === "major" ? "major" : "harmonic minor"}`;
  const way = descending ? "descending" : "ascending";
  const pattern = type === "major" ? "tone, tone, semitone, tone, tone, tone, semitone" : "tone, semitone, tone, tone, semitone, tone-and-a-half, semitone";
  return buildQ({
    clef,
    prompt: `Write one octave of the <b>${label}</b> scale, <b>${way}</b>, in the ${clef} clef. Use accidentals, not a key signature. The first note is given; place each of the others with ↑ ↓ and add sharps or flats with Shift+↑ ↓.`,
    a11yText: `Write one octave of the ${label} scale, ${way}, in the ${clef} clef, using accidentals. The first note is given.`,
    columns: target.map(() => [M.spelled(target[0].letter, target[0].accidental, target[0].octave)]),
    editableCols: target.map((_, i) => i).slice(1),
    target,
    spelling: "exact",
    ordered: true,
    liveValidate: false,
    check: { check: "notes", target },
    explanation: `Going up, a ${type === "major" ? "major" : "harmonic minor"} scale steps ${pattern}, using every letter once. From ${M.spelledName(notes[0])} that gives <b>${notes.map((n) => M.spelledName(n)).join(" ")}</b>.`
      + staffBlock({ clef, notes: target, accidentals: "all" }),
    audio: () => audio.sequence(target),
  });
}

// --- Triads ----------------------------------------------------------------

const INVERSION_WORDS = ["root position", "first inversion", "second inversion"];
const INVERSION_LETTER = ["a", "b", "c"];

// A triad on a degree of a key, in the key's signature, in a given
// position: graded from the bottom note up, in any octave.
function triadBuildQuestion(rng, grade) {
  const { key, mode, label } = pickKeyAndMode(rng, SCOPE[grade].majorKeys, SCOPE[grade].minorKeys);
  const degrees = grade === 4 ? [1, 4, 5] : [1, 2, 4, 5];
  const degree = pick(rng, degrees);
  const inversion = grade === 4 ? 0 : rng.int(0, 2);
  const clef = pick(rng, ["treble", "bass"]);
  const sig = M.keySignature(key, mode);
  const distance = (t) => Math.abs(M.diatonic(t[1]) - N.middleLine(clef));
  const target = [1, 2, 3, 4, 5].map((o) => M.triad(key, mode, degree, inversion, o))
    .filter((t) => t.every((n) => inRange(n, clef)))
    .sort((a, b) => distance(a) - distance(b))[0];
  const numeral = M.romanNumeral(key, mode, degree);
  const name = grade === 4 ? `the ${["", "tonic", "", "", "subdominant", "dominant"][degree]} triad (${numeral})` : `chord ${numeral}${INVERSION_LETTER[inversion]} (${INVERSION_WORDS[inversion]})`;
  return buildQ({
    clef,
    keySignature: sig,
    prompt: `In <b>${label}</b>, write <b>${name}</b> in the ${clef} clef, using the key signature. Add notes with + (or click a line or space) and move them with ↑ ↓.`,
    a11yText: `In ${label}, write ${name.replace(/<[^>]+>/g, "")} in the ${clef} clef, using the key signature. Add notes with the plus button and move them with the arrow keys.`,
    columns: [[middleNote(clef, sig)]],
    editableCols: [0],
    target,
    spelling: "exact",
    ignoreOctave: true,
    liveValidate: false,
    check: { check: "chord", target },
    answerText: target.map((n) => M.spelledName(n)).join(", ") + " from the bottom up",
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
  const others = [];
  M.LETTERS.forEach((letter) => {
    for (let acc = -2; acc <= 2; acc++) {
      const rest = M.spelledToMidi(given) - acc - M.LETTER_SEMITONES[letter];
      if (rest % 12 === 0 && letter !== given.letter) others.push(M.spelled(letter, acc, rest / 12 - 1));
    }
  });
  return buildQ({
    clef: "treble",
    prompt: `Rewrite <b>${noteText(given)}</b> as an <b>enharmonic equivalent</b>: the same pitch with a different letter name. Respell it with R (or ⇄), or move it and change its accidental.`,
    a11yText: `Rewrite ${M.spelledName(given, { unicode: false })}${given.octave} as an enharmonic equivalent: the same pitch with a different letter name.`,
    columns: [[given]],
    editableCols: [0],
    target: [others[0]],
    liveValidate: false,
    check: { check: "enharmonic", given },
    answerText: others.map(noteText).join(" or "),
    explanation: `${noteText(given)} sounds the same as <b>${others.map(noteText).join("</b> or <b>")}</b>: ${e.why}.`
      + staffBlock({ clef: "treble", notes: [given].concat(others), accidentals: "all" }),
    audio: () => audio.note(given),
  });
}

const api = {
  keySignatureBuildQuestion, rewriteMelodyQuestion, transposeMelodyQuestion, scaleBuildQuestion,
  triadBuildQuestion, enharmonicBuildQuestion, keyMelody,
};

export default api;
