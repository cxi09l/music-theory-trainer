/* content/generators/notation.js - question generators for the notation strand:
 * reading clefs, enharmonics, octave rewrites and transposition.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import notationData from "../data/notation.js";
import instrumentsData from "../data/instruments.js";

const { pick, choices, taggedChoices, poolPitch, staffBlock, kbBlock, a11y, aOrAn } = helpers;
const { READ_RANGES, LEDGER_NOTES, ALTO_NOTES, ENHARM, TENOR_NOTES } = notationData;
const { TRANSPOSERS } = instrumentsData;
const SCOPE = curriculum.WRITTEN_SCOPE;
const CLEFS = SCOPE[5].clefs;

// Letter-name choices led by what the note would be in each of `otherClefs`.
function clefReadChoices(rng, clef, letter, octave, otherClefs) {
  const misread = otherClefs.map((as) => [M.letterInClef(letter, octave, clef, as), "clef-anchor"]);
  const { choices: list, distractors } = taggedChoices(rng, letter, misread, M.LETTERS);
  return { choices: list, answer: letter, meta: { type: "clefRead", clef, letter, octave, otherClefs, distractors } };
}
function readNotesQuestion(rng, clef) {
  const c = clef || pick(rng, SCOPE[1].clefs);
  const [letter, octave] = pick(rng, READ_RANGES[c]);
  const n = M.spelled(letter, 0, octave);
  const spec = { clef: c, notes: [n], accidentals: "none" };
  return {
    prompt: `Name this note on the <b>${c} clef</b>:` + staffBlock(spec),
    a11yText: a11y(`Name this note on the ${c} clef.`, spec),
    ...clefReadChoices(rng, c, letter, octave, [c === "treble" ? "bass" : "treble"]),
    explanation: `This note is <b>${letter}</b> (${letter}${octave}) on the ${c} clef.`,
    audio: () => audio.note(n),
  };
}
// How a note beyond the staff is reached: which side, how many ledger lines,
// the letter of each line counting out from the staff, and whether the note
// sits on the last line or just past it.
function ledgerPlace(n, clef) {
  const top = N.topLine(clef), bottom = top - 8, d = M.diatonic(n);
  const below = d < bottom;
  const edge = below ? bottom : top;
  const count = Math.floor(Math.abs(d - edge) / 2);
  const step = below ? -2 : 2;
  const lines = Array.from({ length: count }, (_, i) => M.fromDiatonic(edge + step * (i + 1)).letter);
  return { side: below ? "below" : "above", count, lines, edgeLetter: M.fromDiatonic(edge).letter, onLine: (d - edge) % 2 === 0 };
}

function ledgerWords(count) { return count === 1 ? "one ledger line" : `${["", "", "two", "three", "four"][count]} ledger lines`; }

function ledgerExplanation(n, clef) {
  const p = ledgerPlace(n, clef);
  const way = p.side === "below" ? "down" : "up";
  const rest = p.onLine ? "and the note sits on the last of them" : `and the note hangs just ${p.side} the last one`;
  return `It needs ${ledgerWords(p.count)} ${p.side} the ${clef} staff. Ledger lines carry on the staff's own pattern of lines and spaces: counting ${way} from the ${p.side === "below" ? "bottom" : "top"} line (${p.edgeLetter}), the ledger lines are ${p.lines.join(", then ")}, ${rest}.`;
}

// Grade 2 reads notes up to two ledger lines from the staff; Grade 3 goes
// further.
function ledgerReadQuestion(rng, grade) {
  const c = pick(rng, SCOPE[grade].clefs.filter((k) => LEDGER_NOTES[grade][k]));
  const [letter, octave] = pick(rng, LEDGER_NOTES[grade][c]);
  const n = M.spelled(letter, 0, octave);
  const spec = { clef: c, notes: [n], accidentals: "none" };
  return {
    prompt: `Name this note on the <b>${c} clef</b>:` + staffBlock(spec),
    a11yText: a11y(`Name this note on the ${c} clef.`, spec),
    ...clefReadChoices(rng, c, letter, octave, [c === "treble" ? "bass" : "treble"]),
    explanation: `This note is <b>${letter}</b> (${letter}${octave}). ${ledgerExplanation(n, c)}`,
    audio: () => audio.note(n),
  };
}

// Grade 1 sharps and flats land on black keys: no E♯, B♯, C♭ or F♭.
const BLACK_KEY_SKIPS = { 1: ["E", "B"], "-1": ["C", "F"] };

// Grade 1: an accidental lasts until the bar line, applies only to its own
// line or space, and a natural cancels it. One note of a short passage is
// asked about: one that carries the accidental, one a natural cancels, or
// one in the next bar.
function accidentalReadQuestion(rng) {
  const clef = pick(rng, SCOPE[1].clefs);
  const pool = READ_RANGES[clef];
  const acc = pick(rng, [1, -1]);
  const [letter, octave] = pick(rng, pool.filter(([l]) => !BLACK_KEY_SKIPS[acc].includes(l)));
  const marked = M.spelled(letter, acc, octave);
  const others = pool.filter(([l]) => l !== letter);
  const other = () => { const [l, o] = pick(rng, others); return M.spelled(l, 0, o); };
  const plain = M.spelled(letter, 0, octave);
  const situation = pick(rng, ["carry", "cancel", "next-bar"]);
  let notes, barlines, timeSignature, asked, answer;
  if (situation === "next-bar") {
    timeSignature = "2/4";
    notes = [marked, other(), plain, other()];
    barlines = [1];
    asked = 2;
    answer = plain;
  } else {
    timeSignature = "4/4";
    const first = rng.int(0, 1);
    notes = [other(), other(), other(), situation === "carry" ? marked : plain];
    notes[first] = marked;
    barlines = [];
    asked = 3;
    answer = notes[3];
  }
  const spec = { clef, timeSignature, notes, barlines, accidentals: "bar", endBar: "final" };
  const name = (n) => M.spelledName(n);
  const sign = acc > 0 ? "sharp" : "flat";
  const why = {
    carry: `The ${sign} on the first ${letter} still applies: an accidental holds for the rest of its bar on that line or space, so this ${letter} is ${name(marked)} with no sign of its own.`,
    cancel: `The natural sign cancels the ${sign} written earlier in the bar, so this note is a plain ${letter}.`,
    "next-bar": `The bar line ends the ${sign}'s effect, so in the next bar ${letter} is plain again unless it is given its own sign.`,
  }[situation];
  const ordinal = ["first", "second", "third", "fourth"][asked];
  return {
    prompt: `What is the <b>${ordinal} note</b>?` + staffBlock(spec),
    a11yText: a11y(`What is the ${ordinal} note?`, spec),
    choices: choices(rng, name(answer), [name(marked), name(plain), name(M.spelled(letter, -acc, octave))].filter((x) => x !== name(answer)), 3),
    answer: name(answer),
    explanation: `<b>${name(answer)}.</b> ${why}`,
    audio: () => audio.sequence(notes),
  };
}

function altoClefQuestion(rng) {
  const [letter, octave] = pick(rng, ALTO_NOTES);
  const n = M.spelled(letter, 0, octave);
  const spec = { clef: "alto", notes: [n], accidentals: "none" };
  return {
    prompt: `Name this note written on the <b>alto clef</b>:` + staffBlock(spec),
    a11yText: a11y("Name this note on the alto clef.", spec),
    ...clefReadChoices(rng, "alto", letter, octave, ["treble", "bass"]),
    explanation: `Middle C (C4) sits on the centre line of the alto clef, so this note is <b>${letter}</b> (${letter}${octave}).`,
    audio: () => audio.note(n),
  };
}
const ENHARM_POOL = ["A", "B", "C", "D", "E", "F", "G", "A♭", "B♭", "D♭", "E♭", "G♭", "C♯", "F♯"];
// Choices led by the plain letter and, for a double accidental, the single one.
function enharmonicChoices(rng, e) {
  const from = M.parseSpelled(e.a);
  const tagged = [];
  if (from.accidental !== 0) tagged.push([poolPitch(ENHARM_POOL, M.spelled(from.letter, 0, 4)), "accidental-ignored"]);
  if (Math.abs(from.accidental) === 2) tagged.push([poolPitch(ENHARM_POOL, M.spelled(from.letter, from.accidental / 2, 4)), "double-accidental-single"]);
  const { choices: list, distractors } = taggedChoices(rng, e.b, tagged.filter(([c]) => c), ENHARM_POOL, { key: M.spelledPitchClass });
  return { choices: list, answer: e.b, meta: { type: "enharmonic", from: e.a, distractors } };
}

function enharmonicQuestion(rng) {
  const e = pick(rng, ENHARM);
  const [octA, octB] = e._oct || [4, 4];
  const noteA = M.parseSpelled(e.a, octA);
  const noteB = M.parseSpelled(e.b, octB);
  const spec = { clef: "treble", notes: [noteA, noteB], accidentals: "all" };
  return {
    prompt: `Which note is the same pitch (the <b>enharmonic equivalent</b>) as <b>${e.a}</b>?`,
    ...enharmonicChoices(rng, e),
    explanation: `<b>${e.a}</b> and <b>${e.b}</b> are enharmonic - the same key on the piano spelled differently: ${e.why}. The spelling you choose depends on the key: every scale must use one of each letter name, which sometimes forces double accidentals (e.g. the leading note of G# minor is F𝄪, not G).` + staffBlock(spec) + kbBlock([M.spelledToMidi(noteA), M.spelledToMidi(noteB)]),
    audio: () => audio.note(M.noteToMidi(e.play)),
  };
}

// Grade 3: transposing at the octave between treble and bass clef. The point
// is that an octave shift keeps every letter name; only the register moves.
function octaveTransposeQuestion(rng) {
  if (rng.bool(0.45)) {
    const correct = "only the octave - letter names and intervals stay the same";
    return {
      prompt: `When a melody is transposed up or down an <b>octave</b>, what changes?`,
      choices: choices(rng, correct, ["every letter name shifts up one", "the key signature changes", "the intervals between the notes change"]),
      answer: correct,
      explanation: `An octave is the 'same note higher' - the two pitches share a letter name and blend so completely they sound like one. So octave transposition leaves every letter and interval intact; only the register moves. That is exactly why a line sitting too high for the bass staff can be rewritten an octave down, or handed to the treble clef, without changing a single note name.`,
      meta: { type: "transpose" },
    };
  }
  return octaveRewriteQuestion(rng);
}
// Four clefs: read a note in treble/bass/alto/tenor.
function fourClefQuestion(rng) {
  const clef = pick(rng, CLEFS);
  let entry;
  if (clef === "alto") entry = pick(rng, ALTO_NOTES);
  else if (clef === "tenor") entry = pick(rng, TENOR_NOTES);
  else entry = pick(rng, READ_RANGES[clef]);
  const [letter, octave] = entry;
  const n = M.spelled(letter, 0, octave);
  const spec = { clef, notes: [n], accidentals: "none" };
  const hint = {
    treble: "the second line up is G", bass: "the second line down is F",
    alto: "the middle line is middle C", tenor: "the fourth line up is middle C",
  }[clef];
  return {
    prompt: `Name this note on the <b>${clef} clef</b>:` + staffBlock(spec),
    a11yText: a11y(`Name this note on the ${clef} clef.`, spec),
    ...clefReadChoices(rng, clef, letter, octave, CLEFS.filter((c) => c !== clef)),
    explanation: `On the ${clef} clef, ${hint}; this note is <b>${letter}</b> (${letter}${octave}).`,
    audio: () => audio.note(n),
  };
}

// Recognise a melody rewritten in another clef at the same pitch or a whole
// number of octaves away. Positions are diatonic steps (octave * 7 + letter);
// each clef's middle line anchors the range a melody may use on that stave.
const CLEF_MIDDLE = { treble: 4 * 7 + 6, alto: 4 * 7, tenor: 3 * 7 + 5, bass: 3 * 7 + 1 };
const fitsClef = (positions, clef, reach) => positions.every((p) => Math.abs(p - CLEF_MIDDLE[clef]) <= reach);

// Four diatonic positions moving by steps and skips, starting within `start`
// of the clef's middle line and turning back before passing `reach`.
function clefWalk(rng, clef, start, reach) {
  let p = CLEF_MIDDLE[clef] + rng.int(-start, start);
  const positions = [p];
  for (let i = 1; i < 4; i++) {
    const next = p + pick(rng, [-2, -1, 1, 2]);
    p = fitsClef([next], clef, reach) ? next : p - (next - p);
    positions.push(p);
  }
  return positions;
}
const OCTAVE_SHIFTS = [
  { steps: -14, label: "two octaves lower" },
  { steps: -7, label: "an octave lower" },
  { steps: 0, label: "at the same pitch" },
  { steps: 7, label: "an octave higher" },
  { steps: 14, label: "two octaves higher" },
];
function clefRewriteQuestion(rng) {
  const from = pick(rng, CLEFS);
  const to = pick(rng, CLEFS.filter((c) => c !== from));
  let positions;
  let shifts;
  // A 4-note walk spans at most 6 steps, so some octave shift always fits.
  do {
    positions = clefWalk(rng, from, 3, 4);
    shifts = OCTAVE_SHIFTS.filter((s) => fitsClef(positions.map((q) => q + s.steps), to, 6));
  } while (!shifts.length);
  const shift = pick(rng, shifts);
  const original = positions.map(M.fromDiatonic);
  const rewritten = positions.map((q) => M.fromDiatonic(q + shift.steps));
  const first = { clef: from, notes: original, accidentals: "none" };
  const second = { clef: to, notes: rewritten, accidentals: "none" };
  return {
    prompt: `The melody in the <b>${from} clef</b> is rewritten in the <b>${to} clef</b>. How does the rewrite compare in pitch?` + staffBlock(first) + staffBlock(second),
    a11yText: `The melody in the ${from} clef is rewritten in the ${to} clef. How does the rewrite compare in pitch? First stave: ${N.describe(first)} Second stave: ${N.describe(second)}`,
    choices: choices(rng, shift.label, OCTAVE_SHIFTS.map((s) => s.label)),
    answer: shift.label,
    explanation: `The first note is <b>${N.noteName(original[0])}</b> in the ${from} clef and <b>${N.noteName(rewritten[0])}</b> in the ${to} clef, so the rewrite sits <b>${shift.label}</b>. Anchor each clef on middle C (C4) to compare: a note can look higher on one stave and still sound lower.`,
    audio: () => audio.sequencePair(original, rewritten),
  };
}

// A treble melody around the middle line and a bass-clef version of it: an exact
// octave lower, at another octave, or an octave lower with one note changed.
const OCTAVE_REWRITES = [
  ...OCTAVE_SHIFTS.filter((s) => s.steps <= 0)
    .map((s) => ({ steps: s.steps, label: `the same melody ${s.label}`, changed: false })),
  { steps: -7, changed: true, label: "not the same melody: a note has changed" },
];
function octaveRewriteQuestion(rng) {
  const positions = clefWalk(rng, "treble", 2, 2);
  const r = pick(rng, OCTAVE_REWRITES);
  const shifted = positions.map((q) => q + r.steps);
  let changed = -1;
  if (r.changed) {
    changed = rng.int(1, 3);
    shifted[changed] += pick(rng, [-1, 1]);
  }
  const melody = positions.map(M.fromDiatonic);
  const rewrite = shifted.map(M.fromDiatonic);
  const treble = { clef: "treble", notes: melody };
  const bass = { clef: "bass", notes: rewrite };
  const names = (ns) => ns.map(N.noteName).join(" ");
  let why;
  if (r.changed) {
    why = `Note ${changed + 1} should be <b>${N.noteName(M.fromDiatonic(positions[changed] - 7))}</b> but is written as ${N.noteName(rewrite[changed])}: an octave transposition keeps every letter name, so one wrong letter means a different melody.`;
  } else {
    why = `${names(melody)} has become ${names(rewrite)}: every letter name is kept and only the octave number moves, so this is <b>${r.label}</b>. Middle C (C4) sits one ledger line above the bass staff and one below the treble staff; use it to compare the two clefs.`;
  }
  return {
    prompt: `The melody on the treble staff is rewritten in the bass clef. What is the rewrite?` + staffBlock(treble) + staffBlock(bass),
    a11yText: `The melody on the treble staff is rewritten in the bass clef. What is the rewrite? First stave: ${N.describe(treble)} Second stave: ${N.describe(bass)}`,
    choices: choices(rng, r.label, OCTAVE_REWRITES.map((x) => x.label)),
    answer: r.label,
    explanation: why,
    audio: () => audio.sequencePair(melody, rewrite),
    meta: { type: "transpose" },
  };
}
// Written-note choices led by the note transposed the wrong way.
function transposerChoices(rng, inst, concert, written, pool) {
  const answer = M.spelledName(written);
  const wrongWay = poolPitch(pool, M.transpose(concert, inst.number, inst.quality, -1));
  const { choices: list, distractors } = taggedChoices(rng, answer, wrongWay ? [[wrongWay, "transposer-direction"]] : [], pool, { key: M.spelledPitchClass });
  return {
    choices: list, answer,
    meta: { type: "transposer", instrument: inst.name, concert: M.spelledName(concert, { unicode: false }), number: inst.number, quality: inst.quality, distractors },
  };
}

function transposeInstrumentQuestion(rng) {
  const inst = pick(rng, TRANSPOSERS);
  const concert = M.parseSpelled(pick(rng, ["C", "D", "E", "F", "G", "A", "Bb", "Eb"]), 4);
  // Written pitch is the interval ABOVE concert (sound is below written).
  const written = M.transpose(concert, inst.number, inst.quality, +1);
  const pool = ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "F#", "Ab", "Db"];
  return {
    prompt: `A <b>${inst.name}</b> ${inst.blurb}. To sound concert <b>${M.spelledName(concert)}</b>, what note must be <i>written</i> for the player?`,
    ...transposerChoices(rng, inst, concert, written, pool),
    explanation: `Since the instrument sounds lower than written, you write <i>higher</i> by the same interval: a ${inst.quality} ${M.ordinal(inst.number)} above ${M.spelledName(concert)} is <b>${M.spelledName(written)}</b>. Transposing instruments exist because 18th-century horns and trumpets were built for a single key and changed key by swapping crooks (extra lengths of tubing), while clarinettists switched between instruments in C, B♭ and A. Either way the fingering for a written note stayed the same, and when valves and keywork arrived, the notation convention stayed too.`,
  };
}

// Transpose a single note up/down by a named interval.
function transposeIntervalQuestion(rng) {
  const root = M.parseSpelled(pick(rng, ["C", "D", "E", "F", "G", "A", "Bb", "Eb"]), 4);
  const [num, qual] = pick(rng, [[2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [5, "perfect"], [6, "major"]]);
  const dir = rng.bool() ? 1 : -1;
  const result = M.transpose(root, num, qual, dir);
  const word = dir === 1 ? "up" : "down";
  const pool = ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "Ab", "Db", "F#", "C#", "G#"];
  // Show the two notes in ascending order so the staff reads naturally.
  const [lo, hi] = dir === 1 ? [root, result] : [result, root];
  const spec = { clef: "treble", notes: [lo, hi] };
  return {
    prompt: `Transpose <b>${M.spelledName(root)}</b> <b>${word}</b> by ${aOrAn(qual)} <b>${qual} ${M.ordinal(num)}</b>. What is the new note?`,
    choices: choices(rng, M.spelledName(result), pool, 4, { excludeEnharmonic: true }),
    answer: M.spelledName(result),
    explanation: `A ${qual} ${M.ordinal(num)} ${word} from ${M.spelledName(root)} is <b>${M.spelledName(result)}</b> - count ${num} letter names ${word}, then adjust the accidental for the exact quality.` + staffBlock(spec),
  };
}

const api = { readNotesQuestion, ledgerReadQuestion, accidentalReadQuestion, ledgerPlace, ledgerWords, ledgerExplanation, BLACK_KEY_SKIPS, altoClefQuestion, enharmonicQuestion, octaveTransposeQuestion,
  fourClefQuestion, clefRewriteQuestion, transposeInstrumentQuestion, transposeIntervalQuestion };

export default api;
