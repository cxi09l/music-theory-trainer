/* content/helpers.js - authoring helpers for the content files.
 *
 * `Q` and `QM` wire a generator to its learning objective (core/objectives.js);
 * the rest are the rng-threaded choice builders and the staff, keyboard and
 * plain-text (a11y) helpers that generators share.
 *
 * Default export: the helpers, which the content files import. Only
 * content/index.js publishes the content tree the rest of the app reads.
 */
import M from "../music.js";
import O from "../core/objectives.js";
import N from "../notation.js";
import givesAway from "../core/gives-away.js";

function Q(id, title, strand, taskKind, difficulty, generator) {
  return O.wrap(O.define(id, title, strand, taskKind, difficulty), generator);
}

// `select` picks a generator's index from the rng, or is an array of
// relative weights, one per generator.
function QM(generators, select) {
  if (!Array.isArray(select)) return O.mix(generators, select);
  const indices = generators.map((_, i) => i);
  return O.mix(generators, (rng) => rng.pickWeighted(indices, (i) => select[i]));
}

// --- Authoring helpers (all rng-threaded) ------------------------------

function pick(rng, arr) { return rng.pick(arr); }

// A stage's drills mostly ask what that stage adds: this share of draws comes
// from its `added` scope, the rest from the whole cumulative list, so earlier
// material is still revised.
const ADDED_SHARE = 0.5;
function pickAdded(rng, all, added) {
  return rng.bool(ADDED_SHARE) && added.length ? pick(rng, added) : pick(rng, all);
}

// n answer choices including the correct one plus distinct distractors.
// Pass excludeEnharmonic: true for questions whose answer is a specific
// note/pitch, so no two choices sound the same: F# is never a "wrong" choice
// beside Gb, and C# and Db never both appear, which would mark both wrong.
function choices(rng, correct, distractors, n = 4, { excludeEnharmonic = false } = {}) {
  const key = excludeEnharmonic ? M.pitchClass : undefined;
  return tieredChoices(rng, correct, [distractors], { n, key });
}

// Up to n - 1 distractors taken tier by tier, so the first tiers (the closest
// relatives of the answer) are used up before the later ones are touched.
// Choices with the same `key` count as the same choice.
function tieredChoices(rng, correct, tiers, { n = 4, key = (d) => d } = {}) {
  const out = [];
  const taken = new Set([key(correct)]);
  for (const tier of tiers) {
    for (const d of rng.shuffle([...new Set(tier)])) {
      if (out.length >= n - 1) break;
      if (taken.has(key(d))) continue;
      taken.add(key(d));
      out.push(d);
    }
  }
  return rng.shuffle([correct, ...out]);
}

// Choices that offer the wrong answers a known misconception produces before
// any others. `tagged` is [[choice, misconceptionId]]; the tags of those
// that make it onto the list go in `distractors` for core/diagnose.js.
function taggedChoices(rng, correct, tagged, rest, { n = 4, key = (d) => d } = {}) {
  const list = tieredChoices(rng, correct, [tagged.map(([c]) => c), rest], { n, key });
  return { choices: list, distractors: tagsOn(list, correct, tagged) };
}

function tagsOn(list, correct, tagged) {
  const distractors = {};
  tagged.forEach(([c, id]) => { if (c !== correct && list.includes(c) && !(c in distractors)) distractors[c] = id; });
  return distractors;
}

// Says what each wrong choice of `q` really is or would mean, as a hint for a
// learner who picks it: noteOf(choice) gives HTML, or nothing. A note that
// would name the answer is left out.
function withNotes(q, noteOf) {
  const notes = q.choices.filter((c) => c !== q.answer).map((c) => [c, noteOf(c)])
    .filter(([c, note]) => note && !givesAway.namesAnswer(note, q, c));
  return notes.length ? Object.assign(q, { meta: { ...q.meta, choiceNotes: Object.fromEntries(notes) } }) : q;
}

// A question answered by choosing one of several staves. The first of
// `options` ({ spec, note }) is right; `note` hints at what is wrong with each
// of the others. Options that draw the same stave count once.
function staveChoices(rng, q, options, n = 4) {
  const notes = new Map();
  options.forEach(({ spec, note }) => {
    const html = N.staffHTML(spec);
    if (!notes.has(html) && notes.size < n) notes.set(html, note);
  });
  const list = [...notes.keys()];
  return withNotes({ ...q, choices: rng.shuffle(list), answer: list[0] }, (c) => notes.get(c));
}

// Question fields asking `ask` (HTML) about the staff of `spec`.
function asked(ask, spec) {
  return { prompt: ask + staffBlock(spec), a11yText: a11y(N.plainText(ask), spec) };
}

const indicesWhere = (list, test) => list.flatMap((x, i) => (test(x, i) ? [i] : []));

// A note's name, with a natural sign where it has no other.
const nameWithSign = (n) => (n.accidental ? M.spelledName(n) : `${n.letter}♮`);

// A statement to judge, with any staves it is about.
function trueOrFalse(statement, isTrue, specs, rest) {
  return {
    prompt: `True or false? ${statement}` + specs.map(staffBlock).join(""),
    a11yText: [`True or false? ${N.plainText(statement)}`, ...specs.map((s) => s.label || N.describe(s))].join(" "),
    choices: ["True", "False"],
    answer: isTrue ? "True" : "False",
    ...rest,
  };
}

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
// "the 2nd and 5th notes", from indices.
const notesAt = (places) => `the ${M.andList(places.map((i) => ORDINALS[i]))} note${places.length > 1 ? "s" : ""}`;

function poolPitch(pool, note) {
  return pool.find((x) => M.sameSound(M.parseSpelled(x), note));
}

function staffBlock(spec) {
  return `<div class="staff-wrap">${N.staffHTML(spec)}</div>`;
}

function kbBlock(midiSet) {
  return `<div class="kb-wrap">${N.keyboardHTML(midiSet)}</div>`;
}

// Plain-text alternative for a staff-bearing prompt.
function a11y(text, spec) {
  return text + " " + (spec.label || N.describe(spec));
}

function keyName(key) { return M.spelledName(M.parseSpelled(key)); }

const aOrAn = M.aOrAn;

const cap = (s) => s[0].toUpperCase() + s.slice(1);

const sigCount = M.sigCount;

// "F♯ C♯ G♯"
function sigOrder(sig) { return sig.accidentals.map((l) => l + (sig.type === "sharp" ? "♯" : "♭")).join(" "); }

// An interval's two notes as a subject for meta.about.
const notePair = (low, high) => `${M.spelledName(low)} up to ${M.spelledName(high)}`;

function noteList(notes) { return notes.map((n) => M.spelledName(n)).join("-"); }

// `bass` plus a note at each [number, quality] interval above it.
function stack(bass, intervals) {
  return [bass, ...intervals.map(([num, qual]) => M.transpose(bass, num, qual))];
}

// Move a chord by whole octaves so its lowest note is `floor` or up to a 7th above.
function placeFrom(notes, floor) {
  const k = Math.ceil((M.diatonic(floor) - M.diatonic(notes[0])) / 7);
  return notes.map((n) => M.spelled(n.letter, n.accidental, n.octave + k));
}
const TREBLE_CHORD_FLOOR = M.spelled("B", 0, 3);

// A chord and the chord it moves to, as one sound for audio().events().
const resolving = (chord, next) => [{ at: 0, beats: 2.4, notes: chord }, { at: 2.6, beats: 2.4, notes: next }];

// Move a spelled note `steps` diatonic steps (accidental reset), for seeding a
// start position a little away from the target so there is something to do.
function diatonicShift(n, steps) { return M.fromDiatonic(M.diatonic(n) + steps); }

// The note `step` letters from `n`, inflected by the key signature.
function stepInKey(n, step, sig) {
  const t = diatonicShift(n, step);
  return M.spelled(t.letter, M.keyAccidental(sig, t.letter), t.octave);
}

function phrase(rng, n, extra) {
  const start = diatonicShift(M.spelled("E", 0, 4), rng.int(0, 5));
  const dir = rng.bool() ? 1 : -1;
  return Array.from({ length: n }, (_, i) => Object.assign(diatonicShift(start, dir * [0, 1, 2, 1, 0, 1][i]), extra ? extra(i) : {}));
}

// Two crotchet-minim bars with a curve between bars: a tie (same pitch) or a
// slur (a step apart).
function tieSpec(rng, slur) {
  const n = phrase(rng, 3);
  const held = Object.assign({}, n[1], { duration: "h" });
  const next = slur ? diatonicShift(n[1], 1) : n[1];
  return {
    clef: "treble", timeSignature: "3/4", barlines: [1],
    notes: [n[0], slur ? held : Object.assign(held, { tieToNext: true }), next, Object.assign({}, n[2], { duration: "h" })],
    slurs: slur ? [[1, 2]] : [],
    label: `Treble clef, time signature 3/4. A curved line joins ${N.noteName(held)} in the first bar to ${N.noteName(next)} in the second.`,
  };
}

// `length` diatonic positions moving by steps and skips, starting within
// `start` of the clef's middle line and turning back before passing `reach`.
function clefWalk(rng, clef, start, reach, length = 4) {
  const middle = N.middleLine(clef);
  let p = middle + rng.int(-start, start);
  const positions = [p];
  for (let i = 1; i < length; i++) {
    const next = p + pick(rng, [-2, -1, 1, 2]);
    p = Math.abs(next - middle) <= reach ? next : p - (next - p);
    positions.push(p);
  }
  return positions;
}

// Notes of a key by diatonic step, spelled from its major or harmonic minor
// scale, and the scale degree (1-7) of any step.
function keyPitches(key, mode) {
  const scale = M.keyScale(key, mode, 3);
  const spelling = Object.fromEntries(scale.slice(0, 7).map((n) => [n.letter, n.accidental]));
  const tonic = M.diatonic(scale[0]);
  return {
    at: (d) => { const n = M.fromDiatonic(d); return M.spelled(n.letter, spelling[n.letter], n.octave); },
    degree: (d) => (((d - tonic) % 7) + 7) % 7 + 1,
  };
}

// The scale degrees (1-7) of the triad on `root`, root first.
const triadDegrees = (root) => [0, 2, 4].map((step) => ((root - 1 + step) % 7) + 1);

// A melody's next-note function: steps and small leaps in the key, starting
// on a note of the tonic triad near `centre`, turning back before it strays
// more than `reach` steps from it.
function keyWalk(rng, pitches, centre, reach) {
  let d = centre + rng.int(-2, 2);
  while (![1, 3, 5].includes(pitches.degree(d))) d += 1;
  return () => {
    const out = pitches.at(d);
    const step = pick(rng, [-2, -1, -1, 1, 1, 2, 3, -3]);
    d = Math.abs(d + step - centre) <= reach ? d + step : d - step;
    return out;
  };
}

// Sets each item's `lvl` to the grade `table` ({ grade: [keys] }) lists it
// under: Infinity when no grade does.
function stampGrades(items, table, keyOf) {
  const gradeOf = new Map(Object.entries(table).flatMap(([g, names]) => names.map((name) => [name, +g])));
  items.forEach((item) => { item.lvl = gradeOf.get(keyOf(item)) ?? Infinity; });
}

// Why one octave of a melodic minor scale has the 6th and 7th it does, naming
// them; `notes` are in the order written.
function melodicMinorWhy(notes, descending) {
  const tonic = M.spelledName(notes[0]);
  const [sixth, seventh] = (descending ? [2, 1] : [5, 6]).map((i) => `<b>${M.spelledName(notes[i])}</b>`);
  return descending
    ? `Coming down, the line moves away from the upper ${tonic} and needs no leading note, so ${tonic} melodic minor uses ${seventh} and ${sixth}, the same notes as ${tonic} natural minor.`
    : `Going up, ${tonic} melodic minor has ${seventh} as its leading note, a semitone below ${tonic}, and ${sixth} before it, so there is no augmented 2nd between the two.`;
}

const api = { Q, QM, pick, pickAdded, choices, tieredChoices, taggedChoices, tagsOn, withNotes, staveChoices, asked, indicesWhere, nameWithSign, trueOrFalse, ORDINALS, notesAt, plain: N.plainText, poolPitch, staffBlock,
  kbBlock, a11y, keyName, aOrAn, andList: M.andList, clefWalk, cap, sigCount, sigOrder, noteList, notePair, stack, placeFrom,
  TREBLE_CHORD_FLOOR, resolving, diatonicShift, stepInKey, phrase, tieSpec, keyPitches, keyWalk, triadDegrees, stampGrades,
  melodicMinorWhy };

export default api;
