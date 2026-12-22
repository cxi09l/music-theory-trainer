/* content/generators/pitch-forms.js - note-reading questions in the forms a
 * written exam sets them: pairs to compare, clefs to supply, and bars to
 * compare across clefs and transpositions.
 *
 * Each takes the seeded rng and a grade and draws on everything WRITTEN_SCOPE
 * gives that grade. content/exam-forms.js says which skills ask them.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import notationData from "../data/notation.js";
import notation from "./notation.js";

const { pick, choices, withNotes, staveChoices, trueOrFalse, notesAt, staffBlock, a11y, aOrAn, clefWalk, keyPitches, keyWalk, plain } = helpers;
const { LEDGER_NOTES } = notationData;
const { placeWords, fitsClef, OCTAVE_SHIFTS, G5_TRANSPOSERS, BLACK_KEY_SKIPS, CLEF_NOTES } = notation;
const SCOPE = curriculum.WRITTEN_SCOPE;

const toNote = ([letter, octave]) => M.spelled(letter, 0, octave);
// The notes a grade reads in a clef: those it adds beyond the staff, or the
// clef's usual range.
function readingNotes(grade, clef) {
  const ledger = LEDGER_NOTES[grade] && LEDGER_NOTES[grade][clef];
  return (ledger || CLEF_NOTES[clef]).map(toNote);
}

// How far below (or above) middle C each clef of a pair is asked to read, in
// diatonic steps, by the ledger lines the grade allows.
const PAIR_REACH = { 2: 4, 3: 7, 4: 7, 5: 7 };
const MIDDLE_C = M.diatonic(M.spelled("C", 0, 4));

function withSign(rng, n) {
  const signs = [-1, 0, 1].filter((acc) => !(BLACK_KEY_SKIPS[acc] || []).includes(n.letter));
  return M.spelled(n.letter, pick(rng, signs), n.octave);
}

// Two notes close in pitch, in one clef at Grade 1 and in two after it.
function pairQuestion(rng, grade) {
  const { clefs } = SCOPE[grade];
  const [one, two] = grade === 1 ? Array(2).fill(pick(rng, clefs)) : rng.shuffle(clefs.slice()).slice(0, 2);
  let a, b;
  do {
    a = withSign(rng, grade === 1 ? toNote(pick(rng, CLEF_NOTES[one])) : M.fromDiatonic(MIDDLE_C + rng.int(-PAIR_REACH[grade], PAIR_REACH[grade])));
    b = withSign(rng, M.fromDiatonic(M.diatonic(a) + rng.int(-1, 1)));
  } while (M.spelledToMidi(a) === M.spelledToMidi(b));
  const higher = M.spelledToMidi(b) > M.spelledToMidi(a);
  const claimHigher = rng.bool();
  const gap = Math.abs(M.spelledToMidi(b) - M.spelledToMidi(a));
  const specs = one === two ? [{ clef: one, notes: [a, b], accidentals: "all" }]
    : [{ clef: one, notes: [a], accidentals: "all" }, { clef: two, notes: [b], accidentals: "all" }];
  return trueOrFalse(`The second note sounds <b>${claimHigher ? "higher" : "lower"}</b> than the first.`, claimHigher === higher, specs, {
    explanation: `The first note is <b>${M.spelledNoteName(a)}</b> and the second is <b>${M.spelledNoteName(b)}</b>, which is ${M.semitoneCount(gap)} ${higher ? "higher" : "lower"}. Middle C is C4.`,
    audio: () => audio.sequence([a, b]),
  });
}

// A note on a staff with no clef: which clef gives it the letter named?
function clefForNoteQuestion(rng, grade) {
  const { clefs } = SCOPE[grade];
  const clef = pick(rng, clefs);
  const n = pick(rng, readingNotes(grade, clef));
  const spec = { clef, hideClef: true, notes: [n], accidentals: "none", label: `A staff with no clef and one note, ${placeWords(n, clef)}.` };
  const letterIn = (c) => M.letterInClef(n.letter, n.octave, clef, c);
  return withNotes({
    prompt: `Which clef makes this note <b>${n.letter}</b>?` + staffBlock(spec),
    a11yText: a11y(`Which clef makes this note ${n.letter}?`, spec),
    choices: choices(rng, `${clef} clef`, clefs.map((c) => `${c} clef`)),
    answer: `${clef} clef`,
    explanation: `With the <b>${clef} clef</b>, the note ${placeWords(n, clef)} is ${n.letter}.` + staffBlock({ ...spec, hideClef: false, label: undefined }),
    audio: () => audio.note(n),
  }, (c) => `With the ${c}, this note is <b>${letterIn(c.split(" ")[0])}</b>.`);
}

const shiftOf = (steps) => OCTAVE_SHIFTS.find((s) => s.steps === steps);
const compared = (steps) => { const { label } = shiftOf(steps); return `${label} ${label.startsWith("at") ? "as" : "than"}`; };
const barOf = (clef, positions) => ({ clef, notes: positions.map(M.fromDiatonic), accidentals: "none" });

// Three bars of one melody in different clefs and octaves, and a statement
// about how two of them compare.
function compareBarsQuestion(rng, grade) {
  const { clefs } = SCOPE[grade];
  let bars;
  do {
    const clef = pick(rng, clefs);
    const melody = clefWalk(rng, clef, 3, 4);
    bars = [{ clef, steps: 0, positions: melody }, ...[1, 2].map(() => {
      const steps = pick(rng, [-7, 0, 7]);
      return { clef: pick(rng, clefs), steps, positions: melody.map((p) => p + steps) };
    })];
  } while (bars.some((b) => !fitsClef(b.positions, b.clef, 6)) || new Set(bars.map((b) => b.clef + b.steps)).size < 3
    || new Set(bars.map((b) => b.clef)).size < 2);
  const [x, y] = rng.shuffle([0, 1, 2]).slice(0, 2);
  const steps = bars[x].steps - bars[y].steps;
  const isTrue = rng.bool();
  const claim = isTrue ? steps : pick(rng, [-7, 0, 7].filter((s) => s !== steps));
  const name = (i) => `<b>${"ABC"[i]}</b>`;
  const first = (i) => N.noteName(M.fromDiatonic(bars[i].positions[0]));
  const specs = bars.map((b, i) => ({ ...barOf(b.clef, b.positions), label: `Bar ${"ABC"[i]}: ${N.describe(barOf(b.clef, b.positions))}` }));
  const q = trueOrFalse(`Bar ${name(x)} is ${compared(claim)} bar ${name(y)}.`, isTrue, specs, {
    explanation: `Bar ${name(x)} starts on ${first(x)} and bar ${name(y)} on ${first(y)}, so bar ${name(x)} is <b>${compared(steps)}</b> bar ${name(y)}. Middle C is C4.`,
    audio: () => audio.sequencePair(specs[x].notes, specs[y].notes),
  });
  q.prompt = `True or false? Bar ${name(x)} is ${compared(claim)} bar ${name(y)}.` + specs.map((s, i) => `<p>${name(i)}</p>${staffBlock(s)}`).join("");
  return q;
}

// Which bar is the given one moved by an octave?
function octaveCopyQuestion(rng, grade) {
  const { clefs } = SCOPE[grade];
  const clefFor = (positions) => { const fit = clefs.filter((c) => fitsClef(positions, c, 6)); return fit.length ? pick(rng, fit) : null; };
  const dir = pick(rng, [-1, 1]);
  let from, melody, options;
  do {
    from = pick(rng, clefs);
    melody = clefWalk(rng, from, 3, 4);
    const moved = (steps) => melody.map((p) => p + steps);
    const slipped = (at) => moved(7 * dir).map((p, i) => (i === at ? p + pick(rng, [-1, 1]) : p));
    options = [
      { positions: moved(7 * dir) },
      ...rng.shuffle([1, 2, 3]).slice(0, 2).map((at) => ({ positions: slipped(at), note: "One note has moved by the wrong distance. Name the notes in both bars." })),
      ...[0, -7 * dir, 14 * dir].map((steps) => ({ positions: moved(steps), note: `This bar is ${compared(steps)} the original.` })),
    ].map((o) => ({ ...o, clef: clefFor(o.positions) }));
  } while (!options[0].clef);
  const original = barOf(from, melody);
  const word = dir < 0 ? "lower" : "higher";
  const drawn = options.filter((o) => o.clef && !(o.clef === from && o.positions.every((p, i) => p === melody[i])));
  const start = drawn[0].positions[0];
  return staveChoices(rng, {
    prompt: `Which bar is this one rewritten <b>an octave ${word}</b>?` + staffBlock(original),
    a11yText: a11y(`Which bar is this one rewritten an octave ${word}?`, original),
    explanation: `The original starts on ${N.noteName(M.fromDiatonic(melody[0]))}, so the copy starts on <b>${N.noteName(M.fromDiatonic(start))}</b> and keeps every letter name after it. Middle C is C4.`,
    audio: () => audio.sequencePair(original.notes, drawn[0].positions.map(M.fromDiatonic)),
  }, drawn.map((o) => ({ spec: barOf(o.clef, o.positions), note: o.note })));
}

// A bar and its transposition for an instrument, with one thing wrong in it.
function transposedMistakeQuestion(rng) {
  const { majorKeys, minorKeys } = SCOPE[5];
  const keysOf = { major: majorKeys, minor: minorKeys };
  const inst = pick(rng, G5_TRANSPOSERS);
  const up = rng.bool();
  const move = (n) => M.transpose(n, inst.number, inst.quality, up ? 1 : -1);
  const moveKey = (key) => M.spelledName(move(M.parseSpelled(key)), { unicode: false });
  const mode = pick(rng, ["major", "minor"]);
  const key = pick(rng, keysOf[mode].filter((k) => keysOf[mode].includes(moveKey(k))));
  const target = moveKey(key);
  const centre = N.middleLine("treble") + (up ? -2 : 1);
  const melody = Array.from({ length: 5 }, keyWalk(rng, keyPitches(key, mode), centre, 4));
  const right = melody.map(move);
  const wrongAt = rng.int(-1, 4);
  const shown = right.map((n, i) => (i !== wrongAt ? n : pick(rng, [
    { ...M.fromDiatonic(M.diatonic(n) + pick(rng, [-1, 1])), accidental: 0 },
    M.spelled(n.letter, n.accidental > 0 ? n.accidental - 1 : n.accidental < 0 ? n.accidental + 1 : pick(rng, [-1, 1]), n.octave),
  ])));
  const sig = M.keySignature(target, mode);
  const others = keysOf[mode].map((k) => M.keySignature(k, mode)).filter((s) => Math.abs(s.count - sig.count) === 1);
  const first = { clef: "treble", keySignature: M.keySignature(key, mode), notes: melody };
  const second = { clef: "treble", keySignature: wrongAt < 0 ? pick(rng, others) : sig, notes: shown };
  const place = (i) => (i < 0 ? "the key signature" : notesAt([i]));
  const interval = `${aOrAn(inst.quality)} ${inst.quality} ${M.ordinal(inst.number)}`;
  const text = up
    ? `The first bar is at concert pitch. The second is the same bar written for the <b>${inst.name}</b>, ${interval} higher, with one mistake. What is wrong?`
    : `The first bar is written for the <b>${inst.name}</b>. The second is the same bar at concert pitch, ${interval} lower, with one mistake. What is wrong?`;
  return withNotes({
    prompt: text + staffBlock(first) + staffBlock(second),
    a11yText: `${plain(text)} First bar: ${N.describe(first)} Second bar: ${N.describe(second)}`,
    choices: choices(rng, place(wrongAt), [-1, 0, 1, 2, 3, 4].map(place)),
    answer: place(wrongAt),
    explanation: (wrongAt < 0
      ? `The key moves with the notes: ${interval} ${up ? "above" : "below"} ${helpers.keyName(key)} ${mode} is <b>${helpers.keyName(target)} ${mode}</b>, which has ${sig.count ? M.sigCount(sig) : "no sharps or flats"}.`
      : `${M.spelledName(melody[wrongAt])} moved ${up ? "up" : "down"} ${interval} is <b>${M.spelledName(right[wrongAt])}</b>, not ${M.spelledName(shown[wrongAt])}.`)
      + staffBlock({ ...second, keySignature: sig, notes: right }),
    audio: () => audio.sequencePair(melody, right),
    meta: { transposingKey: inst.key },
  }, (c) => {
    if (c === place(-1)) return `Move the key ${up ? "up" : "down"} by the same interval as the notes, and this signature is right.`;
    const i = [0, 1, 2, 3, 4].find((k) => place(k) === c);
    return `${M.spelledName(melody[i])} moved ${up ? "up" : "down"} ${interval} is ${M.spelledName(right[i])}, so that note is right.`;
  });
}

const api = { pairQuestion, clefForNoteQuestion, compareBarsQuestion, octaveCopyQuestion, transposedMistakeQuestion };

export default api;
