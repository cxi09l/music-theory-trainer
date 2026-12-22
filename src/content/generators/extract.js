/* content/generators/extract.js - question sets on one extract.
 *
 * A set prints eight bars of music in a key, with a tempo word, dynamics and
 * the usual signs, and asks questions about it in turn, as the music-in-context
 * section of a theory paper does. SECTION says, grade by grade, how many parts
 * a set asks, in which answer formats, and what kind of extract it prints: a
 * melody, a passage for a named orchestral instrument (in that instrument's
 * clef), or a piano piece on two staves.
 *
 * Every part starts as a fact read off the extract: a question form, a
 * sentence with a blank, the true answer and some verifiably false ones. The
 * format decides how it is asked: picked from a list, completed as a
 * sentence, judged true or false, or answered with a number.
 *
 * The music is a period from the harmonised phrase engine
 * (content/aural/phrase-engine.js): a four-bar phrase that comes to rest on
 * the dominant, answered by one that closes on the tonic, over a chord plan.
 * The rhythm is the grade's own, bar by bar from rhythm-build's composeBar;
 * the engine fits its tune to it, and for piano its accompaniment becomes the
 * left hand. It prints as two systems of four bars.
 *
 * Some melody and piano sets print real music instead (REAL_SHARE of them,
 * when the grade has an excerpt that fits): eight bars of the real-music
 * corpus from content/generators/extract-real.js. The prompt says the music is
 * real; its credit is the whole set's explanation, shown once every part is
 * answered, since a work's title or a transposition can name the key.
 * Its markings are the composer's, kept where the grade knows them; the
 * phrase, period and cadence facts, which read the engine's plan, are not
 * asked of it.
 *
 * The extract is a score: the melody's events with its bars, slurs, hairpins
 * and tuplets and the signs written on its notes, an optional left hand
 * (`lh`, whose events may be chords: `notes`, lowest first) for piano, the
 * key, metre and any named instrument, and the engine's `harmony`. The facts
 * read only the score (readFeatures finds its signs); only the cadence fact
 * reads `harmony`.
 *
 * Some parts at Grades 4-5 offer bars on a stave as their choices: one bar of
 * the melody rewritten in another clef, an octave away, or at twice or half
 * its note values, beside versions that differ.
 *
 * The question carries `extract.parts`, each part a prompt with its own
 * choices, answer and explanation; ui/quiz/extract.js asks them one by one.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";
import rhythmBuild from "./rhythm-build.js";
import terminology from "./terminology.js";
import intervals from "./intervals.js";
import signsData from "../data/signs.js";
import ornamentsData from "../data/ornaments.js";
import instrumentsData from "../data/instruments.js";
import phraseEngine from "../aural/phrase-engine.js";
import excerpts from "../aural/excerpts.js";
import real from "./extract-real.js";

const { pick, tieredChoices, staffBlock, keyName, cap, aOrAn, keyPitches, notePair } = helpers;
const { pickScopeKey, gradeKeys, keyLabel } = buildTasks;
const { composeBar, flatten } = rhythmBuild;
const { termMeaningQuestion, termSubjects, signSubjects, termsUpTo, signsUpTo, writtenForm, withSign, passageKindQuestion, PASSAGE_INSTRUMENTS } = terminology;
const { intervalNumberChoices, intervalChoices: nameChoices } = intervals;
const { SIGNS } = signsData;
const { ORNAMENTS } = ornamentsData;
const { SOUNDING_RANGES } = instrumentsData;
const { generatePhrase, melodicFaults, spellNote } = phraseEngine;
const SCOPE = curriculum.WRITTEN_SCOPE;

// The music-in-context section, grade by grade, from the qualification
// specification and the sample papers. One part is one mark: 5 at Grades
// 1-3 and 10 at Grades 4-5. `formats` lists the parts in the order a set asks
// them: "trueFalse" judges a statement, "pick" ticks one answer, "complete"
// chooses the ending of a sentence and "number" answers with a count or a bar
// number. Every sample asks about the key and the metre only inside other
// questions, so no part is reserved for them.
const SECTION = {
  1: { kinds: ["melody"], formats: ["trueFalse", "pick", "complete", "complete", "complete"] },
  2: { kinds: ["melody"], formats: ["trueFalse", "number", "complete", "complete", "complete"] },
  3: { kinds: ["melody"], formats: ["pick", "trueFalse", "complete", "complete", "complete"] },
  4: {
    kinds: ["melody", "passage"],
    formats: ["number", "number", "number", "number", "number", "trueFalse", "trueFalse", "trueFalse", "pick", "pick"],
  },
  5: {
    kinds: ["piano", "passage"],
    formats: ["pick", "trueFalse", "trueFalse", "trueFalse", "trueFalse", "trueFalse", "pick", "number", "number", "number"],
  },
};

// What each extract kind is called, the topic a set on it must include, and
// how the set introduces it.
const EXTRACT_KINDS = {
  melody: { noun: "melody", intro: (ext) => `Read this melody${ext.excerpt ? " from a real piece of music" : ""},` },
  passage: { noun: "passage", needs: "instrument", intro: (ext) => `This passage is for the <b>${ext.player.inst.name}</b>. Read it,` },
  piano: { noun: "music", line: "right-hand part", needs: "instrument", intro: (ext) => `This music is for piano${ext.excerpt ? ", arranged from a real piece" : ""}. Read it,` },
};

// The melody stays within this many steps of the clef's middle line: on the
// stave, or a ledger line beyond it.
const REACH = 5;
const BARS = 8;
const HALF = BARS / 2;
const ORDINAL_POSITION = ["first", "second", "third"];
const NUMBER_WORD = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 9: "nine", 12: "twelve" };
const MAX_ATTEMPTS = 40;
const REAL_SHARE = 0.5;
// The most a part asks the candidate to count.
const MAX_COUNT = 9;
const MOST_PER_BAR = 9;
// The most columns a stave of one system may hold and still print legibly
// across a page.
const MOST_PER_SYSTEM = 34;
const T = RM.TICKS_PER_CROTCHET;
// The left hand's chords stay on the bass stave: the highest is B3, the
// space above its top line.
const BASS_CEILING = 59;

// One-beat figures that show a value a grade adds, by the beat they fill: a
// quaver triplet (Grade 2), demisemiquavers (Grade 3), the double-dotted
// quaver (Grade 4) and the duplet (Grade 4). Tuplets fit `notes` quavers into
// the time of `occupied`.
const FIGURES = [
  { grade: 2, beat: T, events: [["8"], ["8"], ["8"]], tuplet: { notes: 3, occupied: 2 } },
  { grade: 3, beat: T, events: [["16"], ["32"], ["32"], ["8"]] },
  { grade: 3, beat: T, events: [["8", 1], ["32"], ["32"]] },
  { grade: 4, beat: T, events: [["8", 2], ["32"]] },
  { grade: 4, beat: 1.5 * T, events: [["8"], ["8"]], tuplet: { notes: 2, occupied: 3 } },
];

// --- The extract ------------------------------------------------------------

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const barNumbers = (ext) => range(1, ext.barCount);
const headsOf = (e) => e.notes || [e.note];
const groupTicks = (g) => g.reduce((t, e) => t + RM.valueTicks(e.duration, e.dots), 0);

// Bar numbers (from 1) and each bar's first event index for flattened bars.
function withBars(flat) {
  const starts = [0].concat(flat.barlines.map((i) => i + 1));
  let bar = 0;
  const barOf = flat.events.map((_, i) => (starts[bar] === i ? ++bar : bar));
  return Object.assign(flat, { barOf, starts });
}

// The rhythm, bar by bar, as groups of unpitched events: each phrase ends on
// a held note, and the answering phrase often opens with the first bar's
// rhythm. So that four bars fit one readable system, a bar may hold one
// event more than its quavers or twice its beats, whichever is more, up to
// MOST_PER_BAR; a few tries are made, and the sparsest kept if none fits.
function composeRhythm(rng, ext) {
  const m = RM.metre(ext.timeSignature);
  const most = Math.min(MOST_PER_BAR, Math.max(m.bar / RM.valueTicks("8", 0), 2 * m.bar / m.beat) + 1);
  const count = (groups) => groups.flat().length;
  const bar = (opts) => {
    let best = null;
    for (let k = 0; k < 6 && !(best && count(best) <= most); k++) {
      const groups = composeBar(rng, ext.timeSignature, () => null, opts);
      if (!best || count(groups) < count(best)) best = groups;
    }
    return best;
  };
  const bars = [];
  for (let b = 0; b < BARS; b++) {
    if (b % HALF === HALF - 1) bars.push(cadenceBar(rng, ext, bar({ longChance: 0.3, rests: false })));
    else if (b === HALF && rng.bool(0.7)) bars.push(bars[0].map((g) => g.map((e) => Object.assign({}, e))));
    else bars.push(bar({ longChance: 0.25 }));
  }
  addFigures(rng, ext, bars);
  return bars;
}

// A phrase's last bar ends on a held note: the bar's last beats, or the
// whole bar, become one value the grade knows.
function cadenceBar(rng, ext, groups) {
  const known = SCOPE[ext.grade].noteValues;
  const single = (ticks) => VALUES.find((v) => RM.valueTicks(...v) === ticks && known.includes(RM.valueName({ duration: v[0], dots: v[1] })));
  const tail = (j) => groups.slice(groups.length - j).reduce((t, g) => t + groupTicks(g), 0);
  const fits = range(1, groups.length).filter((j) => single(tail(j)));
  const partial = fits.filter((j) => j < groups.length);
  const wholeFits = fits.includes(groups.length);
  let j = Math.max(0, ...partial);
  if (wholeFits && (!j || rng.bool(0.4))) j = groups.length;
  if (!j) return groups;
  const [duration, dots] = single(tail(j));
  return groups.slice(0, groups.length - j).concat([[{ note: null, duration, dots, rest: false }]]);
}

// Half the time, one beat inside a phrase takes a figure the grade adds. Bars
// 1 and 5 are left alone so the second phrase can still echo the first, and
// each phrase's last bar keeps its held note. Only one tuplet is written, so
// the events of a run are the tuplet's own.
function addFigures(rng, ext, bars) {
  const m = RM.metre(ext.timeSignature);
  const own = FIGURES.filter((f) => f.beat === m.beat && f.grade <= ext.grade);
  if (!own.length || !rng.bool(0.5)) return;
  const figure = pick(rng, own);
  const spots = bars.flatMap((groups, b) => ([0, HALF].includes(b) || b % HALF === HALF - 1 ? []
    : groups.flatMap((g, k) => (groupTicks(g) === m.beat ? [[b, k]] : []))));
  if (!spots.length) return;
  const [b, k] = pick(rng, spots);
  bars[b][k] = figure.events.map(([duration, dots]) => ({ note: null, duration, dots: dots || 0, rest: false, tuplet: figure.tuplet }));
}

// [first, last, occupied] of each run of tuplet events.
function tupletsOf(events) {
  const out = [];
  events.forEach((e, i) => {
    if (e.tuplet && !(i > 0 && events[i - 1].tuplet)) out.push([i, i + e.tuplet.notes - 1, e.tuplet.occupied]);
  });
  return out;
}

// The engine's period fitted to the rhythm, its tune spelled in the key; null
// when the notes heard, rests left out, make a melodic fault.
function composeTune(rng, ext, bars) {
  const flat = withBars(flatten(bars));
  flat.tuplets = tupletsOf(flat.events);
  const rhythms = range(1, BARS).map(() => []);
  RM.spans(flat).forEach(([a, b], i) => rhythms[flat.barOf[i] - 1].push((b - a) / T));
  const natural = (d) => M.spelledToMidi(M.fromDiatonic(d));
  const harmony = generatePhrase(rng, {
    key: ext.key, mode: ext.mode, metre: ext.timeSignature, rhythms, cadence: ext.cadence,
    range: [natural(ext.centre - REACH), natural(ext.centre + REACH)],
    repeatOpening: rng.bool(0.6), accompaniment: ext.accompaniment, innerCeiling: BASS_CEILING,
  });
  flat.events.forEach((e, i) => { e.note = spellNote(harmony.melody.notes[i], ext.key, ext.mode); });
  const tune = Object.assign(flat, { harmony });
  return faulty(ext, tune) ? null : tune;
}

const VALUES = ["breve", "w", "h", "q", "8", "16", "32"].flatMap((duration) => [[duration, 1], [duration, 0]])
  .sort((a, b) => RM.valueTicks(...b) - RM.valueTicks(...a));

// Written values for `ticks` starting on a beat: one value when one fits,
// else whole beats tied, then the rest.
function valuesFor(ticks, beat) {
  const out = [];
  for (let left = ticks; left > 0;) {
    const v = VALUES.find((x) => RM.valueTicks(...x) === left)
      || VALUES.find((x) => RM.valueTicks(...x) <= left && RM.valueTicks(...x) % beat === 0)
      || VALUES.find((x) => RM.valueTicks(...x) <= left);
    out.push(v);
    left -= RM.valueTicks(...v);
  }
  return out;
}

// The engine's accompaniment as the left hand: notes struck together make one
// chord, held until the next, and a bar's short chords group by the beat.
function composeLeftHand(ext) {
  const m = RM.metre(ext.timeSignature);
  const accompaniment = ext.harmony.events.filter((e) => e.voice !== "melody");
  const bars = range(0, BARS - 1).map((b) => {
    const onsets = new Map();
    accompaniment.forEach((e) => {
      const at = Math.round(e.at * T) - b * m.bar;
      if (at >= 0 && at < m.bar) onsets.set(at, (onsets.get(at) || []).concat(e.notes));
    });
    const starts = [...onsets.keys()].sort((x, y) => x - y);
    const groups = [];
    starts.forEach((at, k) => {
      const end = k + 1 < starts.length ? starts[k + 1] : m.bar;
      const notes = [...new Set(onsets.get(at))].sort((x, y) => x - y).map((n) => spellNote(n, ext.key, ext.mode));
      const held = valuesFor(end - at, m.beat).map(([duration, dots]) => ({ note: notes[0], notes, duration, dots, rest: false, tieToNext: true }));
      held[held.length - 1].tieToNext = false;
      const beat = end - at < m.beat ? Math.floor(at / m.beat) : null;
      const last = groups[groups.length - 1];
      if (beat !== null && last && last.beat === beat) last.events.push(...held);
      else groups.push({ beat, events: held });
    });
    return groups.map((g) => g.events);
  });
  return Object.assign(withBars(flatten(bars)), { clef: "bass", slurs: [], hairpins: [], tuplets: [] });
}

// The patterns that suit the metre: bass and chord in turn on the beats, a
// waltz in triple time, a compound lilt in compound time, an Alberti figure
// over an even number of crotchet beats. Held block chords are left to the
// final bar, where the engine writes them.
function accompanimentFor(rng, sig) {
  const m = RM.metre(sig);
  const beats = m.bar / m.beat;
  const options = ["march"];
  if (m.compound) options.push("compound");
  else if (beats === 3) options.push("waltz");
  else if (m.beat === T && beats % 2 === 0) options.push("alberti");
  return pick(rng, options);
}

const indicesWhere = (list, pred) => list.flatMap((x, i) => (pred(x, i) ? [i] : []));
const notesIn = (line, bar) => indicesWhere(line.events, (e, i) => line.barOf[i] === bar && !e.rest);
const soundingIn = (line) => indicesWhere(line.events, (e) => !e.rest);

// "the second note of bar 3", counted over notes, not rests.
function placeOf(ext, i) {
  const notes = notesIn(ext, ext.barOf[i]);
  const k = notes.indexOf(i);
  const which = k === notes.length - 1 && k > 0 ? "last" : ORDINAL_POSITION[k];
  return which ? `the ${which} note of bar ${ext.barOf[i]}${ext.lh ? " in the right hand" : ""}` : null;
}

const faulty = (ext, line) => melodicFaults(soundingIn(line).map((i) => M.spelledToMidi(line.events[i].note)),
  M.pitchClass(ext.key), ext.mode).length > 0;

// A tie or a slur over a bar line inside a phrase, short of its last bar. A
// tie needs the same pitch on both sides, so the note after the bar line is
// changed to match; a slur needs a different one. A change that would make a
// melodic fault is not made.
function addCurve(rng, ext) {
  const a = pick(rng, ext.barlines.filter((_, k) => (k + 1) % HALF !== 0 && (k + 2) % HALF !== 0));
  const b = a + 1;
  const ev = ext.events;
  if (ev[a].rest || ev[b].rest || b >= ev.length - 2) return;
  const tie = rng.bool();
  const from = M.diatonic(ev[a].note);
  const before = ev[b].note;
  if (tie) ev[b].note = Object.assign({}, ev[a].note);
  else if (from === M.diatonic(ev[b].note)) ev[b].note = ext.pitches.at(from + (from > ext.centre ? -1 : 1));
  if (faulty(ext, ext)) {
    ev[b].note = before;
    return;
  }
  if (tie) ev[a].tieToNext = true;
  else ext.slurs.push([a, b]);
}

const ARTICULATIONS = ["staccato", "accent", "tenuto", "staccatissimo", "marcato"];
const ON_EVERY_NOTE = ["staccato", "tenuto", "staccatissimo"];

// In a bar with no curve, staccato and its kin mark every note, since they
// say how a run is played; an accent picks out the first note alone.
function addArticulation(rng, ext) {
  const sign = pick(rng, signsUpTo(ext.grade).filter((s) => ARTICULATIONS.includes(s.id)));
  const curved = new Set(ext.slurs.flat().concat(ext.events.map((e, i) => (e.tieToNext ? [i, i + 1] : [])).flat()));
  const bars = range(1, ext.barCount - 1).map((b) => notesIn(ext, b))
    .filter((notes) => notes.length >= 2 && notes.every((i) => !curved.has(i)));
  if (!bars.length) return;
  const inBar = pick(rng, bars);
  (ON_EVERY_NOTE.includes(sign.id) ? inBar : inBar.slice(0, 1)).forEach((i) => { ext.events[i].articulation = sign.id; });
}

function addHairpin(rng, ext) {
  const bar = rng.int(1, ext.barCount - 1);
  const first = ext.starts[bar - 1];
  const last = ext.starts[bar] - 1;
  if (last > first) ext.hairpins.push([first, last, rng.bool() ? "dim" : "cresc"]);
}

function addOrnament(rng, ext) {
  if (ext.grade < 4) return;
  const candidates = indicesWhere(ext.events, (e, i) => i > 0 && i < ext.events.length - 2 && !e.rest && !e.articulation
    && !e.tieToNext && !ext.events[i - 1].tieToNext && RM.valueTicks(e.duration, e.dots) >= RM.TICKS_PER_CROTCHET && placeOf(ext, i));
  if (!candidates.length) return;
  const i = pick(rng, candidates);
  const signed = withSign(pick(rng, ORNAMENTS), ext.events[i].note, ext.sig);
  Object.assign(ext.events[i], { ornament: signed.ornament, grace: signed.grace });
}

// A tempo word and a dynamic at the start, and often a new dynamic where the
// answering phrase begins.
function addOpening(rng, ext) {
  const pool = termsUpTo(ext.grade);
  const dynamics = pool.filter((t) => t.cat === "dynamics" && t.loud);
  const opening = pick(rng, dynamics);
  const first = ext.events[0];
  first.text = writtenForm(pick(rng, pool.filter((t) => t.cat === "tempo")));
  first.dynamic = writtenForm(opening);
  const answer = ext.events.find((e, i) => ext.barOf[i] === HALF + 1 && !e.rest);
  if (answer && rng.bool(0.5)) answer.dynamic = writtenForm(pick(rng, dynamics.filter((t) => t.loud !== opening.loud)));
}

// What the part builders read off the score, whatever wrote it: the curve
// across a bar line, the articulation and hairpin (each within one bar), the
// ornament, and the opening tempo word and dynamic.
function readFeatures(ext) {
  const ev = ext.events;
  const tieAt = ev.findIndex((e, i) => e.tieToNext && ext.barOf[i] !== ext.barOf[i + 1]);
  const slur = ext.slurs.find(([a, b]) => ext.barOf[a] + 1 === ext.barOf[b] && b === a + 1);
  let curve = null;
  if (tieAt >= 0) curve = { tie: true, from: ext.barOf[tieAt] };
  else if (slur) curve = { tie: false, from: ext.barOf[slur[0]] };

  const marked = indicesWhere(ev, (e) => e.articulation);
  const articulated = marked.length && marked.every((i) => ev[i].articulation === ev[marked[0]].articulation && ext.barOf[i] === ext.barOf[marked[0]]);
  const articulation = articulated
    ? { sign: SIGNS.find((s) => s.id === ev[marked[0]].articulation), notes: marked, bar: ext.barOf[marked[0]] }
    : null;

  const pin = ext.hairpins.length === 1 && ext.barOf[ext.hairpins[0][0]] === ext.barOf[ext.hairpins[0][1]] ? ext.hairpins[0] : null;
  const hairpin = pin && { sign: SIGNS.find((s) => s.id === pin[2]), bar: ext.barOf[pin[0]] };

  const at = ev.findIndex((e) => e.ornament || e.grace);
  const o = at >= 0 && ORNAMENTS.find((x) => (ev[at].ornament ? x.sign.ornament === ev[at].ornament : x.sign.grace && !!x.sign.slash === !!ev[at].grace.slash));
  const ornament = o && placeOf(ext, at) ? { o, at } : null;

  const pool = termsUpTo(ext.grade);
  const term = (cat, text) => pool.find((t) => t.cat === cat && writtenForm(t) === text);
  const opening = { tempo: term("tempo", ev[0].text), dynamic: term("dynamics", ev[0].dynamic), pool };
  return { curve, articulation, hairpin, ornament, opening };
}

function instrumentFor(rng, grade) {
  const inst = pick(rng, PASSAGE_INSTRUMENTS.filter((i) => SCOPE[grade].clefs.includes(i.clef)));
  const clef = inst.upper && SCOPE[grade].clefs.includes(inst.upper) && rng.bool() ? inst.upper : inst.clef;
  return { inst, clef };
}

function buildExtract(rng, grade, kind) {
  const scope = SCOPE[grade];
  const piano = kind === "piano";
  const inCadenceKey = piano && scope.cadenceKeys.length > 0 && rng.bool(0.4);
  const { key, mode, label } = inCadenceKey
    ? { key: pick(rng, scope.cadenceKeys), mode: "major", label: null }
    : pickScopeKey(rng, grade);
  const player = kind === "passage" ? instrumentFor(rng, grade) : null;
  let clef = piano ? "treble" : pick(rng, scope.clefs);
  if (player) clef = player.clef;
  const timeSignature = pick(rng, scope.timeSignatures);
  const ext = Object.assign(extractBase(grade, kind, { key, mode, label, clef, timeSignature }), {
    player,
    reach: REACH,
    cadence: piano && scope.cadences.includes("plagal") ? pick(rng, ["perfect", "plagal"]) : "perfect",
    accompaniment: piano ? accompanimentFor(rng, timeSignature) : "none",
    slurs: [],
    hairpins: [],
    lh: null,
  });
  const tune = composeTune(rng, ext, composeRhythm(rng, ext));
  if (!tune) return null;
  Object.assign(ext, tune);
  if (piano) ext.lh = composeLeftHand(ext);
  if (!printable(ext)) return null;
  [addCurve, addArticulation, addHairpin, addOrnament, addOpening].forEach((add) => add(rng, ext));
  ext.features = readFeatures(ext);
  return ext;
}

// What every extract has, whoever wrote its music: its grade and kind, how
// the set names it, and its key, clef and metre.
function extractBase(grade, kind, /** @type {{ key: string, mode: string, label?: string, clef: string, timeSignature: string }} */ { key, mode, label = null, clef, timeSignature }) {
  const { noun, line = noun } = EXTRACT_KINDS[kind];
  return {
    grade, kind, noun, line, key, mode, label: label || keyLabel({ key, mode }), clef, timeSignature,
    sig: M.keySignature(key, mode),
    pitches: keyPitches(key, mode),
    centre: N.middleLine(clef),
    barCount: BARS,
  };
}

// Whether every line keeps its notes within `ext.reach` steps of its middle
// line, and each system is legible across a page.
function printable(ext) {
  const lines = [ext].concat(ext.lh ? [ext.lh] : []);
  const strays = (line) => line.events.some((e) => headsOf(e).some((n) => Math.abs(M.diatonic(n) - N.middleLine(line.clef)) > ext.reach));
  const crowded = (line) => [1, HALF + 1].some((from) => sliceBars(line, from, from + HALF - 1).events.length > MOST_PER_SYSTEM);
  return !lines.some(strays) && !lines.some(crowded);
}

// An extract of real music, marked as its composer marked it.
function realExtract(rng, grade, kind) {
  const r = real.build(rng, grade, kind);
  if (!r) return null;
  const lineOf = (flat, clef) => Object.assign(withBars(flat), { clef, slurs: [], hairpins: flat.hairpins || [], tuplets: [] });
  const ext = Object.assign(lineOf(r.melody, r.clef), extractBase(grade, kind, r), {
    player: null,
    reach: real.reach(grade),
    lh: r.lh && lineOf(r.lh, "bass"),
    excerpt: r.excerpt,
  });
  if (!printable(ext)) return null;
  const what = ext.lh ? "The melody and bass, arranged for piano" : "The melody line";
  ext.credit = excerpts.credit(r.excerpt, `${what}${r.transposed ? `, transposed to ${ext.label}` : ""}.`);
  ext.features = readFeatures(ext);
  return ext;
}

// Bars `from` to `to` of a line, with its markings renumbered from the
// slice's first event, `first`.
function sliceBars(line, from, to) {
  const first = line.starts[from - 1];
  const last = to < line.starts.length ? line.starts[to] - 1 : line.events.length - 1;
  const inside = (i) => i >= first && i <= last;
  const shift = (list) => (list || []).filter(([a, b]) => inside(a) && inside(b)).map((r) => [r[0] - first, r[1] - first].concat(r.slice(2)));
  return {
    first, last, from,
    events: line.events.slice(first, last + 1),
    barlines: line.barlines.filter((i) => i >= first && i < last).map((i) => i - first),
    beams: shift(line.beams), slurs: shift(line.slurs), hairpins: shift(line.hairpins), tuplets: shift(line.tuplets),
  };
}

function lineSpec(ext, line, slice, marked) {
  return {
    clef: line.clef,
    keySignature: ext.sig,
    ...(slice.from === 1 ? { timeSignature: ext.timeSignature } : { barNumber: slice.from }),
    accidentals: "bar",
    barlines: slice.barlines,
    beams: slice.beams,
    slurs: slice.slurs,
    hairpins: slice.hairpins,
    tuplets: slice.tuplets.length ? slice.tuplets : undefined,
    endBar: slice.last === line.events.length - 1 ? "final" : undefined,
    notes: slice.events.map((e, k) => {
      const column = headsOf(e).map((h) => Object.assign({}, h, { duration: e.duration, dots: e.dots }));
      ["rest", "articulation", "ornament", "grace", "text", "dynamic"].forEach((f) => { if (e[f]) column[0][f] = e[f]; });
      if (e.tieToNext) column.forEach((n) => { n.tieToNext = true; });
      if (marked.some(([l, j]) => l === line && j === slice.first + k)) column[0].mark = true;
      return column.length === 1 ? column[0] : column;
    }),
  };
}

// The score as two systems of four bars, broken where the answering phrase
// begins, as a printed eight-bar extract is.
function systems(ext, marked) {
  return [[1, HALF], [HALF + 1, BARS]].map(([from, to]) => {
    const upper = lineSpec(ext, ext, sliceBars(ext, from, to), marked);
    return ext.lh ? { brace: true, staves: [upper, lineSpec(ext, ext.lh, sliceBars(ext.lh, from, to), marked)] } : upper;
  });
}

// --- Facts --------------------------------------------------------------------

// Each builder reads one thing off the extract and returns a fact, or null
// when this extract does not have what it asks about:
//   topic     what it is about; a set never asks two parts on one topic
//   ask       the question form, when it reads as a question
//   sentence  the statement form, "{}" standing for the answer ("{a}" for
//             it with "a" or "an")
//   answer    the true answer; `wrong` holds tiers of false ones, closest
//             first, or `choices` a ready list; `untrue` narrows the false
//             ones a true-or-false statement may claim; `key` says which
//             answers count as the same
//   number    the answer is a count or a bar number
//   marked    [line, index] pairs to star on the score
//   asksKey / namesKey   it asks for the key / names the key in its prompt
// The explanation, `why`, is true whichever way the part is asked.

// Keys with the same tonic sound and mode (F♯ and G♭ major) are one choice.
function keySound(label) {
  const [tonic, mode] = label.split(" ");
  return M.pitchClass(tonic) + mode;
}

// A note as it must be written against the key signature: B♮ in C minor.
function shownName(n, sig) {
  return n.accidental === 0 && M.keyAccidental(sig, n.letter) !== 0 ? `${n.letter}♮` : M.spelledName(n);
}

function keyFact(rng, ext) {
  const { key, mode, label, sig, grade, noun } = ext;
  const relative = mode === "major" ? keyLabel({ key: M.relativeMinorOf(key), mode: "minor" }) : keyLabel({ key: M.relativeMajorOf(key), mode: "major" });
  const others = gradeKeys(grade).map(keyLabel);
  const parallel = keyLabel({ key, mode: mode === "major" ? "minor" : "major" });
  const tonic = keyName(key);
  const sigText = sig.count === 0 ? "no sharps or flats" : M.sigCount(sig);
  let why;
  if (grade === 1) {
    why = `A key signature of ${sigText} belongs to ${label}, and the ${noun} ends on its key note, ${tonic}.`;
  } else if (mode === "major") {
    const relTonic = M.parseSpelled(M.relativeMinorOf(key), 4);
    const raised = shownName(M.transpose(relTonic, 7, "major"), sig);
    why = `A key signature of ${sigText} could mean ${label} or ${relative}. The ${noun} ends on ${tonic}, and there is no ${raised}, the raised 7th ${relative} would need, so it is ${label}.`;
  } else {
    const raised = shownName(M.transpose(M.parseSpelled(key, 4), 7, "major"), sig);
    if (!allNotes(ext).some((n) => shownName(n, sig) === raised)) return null;
    why = `A key signature of ${sigText} could mean ${relative} or ${label}. The ${raised} is the raised 7th of ${label}, and the ${noun} ends on ${tonic}, so it is ${label}.`;
  }
  return {
    topic: "key",
    asksKey: true,
    about: [label],
    ask: `Which key is this ${noun} in?`,
    sentence: `This ${noun} is in {}.`,
    answer: label,
    wrong: [[relative, parallel].filter((k) => others.includes(k)), others],
    key: keySound,
    why,
  };
}

// The scales of the grade that hold every note of the extract, and those
// that miss at least one.
function scaleFact(rng, ext) {
  const scaleName = ({ key, mode }) => `${keyName(key)} ${mode === "minor" ? "harmonic minor" : "major"}`;
  const written = new Set(allNotes(ext).map((n) => M.spelledName(n)));
  const misses = (k) => {
    const names = new Set(M.keyScale(k.key, k.mode).map((n) => M.spelledName(n)));
    return [...written].filter((n) => !names.has(n));
  };
  const own = { key: ext.key, mode: ext.mode };
  const wrong = gradeKeys(ext.grade).filter((k) => misses(k).length);
  if (!wrong.length || misses(own).length) return null;
  const answer = scaleName(own);
  return {
    topic: "key",
    asksKey: true,
    about: [ext.label],
    sentence: `Every note in the ${ext.noun} belongs to the scale of {}.`,
    answer,
    wrong: [wrong.map(scaleName)],
    key: (s) => keySound(s.replace(" harmonic", "")),
    why: `The notes used are ${M.andList([...written])}, all in the scale of <b>${answer}</b>, the key of the ${ext.noun}. Any other scale leaves at least one of them out.`,
  };
}

// A compound beat is a dotted note worth three of the bottom number's value.
function metreAnswer(sig) {
  const m = RM.metre(sig);
  const unitName = M.BEAT_UNIT[m.den];
  if (m.compound) return { count: m.num / 3, unit: `dotted ${M.BEAT_UNIT[m.den / 2]}`, simpleUnit: unitName, num: m.num, compound: true };
  return { count: m.num, unit: unitName, num: m.num, compound: false };
}

const beatsText = (count, unit) => `${NUMBER_WORD[count] || count} ${unit} beats in a bar`;

function timeFact(rng, ext) {
  const t = metreAnswer(ext.timeSignature);
  const answer = beatsText(t.count, t.unit);
  const units = ["minim", "crotchet", "quaver", "dotted crotchet", "dotted minim"].filter((u) => u !== t.unit);
  const near = [t.count - 1, t.count + 1].filter((c) => c >= 2 && c <= 5).map((c) => beatsText(c, t.unit));
  const traps = t.compound ? [beatsText(t.num, t.simpleUnit)] : [];
  const why = t.compound
    ? `The top number divides by 3, so ${ext.timeSignature} is compound time: its ${t.num} ${t.simpleUnit}s group in threes, making <b>${answer}</b>.`
    : `The top number gives the number of beats and the bottom number the beat's value, so ${ext.timeSignature} means <b>${answer}</b>.`;
  return {
    topic: "time",
    ask: "What does the time signature mean?",
    sentence: "The time signature means {}.",
    answer,
    wrong: [traps, near, units.map((u) => beatsText(t.count, u))],
    untrue: near.concat(units.map((u) => beatsText(t.count, u))),
    why,
  };
}

function termFact(rng, ext, which) {
  const opening = ext.features.opening;
  if (!opening[which]) return null;
  const q = termMeaningQuestion(rng, opening[which], opening.pool);
  const word = `<i>${writtenForm(opening[which])}</i>`;
  return {
    topic: which,
    about: termSubjects(opening[which]),
    ask: `What does ${word}, at the start, mean?`,
    sentence: `${word}, at the start, means {}.`,
    answer: q.answer,
    choices: q.choices,
    why: q.explanation,
  };
}

function signFacts(rng, ext, feature, topic) {
  if (!feature) return [];
  const { sign } = feature;
  const pool = signsUpTo(ext.grade).filter((s) => s.id !== sign.id && !["slur", "tie"].includes(s.id));
  const close = pool.filter((s) => (topic === "hairpin" ? ["cresc", "dim"] : ARTICULATIONS).includes(s.id));
  const what = `It is ${aOrAn(sign.name)} <b>${sign.name}</b>: ${sign.meaning}. ${sign.note}`;
  const about = signSubjects(sign);
  const meaning = { topic, about, answer: sign.meaning, wrong: [close.map((s) => s.meaning), pool.map((s) => s.meaning)], why: what };
  const inBar = Object.assign(barFact(topic, feature.bar, barNumbers(ext)), { about, why: `The ${sign.name} is in <b>bar ${feature.bar}</b>. ${what}` });
  if (topic === "hairpin") {
    const change = sign.id === "cresc" ? "louder" : "quieter";
    return [
      Object.assign({ ask: `What does the sign under bar ${feature.bar} mean?`, sentence: `The sign under bar ${feature.bar} means {}.` }, meaning),
      Object.assign({ ask: `In which bar does the music gradually get ${change}?`, sentence: `The music gradually gets ${change} in bar {}.` }, inBar),
    ];
  }
  const every = feature.notes.length > 1;
  const where = every ? `the notes in bar ${feature.bar}` : placeOf(ext, feature.notes[0]);
  const out = [
    Object.assign({
      ask: `What ${every ? "do the signs" : "does the sign"} on ${where} tell the player?`,
      sentence: `The ${every ? "signs" : "sign"} on ${where} ${every ? "tell" : "tells"} the player to {}.`,
    }, meaning),
    Object.assign({
      ask: `Which bar has a sign telling the player to ${sign.meaning}?`,
      sentence: `The sign telling the player to ${sign.meaning} is in bar {}.`,
    }, inBar),
  ];
  if (every) {
    const n = feature.notes.length;
    out.push(Object.assign(countFact("articulation", n, 1), {
      about,
      ask: `How many notes are marked ${sign.name}?`,
      sentence: `The number of notes marked ${sign.name} is {}.`,
      why: `Every note of bar ${feature.bar}, <b>${n}</b> notes, carries the ${sign.name} sign. ${what}`,
    }));
  }
  return out;
}

function curveFact(rng, ext) {
  const curve = ext.features.curve;
  if (!curve) return null;
  const answer = curve.tie ? "tie" : "slur";
  const sign = SIGNS.find((s) => s.id === answer);
  const between = `bars ${curve.from} and ${curve.from + 1}`;
  return {
    topic: "curve",
    ask: `Is the curved line joining ${between} a tie or a slur?`,
    sentence: `The curved line joining ${between} is {a}.`,
    answer,
    wrong: [[curve.tie ? "slur" : "tie"]],
    why: `The notes it joins are ${curve.tie ? "the same pitch, so it is a <b>tie</b>" : "different pitches, so it is a <b>slur</b>"}. ${sign.note}`,
  };
}

const nameablePositions = (ext) => soundingIn(ext).filter((i) => placeOf(ext, i));

function nameFact(rng, ext) {
  const positions = nameablePositions(ext);
  const inSig = positions.filter((i) => M.keyAccidental(ext.sig, ext.events[i].note.letter) !== 0);
  const i = pick(rng, inSig.length && rng.bool(0.7) ? inSig : positions);
  const place = placeOf(ext, i);
  const n = ext.events[i].note;
  const answer = M.spelledName(n);
  const plain = M.spelledName(M.spelled(n.letter, 0, n.octave));
  const neighbours = [-1, 1, -2, 2].map((s) => M.spelledName(ext.pitches.at(M.diatonic(n) + s)));
  const sigAcc = M.keyAccidental(ext.sig, n.letter);
  const word = M.ACCIDENTAL_WORD[n.accidental] || "natural";
  let fromSig = "";
  if (n.accidental !== sigAcc) {
    const degree = M.ordinal(ext.pitches.degree(M.diatonic(n)));
    fromSig = ` The ${word} is not in the key signature: it is the raised ${degree} of ${ext.label}, written as an accidental that lasts to the end of the bar.`;
  } else if (n.accidental !== 0) {
    fromSig = ` The ${word} comes from the key signature, which applies to every ${n.letter} in every octave.`;
  }
  return {
    topic: "name",
    ask: `Name ${place}.`,
    sentence: `${cap(place)} is {}.`,
    answer,
    wrong: [[plain].concat(neighbours)],
    key: M.pitchClass,
    why: `In the ${ext.clef} clef, ${place} is <b>${answer}</b>.${fromSig}`,
  };
}

function degreeFact(rng, ext) {
  const positions = nameablePositions(ext).filter((i) => ext.pitches.degree(M.diatonic(ext.events[i].note)) > 1);
  if (!positions.length) return null;
  const i = pick(rng, positions);
  const place = placeOf(ext, i);
  const n = ext.events[i].note;
  const degree = ext.pitches.degree(M.diatonic(n));
  const base = { topic: "degree", namesKey: true };
  if (ext.grade >= 4) {
    const answer = M.degreeName(degree);
    return Object.assign(base, {
      ask: `In ${ext.label}, what is the technical name of ${place}?`,
      sentence: `In ${ext.label}, ${place} is the {}.`,
      answer,
      wrong: [M.DEGREE_NAMES],
      why: `${cap(place)} is ${M.spelledName(n)}, degree ${degree} of ${ext.label}: the <b>${answer}</b>.`,
    });
  }
  return Object.assign(base, {
    ask: `In ${ext.label}, which degree of the scale is ${place}? (the key note is 1)`,
    sentence: `In ${ext.label}, ${place} is degree {} of the scale.`,
    answer: String(degree),
    wrong: [["2", "3", "4", "5", "6", "7"]],
    why: `${cap(place)} is ${M.spelledName(n)}. Counting ${keyName(ext.key)} as 1 and stepping up the scale, it is degree <b>${degree}</b>.`,
  });
}

// Grades 1 and 2 name the number only; later grades the number and type,
// from the grade's own pool of interval names.
function intervalChoices(rng, iv, grade) {
  if (grade < 3) {
    const { choices: list, answer } = intervalNumberChoices(rng, iv.number, iv.semitones);
    return { lead: "Give the number of the interval", answer, choices: list };
  }
  return { lead: "Name the interval (number and type)", answer: iv.name, choices: nameChoices(rng, iv.name, SCOPE[grade].intervals) };
}

// Grades 1-3 name intervals above the key note only, so the lower note of the
// pair must be the key note; Grade 4 on, any two neighbouring notes in the key.
function intervalPairs(ext) {
  const out = [];
  const ev = ext.events;
  for (let i = 0; i + 1 < ev.length; i++) {
    if (ev[i].rest || ev[i + 1].rest || ev[i].tieToNext) continue;
    const [low, high] = M.byPitch([ev[i].note, ev[i + 1].note]);
    const iv = M.interval(low, high);
    if (iv.number < 2 || iv.number > 8 || !iv.quality) continue;
    if (ext.grade <= 3 && ext.pitches.degree(M.diatonic(low)) !== 1) continue;
    out.push({ marked: [[ext, i], [ext, i + 1]], low, high, iv });
  }
  return out;
}

// The pair is its two notes, low first, their interval, and the [line, index]
// of each note to star.
function markedIntervalFact(rng, ext, { low, high, iv, marked }, where) {
  const { lead, answer, choices: list } = intervalChoices(rng, iv, ext.grade);
  const span = ext.grade >= 3 ? ` It spans ${M.semitoneCount(iv.semitones)}.` : "";
  const simple = iv.compound && M.interval(low, M.spelled(high.letter, high.accidental, high.octave - 1)).name;
  const compound = simple ? ` Take away the octave and it is ${aOrAn(simple)} ${simple}.` : "";
  return {
    topic: "marked",
    about: [notePair(low, high)],
    marked,
    ask: `${lead} between ${where}.`,
    sentence: `The interval between the notes marked * is {a}.`,
    answer,
    choices: list,
    why: `From ${M.spelledName(low)} up to ${M.spelledName(high)} is ${iv.number} letter names counting both ends, ${aOrAn(answer)} <b>${answer}</b>.${compound}${span}`,
  };
}

function intervalFact(rng, ext) {
  const pairs = intervalPairs(ext);
  if (!pairs.length) return null;
  return markedIntervalFact(rng, ext, pick(rng, pairs), "the two notes marked *");
}

// A right-hand note and the left-hand note struck with it, a compound
// interval at most two octaves apart.
function handsIntervalFact(rng, ext) {
  if (!ext.lh) return null;
  const onsets = (line) => RM.spans(line).map(([start]) => start);
  const upper = onsets(ext);
  const lower = onsets(ext.lh);
  const pairs = [];
  ext.events.forEach((e, i) => {
    const j = lower.indexOf(upper[i]);
    const struck = (line, k) => k >= 0 && !line.events[k].rest && !(k > 0 && line.events[k - 1].tieToNext);
    if (!struck(ext, i) || !struck(ext.lh, j) || headsOf(ext.lh.events[j]).length > 1) return;
    const iv = M.interval(ext.lh.events[j].note, e.note);
    if (iv.quality && iv.number >= 2 && iv.number <= 14 && SCOPE[5].intervals.includes(iv.name)) {
      pairs.push({ low: ext.lh.events[j].note, high: e.note, iv, marked: [[ext, i], [ext.lh, j]] });
    }
  });
  if (!pairs.length) return null;
  return markedIntervalFact(rng, ext, pick(rng, pairs), "the two notes marked *, one in each hand");
}

function extremeFacts(rng, ext, end) {
  const notes = allNotes(ext);
  const target = (end === "highest" ? Math.max : Math.min)(...notes.map(M.spelledToMidi));
  const at = notes.filter((n) => M.spelledToMidi(n) === target);
  const name = M.spelledName(at[0]);
  const bars = [...new Set(at.map((n) => n.bar))];
  const where = ext.lh ? (end === "highest" ? " It is in the right hand." : " It is in the left hand.") : "";
  const facts = [];
  const others = [...new Set(notes.map((n) => M.spelledName(n)))].filter((x) => M.pitchClass(x) !== M.pitchClass(name));
  if (others.length >= 2) {
    facts.push({
      topic: end,
      ask: `What is the ${end} note in the ${ext.noun}?`,
      sentence: `The ${end} note in the ${ext.noun} is {}.`,
      answer: name,
      wrong: [others],
      key: M.pitchClass,
      why: `The ${end} note is <b>${name}</b>, in bar ${bars.join(" and bar ")}.${where} ${end === "highest" ? "Higher" : "Lower"} on the stave means ${end === "highest" ? "higher" : "lower"} in pitch, whatever the clef.`,
    });
  }
  if (bars.length === 1) {
    facts.push(Object.assign(barFact(end, bars[0], barNumbers(ext)), {
      ask: `In which bar is the ${end} note?`,
      sentence: `The ${end} note in the ${ext.noun} is in bar {}.`,
      why: `The ${end} note, ${name}, is in <b>bar ${bars[0]}</b>.${where}`,
    }));
  }
  return facts;
}

// Every sounding note of the extract, both hands, each with its bar.
function allNotes(ext) {
  return [ext].concat(ext.lh ? [ext.lh] : []).flatMap((line) => soundingIn(line)
    .flatMap((i) => headsOf(line.events[i]).map((n) => Object.assign({ bar: line.barOf[i] }, n))));
}

// A bar of the melody as text: its rhythm, and with `pitched` its pitches and
// ties too.
function barKey(ext, bar, pitched) {
  return ext.events.filter((e, i) => ext.barOf[i] === bar).map((e) => {
    const rhythm = `${e.duration}.${e.dots}.${e.rest ? "r" : "n"}${e.tuplet ? "t" : ""}`;
    return pitched && !e.rest ? `${rhythm}${M.spelledToMidi(e.note)}${e.tieToNext ? "~" : ""}` : rhythm;
  }).join(" ");
}

const echoesOfBar1 = (ext, pitched) => range(2, ext.barCount).filter((b) => barKey(ext, b, pitched) === barKey(ext, 1, pitched));

function sameRhythmFact(rng, ext) {
  const matches = echoesOfBar1(ext, false);
  if (matches.length !== 1) return null;
  const notes = barKey(ext, matches[0], true) === barKey(ext, 1, true) ? "and its notes" : "with different notes";
  return Object.assign(barFact("rhythm", matches[0], range(2, ext.barCount)), {
    group: "repeat",
    ask: `Which bar of the ${ext.line} has exactly the same rhythm as bar 1?`,
    sentence: `The rhythm of bar 1 of the ${ext.line} comes back exactly in bar {}.`,
    why: `<b>Bar ${matches[0]}</b> repeats the rhythm of bar 1 ${notes}.`,
  });
}

const CROTCHET_SHARE = { 0.25: "a quarter of a crotchet", 0.5: "half a crotchet", 0.75: "three quarters of a crotchet", 1: "one crotchet" };

// The last note, or a rest that is the only one in its bar. Values and
// rests the grade does not set are neither asked nor offered.
function valueFact(rng, ext) {
  const ev = ext.events;
  const { noteValues, rests: restNames } = SCOPE[ext.grade];
  const rests = indicesWhere(ev, (e, i) => e.rest && restNames.includes(RM.valueName(e))
    && ev.filter((x, j) => x.rest && ext.barOf[j] === ext.barOf[i]).length === 1);
  const i = rests.length && rng.bool() ? pick(rng, rests) : ev.length - 1;
  const e = ev[i];
  const answer = RM.valueName(e);
  if (!(e.rest ? restNames : noteValues).includes(answer)) return null;
  const pool = e.rest ? restNames : noteValues;
  const near = [RM.valueName(Object.assign({}, e, { dots: e.dots ? 0 : 1 }))].filter((v) => pool.includes(v));
  const where = e.rest ? `the rest in bar ${ext.barOf[i]}` : `the last note of the ${ext.line}`;
  const beats = RM.valueTicks(e.duration, e.dots) / RM.TICKS_PER_CROTCHET;
  return {
    topic: "value",
    ask: `What is the value of ${where}?`,
    sentence: `${cap(where)} is {a}.`,
    answer,
    wrong: [near, pool],
    why: `${cap(where)} is ${aOrAn(answer)} <b>${answer}</b>, worth ${CROTCHET_SHARE[beats] || `${beats} crotchets`}.${e.dots ? " The dot adds half the value again." : ""}`,
  };
}

// A bar number answered from the other bars in `bars`.
function barFact(topic, bar, bars) {
  return { topic, number: true, answer: String(bar), wrong: [bars.filter((b) => b !== bar).map(String)] };
}

// A count answered from nearby numbers, none below `min`.
function countFact(topic, n, min) {
  return { topic, number: true, answer: String(n), wrong: [[n - 1, n + 1], [n + 2, n - 2], [n + 3]].map((t) => t.filter((x) => x >= min).map(String)) };
}

// How long a note lasts in a shorter value: a dotted crotchet is three quavers.
function worthFact(rng, ext) {
  const options = nameablePositions(ext).flatMap((i) => {
    const e = ext.events[i];
    if (e.tuplet || e.tieToNext || (i > 0 && ext.events[i - 1].tieToNext)) return [];
    const ticks = RM.valueTicks(e.duration, e.dots);
    return ["16", "8", "q"].map((d) => ({ i, unit: d, n: ticks / RM.valueTicks(d, 0) })).filter((o) => Number.isInteger(o.n) && o.n >= 2 && o.n <= 8);
  });
  if (!options.length) return null;
  const { i, unit, n } = pick(rng, options);
  const place = placeOf(ext, i);
  const unitName = RM.VALUE_NAME[unit];
  const value = RM.valueName(ext.events[i]);
  return Object.assign(countFact("worth", n, 1), {
    ask: `How many ${unitName}s is ${place} worth?`,
    sentence: `${cap(place)} lasts as long as {} ${unitName}s.`,
    why: `${cap(place)} is ${aOrAn(value)} ${value}, which lasts as long as <b>${n}</b> ${unitName}s.`,
  });
}

function partOf(rng, ext) {
  return ext.lh && rng.bool() ? Object.assign({ name: "left-hand part" }, ext.lh) : Object.assign({ name: ext.line }, ext);
}

// How often a note, or a degree of the scale, occurs in one line. A tied
// pair would count once or twice depending on the reader, so a name that is
// ever tied is not asked.
function countPitchFact(rng, ext) {
  const part = partOf(rng, ext);
  const byDegree = rng.bool(0.5);
  const keyOf = (h) => (byDegree ? ext.pitches.degree(M.diatonic(h)) : M.spelledName(h));
  const heads = soundingIn(part).flatMap((i) => headsOf(part.events[i]).map((h) => ({ i, h })));
  const tied = new Set(heads.filter(({ i }) => part.events[i].tieToNext).map(({ h }) => keyOf(h)));
  const groups = new Map();
  heads.forEach((x) => groups.set(keyOf(x.h), (groups.get(keyOf(x.h)) || []).concat(x)));
  const usable = [...groups].filter(([k, list]) => list.length >= 2 && list.length <= MAX_COUNT && !tied.has(k));
  if (!usable.length) return null;
  const [k, list] = pick(rng, usable);
  const n = list.length;
  const bars = [...new Set(list.map(({ i }) => part.barOf[i]))];
  let what = k;
  let namesKey = false;
  if (byDegree) {
    namesKey = true;
    what = ext.grade >= 4 ? `the ${M.degreeName(k)} of ${ext.label}` : `the ${M.ordinal(k)} degree of the scale of ${ext.label}`;
  }
  return Object.assign(countFact("count-pitch", n, 1), {
    namesKey,
    ask: `How many times does ${what} appear in the ${part.name}?`,
    sentence: `The number of times ${what} appears in the ${part.name} is {}.`,
    why: `${cap(what)}${byDegree ? `, ${M.spelledName(list[0].h)},` : ""} appears <b>${n}</b> times in the ${part.name}, in bar ${M.andList(bars.map(String))}.`,
  });
}

// How many of one value the melody holds, or how many bars hold one.
function valuesFact(rng, ext) {
  const ev = ext.events;
  const inTuplet = new Set(ev.filter((e) => e.tuplet).map((e) => RM.valueName(e)));
  const names = [...new Set(ev.map((e) => RM.valueName(e)))].filter((n) => !inTuplet.has(n));
  if (!names.length) return null;
  const name = pick(rng, names);
  const at = indicesWhere(ev, (e) => RM.valueName(e) === name);
  const bars = [...new Set(at.map((i) => ext.barOf[i]))];
  const roll = rng.next();
  if (roll < 0.35 && bars.length === 1) {
    return Object.assign(barFact("values", bars[0], barNumbers(ext)), {
      ask: `In which bar of the ${ext.line} is the only ${name}?`,
      sentence: `The only ${name} in the ${ext.line} is in bar {}.`,
      why: `There is one ${name}, in <b>bar ${bars[0]}</b>.`,
    });
  }
  if (roll < 0.7 && at.length >= 2 && at.length <= MAX_COUNT) {
    return Object.assign(countFact("values", at.length, 1), {
      ask: `How many ${name}s are there in the ${ext.line}?`,
      sentence: `The number of ${name}s in the ${ext.line} is {}.`,
      why: `There are <b>${at.length}</b> ${name}s, in bar ${M.andList(bars.map(String))}.`,
    });
  }
  return Object.assign(countFact("values", bars.length, 0), {
    wrong: [range(0, ext.barCount).filter((b) => b !== bars.length).map(String)],
    ask: `How many bars of the ${ext.line} have at least one ${name}?`,
    sentence: `The number of bars of the ${ext.line} with at least one ${name} is {}.`,
    why: `${bars.length === 1 ? "Only bar" : "Bars"} ${M.andList(bars.map(String))} ${bars.length === 1 ? "has" : "have"} ${aOrAn(name)} ${name}: <b>${bars.length}</b>.`,
  });
}

// Neighbouring notes a given interval apart. A rest between two notes could
// be read either way, so a name is asked only when both readings agree.
function intervalCountFact(rng, ext) {
  if (ext.grade < 4) return null;
  const pool = SCOPE[ext.grade].intervals;
  const name = (a, b) => M.interval(...M.byPitch([a, b])).name;
  const ev = ext.events;
  const notes = soundingIn(ext);
  const adjacent = range(0, ev.length - 2).filter((i) => !ev[i].rest && !ev[i + 1].rest).map((i) => name(ev[i].note, ev[i + 1].note));
  const across = range(0, notes.length - 2).map((k) => name(ev[notes[k]].note, ev[notes[k + 1]].note));
  const count = (list, n) => list.filter((x) => x === n).length;
  const names = [...new Set(across)].filter((n) => pool.includes(n) && count(across, n) === count(adjacent, n) && count(across, n) <= MAX_COUNT);
  if (!names.length) return null;
  const n = pick(rng, names);
  const k = count(across, n);
  return Object.assign(countFact("interval-count", k, 1), {
    ask: `How many times does the ${ext.line} move by ${aOrAn(n)} ${n} from one note to the next?`,
    sentence: `The number of times the ${ext.line} moves by ${aOrAn(n)} ${n} from one note to the next is {}.`,
    why: `Measuring each step from one note to the next, ${aOrAn(n)} ${n} comes <b>${k}</b> time${k === 1 ? "" : "s"}.`,
  });
}

function instrumentFact(rng, ext) {
  if (!ext.player) return null;
  const kind = passageKindQuestion(rng, ext.player.inst);
  return { topic: "instrument", about: [ext.player.inst.name], ask: kind.question, answer: kind.answer, choices: kind.choices, why: kind.why };
}

function ornamentFact(rng, ext) {
  const orn = ext.features.ornament;
  if (!orn) return null;
  const place = placeOf(ext, orn.at);
  return {
    topic: "ornament",
    about: [orn.o.name],
    ask: `Name the ornament on ${place}.`,
    sentence: `The ornament on ${place} is {a}.`,
    answer: orn.o.name,
    wrong: [ORNAMENTS.map((x) => x.name)],
    why: `${cap(orn.o.looks)} marks ${aOrAn(orn.o.name)} <b>${orn.o.name}</b>: ${orn.o.desc}.`,
  };
}

// A note name that one hand plays in a bar and the other does not.
function handFact(rng, ext) {
  if (!ext.lh) return null;
  const hands = [["right hand", ext], ["left hand", ext.lh]];
  const namesIn = (line, b) => new Set(notesIn(line, b).flatMap((i) => headsOf(line.events[i]).map((h) => M.spelledName(h))));
  const options = barNumbers(ext).flatMap((b) => {
    const [r, l] = hands.map(([, line]) => namesIn(line, b));
    return [...r].filter((x) => !l.has(x)).map((x) => [b, x, "right hand"])
      .concat([...l].filter((x) => !r.has(x)).map((x) => [b, x, "left hand"]));
  });
  if (!options.length) return null;
  const [b, name, hand] = pick(rng, options);
  return {
    topic: "hand",
    ask: `In bar ${b}, which hand plays ${name}?`,
    sentence: `In bar ${b}, ${name} is played by the {}.`,
    answer: hand,
    wrong: [[hand === "right hand" ? "left hand" : "right hand"]],
    why: `In bar ${b}, ${name} is written only on the ${hand === "right hand" ? "upper (treble)" : "lower (bass)"} stave, which the <b>${hand}</b> plays.`,
  };
}

const rangeOf = (name) => SOUNDING_RANGES[name].map(([n, octave]) => M.parseSpelled(n, octave));

// Which instrument could play two bars of one hand at the same pitch. An
// instrument counts as unable only when the part runs more than a whole tone
// past its usual range, so no choice rests on a disputed edge.
function suitabilityFact(rng, ext) {
  if (!ext.lh) return null;
  const part = partOf(rng, ext);
  const inPair = (i, b) => part.barOf[i] === b || part.barOf[i] === b + 1;
  const pairs = range(1, ext.barCount - 1).filter((b) => soundingIn(part).some((i) => inPair(i, b)));
  if (!pairs.length) return null;
  const from = pick(rng, pairs);
  const notes = soundingIn(part).filter((i) => inPair(i, from)).flatMap((i) => headsOf(part.events[i]));
  const sorted = M.byPitch(notes);
  const [low, high] = [sorted[0], sorted[sorted.length - 1]];
  const [bottom, top] = [low, high].map(M.spelledToMidi);
  const fits = [];
  const unable = [];
  Object.keys(SOUNDING_RANGES).forEach((name) => {
    const [lo, hi] = rangeOf(name);
    const [floor, ceiling] = [lo, hi].map(M.spelledToMidi);
    if (floor <= bottom && top <= ceiling) fits.push(name);
    else if (bottom < floor - 2) unable.push([name, `the ${name} cannot play below ${M.spelledNoteName(lo)}`]);
    else if (top > ceiling + 2) unable.push([name, `the ${name} rarely goes above ${M.spelledNoteName(hi)}`]);
  });
  if (!fits.length || unable.length < 3) return null;
  const answer = pick(rng, fits);
  const wrong = rng.shuffle(unable).slice(0, 3);
  const [lo, hi] = rangeOf(answer).map(M.spelledNoteName);
  const what = `the ${part.name} of bars ${from}-${from + 1}`;
  return {
    topic: "instrument",
    ask: `Which of these instruments could play ${what} at the same pitch?`,
    sentence: `${cap(what)} could be played at the same pitch on {a}.`,
    answer,
    wrong: [wrong.map(([name]) => name)],
    why: `${cap(what)} runs from ${M.spelledNoteName(low)} to ${M.spelledNoteName(high)} (middle C is C4). The <b>${answer}</b> plays from ${lo} to about ${hi}, so it can play all of it at the same pitch, but ${M.andList(wrong.map(([, reason]) => reason))}.`,
  };
}

const lastNoteOf = (ext, bar) => ext.events[notesIn(ext, bar).slice(-1)[0]].note;

// Where the first phrase ends: on a note that is not the key note, answered
// by a phrase that closes on it.
function phraseFact(rng, ext) {
  const isTonic = (bar) => ext.pitches.degree(M.diatonic(lastNoteOf(ext, bar))) === 1;
  if (isTonic(HALF) || !isTonic(BARS)) return null;
  return Object.assign(barFact("phrase", HALF, barNumbers(ext).filter((b) => b < BARS)), {
    ask: `In which bar does the first phrase of the ${ext.line} end?`,
    sentence: `The first phrase of the ${ext.line} ends in bar {}.`,
    why: `The ${ext.line} falls into two four-bar phrases. The first comes to rest in <b>bar ${HALF}</b> on ${M.spelledName(lastNoteOf(ext, HALF))}, `
      + `which is not the key note, so it sounds unfinished; bars ${HALF + 1}-${BARS} answer it and end on the key note, ${keyName(ext.key)}.`,
  });
}

const CADENCE_SOUND = {
  perfect: "chord V to chord I, which sounds finished",
  plagal: "chord IV to chord I, which sounds finished but gentler than V-I",
  imperfect: "a chord moving to chord V, which sounds unfinished",
};

// The cadence closing either phrase, named from the chords both hands play.
// Grade 5 names cadences in a few major keys only.
function cadenceFact(rng, ext) {
  const scope = SCOPE[ext.grade];
  if (!ext.lh || ext.mode !== "major" || !scope.cadenceKeys.includes(ext.key)) return null;
  const atEnd = rng.bool();
  const name = atEnd ? ext.harmony.cadence : "imperfect";
  if (!scope.cadences.includes(name)) return null;
  const [a, b] = atEnd ? [BARS - 1, BARS] : [HALF - 1, HALF];
  const chord = (bar) => {
    const c = ext.harmony.chords[bar - 1];
    return `${c.roman} (${M.spelledName(M.keyScale(ext.key, ext.mode)[c.degree - 1])})`;
  };
  const answer = `${name} cadence`;
  return {
    topic: "cadence",
    ask: `Name the cadence in bars ${a}-${b}.`,
    sentence: `The cadence in bars ${a}-${b} is {a}.`,
    answer,
    wrong: [scope.cadences.filter((c) => c !== name).map((c) => `${c} cadence`)],
    why: `Bar ${a} has chord ${chord(a)} and bar ${b} chord ${chord(b)}: ${CADENCE_SOUND[name]}. That is ${aOrAn(answer)} <b>${answer}</b>.`,
  };
}

function repeatFact(rng, ext) {
  const matches = echoesOfBar1(ext, true);
  if (matches.length !== 1) return null;
  return Object.assign(barFact("repeat", matches[0], range(2, ext.barCount)), {
    group: "repeat",
    ask: `Which bar of the ${ext.line} has the same notes and rhythm as bar 1?`,
    sentence: `Bar 1 of the ${ext.line} comes back with the same notes and rhythm in bar {}.`,
    why: `<b>Bar ${matches[0]}</b> repeats bar 1 note for note, in the same rhythm.`,
  });
}

// The first that holds wins: a match `pitched` or by rhythm alone, else none.
const OPENINGS = [
  { answer: "the same notes and rhythm", pitched: true, said: "opens with exactly the music of bar 1" },
  { answer: "the same rhythm with different notes", pitched: false, said: "keeps the rhythm of bar 1 with new notes" },
  { answer: "different rhythms", said: "opens with a rhythm bar 1 does not have" },
];

function halvesFact(rng, ext) {
  const second = HALF + 1;
  const opening = OPENINGS.find((o) => o.pitched === undefined || barKey(ext, 1, o.pitched) === barKey(ext, second, o.pitched));
  return {
    topic: "halves",
    group: "repeat",
    ask: `How does bar ${second}, where the second phrase begins, compare with bar 1?`,
    sentence: `Bars 1 and ${second} of the ${ext.line} have {}.`,
    answer: opening.answer,
    wrong: [OPENINGS.filter((o) => o !== opening).map((o) => o.answer)],
    why: `Bar ${second} ${opening.said}: <b>${opening.answer}</b>.`,
  };
}

// --- Notated choices ------------------------------------------------------------

// A bar copied as a choice, played as written: no tuplet, ornament or grace
// note, nothing tied over a bar line, at least two notes, and few enough that
// four choice staves sit side by side.
const MOST_COPIED = 6;
function copyableBars(ext) {
  return barNumbers(ext).filter((b) => {
    const at = indicesWhere(ext.events, (e, i) => ext.barOf[i] === b);
    const evs = at.map((i) => ext.events[i]);
    return evs.length <= MOST_COPIED && evs.filter((e) => !e.rest).length >= 2
      && !(at[0] > 0 && ext.events[at[0] - 1].tieToNext) && !evs[evs.length - 1].tieToNext
      && !evs.some((e) => e.tuplet || e.ornament || e.grace);
  });
}

const barEvents = (ext, b) => ext.events.filter((e, i) => ext.barOf[i] === b)
  .map((e) => ({ note: e.note, duration: e.duration, dots: e.dots, rest: !!e.rest, tieToNext: !!e.tieToNext }));
const barBeams = (ext, b) => sliceBars(ext, b, b).beams;

// A choice may reach one step past the extract's own REACH: the first ledger
// line, where a bar moved to another clef or octave often lands.
const CHOICE_REACH = REACH + 1;
const spread = (evs, clef) => Math.max(...evs.filter((e) => !e.rest).map((e) => Math.abs(M.diatonic(e.note) - N.middleLine(clef))));

// The grade's clef that keeps `evs` closest to the stave, `prefer` winning a
// near tie; null if none keeps them within CHOICE_REACH.
function bestClef(ext, evs, prefer) {
  const score = (clef) => spread(evs, clef) - (clef === prefer ? 1 : 0);
  const clef = SCOPE[ext.grade].clefs.reduce((a, c) => (score(c) < score(a) ? c : a));
  return spread(evs, clef) <= CHOICE_REACH ? clef : null;
}

// A note `steps` lines and spaces higher, keeping its departure from the key
// signature; a departure that would need a double sharp or flat is dropped.
function moveSteps(n, steps, sig) {
  const to = helpers.diatonicShift(n, steps);
  const acc = M.keyAccidental(sig, to.letter) + n.accidental - M.keyAccidental(sig, n.letter);
  return M.spelled(to.letter, Math.abs(acc) > 1 ? M.keyAccidental(sig, to.letter) : acc, to.octave);
}

const mapNotes = (evs, f) => evs.map((e, k) => (e.rest ? e : Object.assign({}, e, { note: f(e.note, k) })));
const octaveShift = (evs, by) => mapNotes(evs, (n) => M.spelled(n.letter, n.accidental, n.octave + by));
const soundKey = (evs) => evs.map((e) => `${e.duration}.${e.dots}.${e.rest ? "r" : M.spelledToMidi(e.note)}`).join(" ");
const namesOf = (evs) => evs.filter((e) => !e.rest).map((e) => N.noteName(e.note)).join(", ");
const otherSpelling = (n) => M.spellingsOf(M.spelledToMidi(n)).find((s) => s.letter !== n.letter && Math.abs(s.accidental) <= 1);

function oneStepOff(rng, ext, evs) {
  const k = pick(rng, indicesWhere(evs, (e) => !e.rest));
  const dir = pick(rng, [-1, 1]);
  return mapNotes(evs, (n, j) => (j === k ? moveSteps(n, dir, ext.sig) : n));
}

// Runs of beamable events inside one beat of `timeSignature`.
function beamsIn(evs, timeSignature) {
  const { beat } = RM.metre(timeSignature);
  const beams = [];
  let run = [];
  let runBeat = -1;
  let at = 0;
  const close = () => { if (run.length > 1) beams.push([run[0], run[run.length - 1]]); run = []; };
  evs.forEach((e, k) => {
    const end = at + RM.valueTicks(e.duration, e.dots);
    const b = Math.floor(at / beat);
    at = end;
    if (!RM.beamable(e) || b !== Math.floor((end - 1) / beat)) return close();
    if (b !== runBeat) close();
    runBeat = b;
    run.push(k);
  });
  close();
  return beams;
}

function barStaff(ext, { evs, clef, beams }) {
  const middle = M.fromDiatonic(N.middleLine(clef));
  return N.staffHTML({
    clef,
    keySignature: ext.sig,
    accidentals: "bar",
    beams,
    notes: evs.map((e) => Object.assign({}, e.rest ? middle : e.note, { duration: e.duration, dots: e.dots },
      e.rest ? { rest: true } : {}, e.tieToNext ? { tieToNext: true } : {})),
  });
}

// A part whose choices are bars on a stave, each option { evs, clef, beams }
// with the answer first. An option with no clef that suits it is dropped, as
// is one that sounds like an option before it, so the answer is the only
// choice that sounds as asked. Null when fewer than three choices remain.
function notatedFact(rng, ext, { topic, group, options, ask, why }) {
  if (!options[0].clef) return null;
  const seen = new Set();
  const kept = options.filter(({ evs, clef }) => {
    const k = soundKey(evs);
    if (!clef || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (kept.length < 3) return null;
  const html = kept.map((o) => barStaff(ext, o));
  return { topic, group, ask, why, answer: html[0], choices: rng.shuffle(html.slice()) };
}

// The same sounds in another clef, perhaps with one note spelled another
// way, beside readings that keep the lines and spaces, move a note or shift
// the octave.
function sameSoundFact(rng, ext) {
  if (ext.grade < 4) return null;
  const candidates = copyableBars(ext).flatMap((b) => {
    const evs = barEvents(ext, b);
    return SCOPE[ext.grade].clefs.filter((clef) => clef !== ext.clef && spread(evs, clef) <= CHOICE_REACH).map((clef) => ({ b, clef }));
  });
  if (!candidates.length) return null;
  const { b, clef } = pick(rng, candidates);
  const evs = barEvents(ext, b);
  const beams = barBeams(ext, b);
  let answer = evs;
  let respelling = "";
  const respellable = indicesWhere(evs, (e) => !e.rest && otherSpelling(e.note));
  if (respellable.length && rng.bool()) {
    const k = pick(rng, respellable);
    const from = evs[k].note;
    const to = otherSpelling(from);
    answer = mapNotes(evs, (n, j) => (j === k ? to : n));
    respelling = ` ${N.noteName(from)} is written as ${N.noteName(to)}, another name for the same sound.`;
  }
  const shift = N.middleLine(clef) - N.middleLine(ext.clef);
  const octave = [1, -1].map((by) => octaveShift(evs, by)).find((o) => spread(o, clef) <= CHOICE_REACH);
  const inClef = (notes) => ({ evs: notes, clef, beams });
  return notatedFact(rng, ext, {
    topic: "same-sound",
    group: "rewrite-bar",
    options: [answer, mapNotes(evs, (n) => moveSteps(n, shift, ext.sig)), oneStepOff(rng, ext, evs), octave || oneStepOff(rng, ext, evs)].map(inClef),
    ask: `Which of these sounds exactly the same as bar ${b} of the ${ext.line}?`,
    why: `Bar ${b} is ${namesOf(evs)}. <b>The ${clef}-clef bar</b> has the same pitches in the same rhythm.${respelling}`
      + ` Each other bar sounds different: a note moved, the octave changed, or the ${ext.clef}-clef lines and spaces kept in the ${clef} clef.`,
  });
}

// The bar an octave higher or lower, in whichever clef suits it, beside the
// same pitches, the other octave and the octave with one note moved.
function octaveFact(rng, ext) {
  if (ext.grade < 4) return null;
  const dir = pick(rng, [-1, 1]);
  const bars = copyableBars(ext).filter((b) => bestClef(ext, octaveShift(barEvents(ext, b), dir)));
  if (!bars.length) return null;
  const b = pick(rng, bars);
  const evs = barEvents(ext, b);
  const beams = barBeams(ext, b);
  const answer = octaveShift(evs, dir);
  const clef = bestClef(ext, answer, pick(rng, SCOPE[ext.grade].clefs));
  const other = octaveShift(evs, -dir);
  const way = dir < 0 ? "lower" : "higher";
  return notatedFact(rng, ext, {
    topic: "octave",
    group: "rewrite-bar",
    options: [
      { evs: answer, clef, beams },
      { evs, clef: bestClef(ext, evs, clef), beams },
      { evs: other, clef: bestClef(ext, other, clef), beams },
      { evs: oneStepOff(rng, ext, answer), clef, beams },
    ],
    ask: `Which of these is bar ${b} of the ${ext.line} written an octave ${way}?`,
    why: `Bar ${b} is ${namesOf(evs)}. Every note keeps its letter name and moves ${dir < 0 ? "down" : "up"} an octave:`
      + ` ${namesOf(answer)}, which <b>the ${clef}-clef bar</b> shows.`,
  });
}

const DOUBLED = { 32: "16", 16: "8", 8: "q", q: "h", h: "w", w: "breve" };
const HALVED = Object.fromEntries(Object.entries(DOUBLED).map(([a, b]) => [b, a]));
// `beatDen` gives the denominator of the metre the scaled bar would be
// written in, which decides how its notes are beamed.
const SCALINGS = [
  { word: "doubled", table: DOUBLED, beatDen: (d) => d / 2 },
  { word: "halved", table: HALVED, beatDen: (d) => d * 2 },
];

const withValue = (e, v) => Object.assign({}, e, { duration: v.duration, dots: v.dots });
const valueChange = (from, to) => `${aOrAn(RM.valueName(from))} ${RM.valueName(from)} becomes ${aOrAn(RM.valueName(to))} ${RM.valueName(to)}`;

// The rhythm at twice or half its note values, beside the other scaling, the
// bar as written and the scaled bar with two values swapped. Irregular
// metres are left out: their bars group in twos and threes that beat-by-beat
// beaming would not show.
function scaledRhythmFact(rng, ext) {
  if (ext.grade < 4) return null;
  const m = RM.metre(ext.timeSignature);
  if (m.den === 8 && (m.num === 5 || m.num === 7)) return null;
  const scaling = pick(rng, SCALINGS);
  const other = SCALINGS.find((s) => s !== scaling);
  const { noteValues, rests } = SCOPE[ext.grade];
  const inScope = (e) => (e.rest ? rests : noteValues).includes(RM.valueName(e));
  const scale = (evs, s) => {
    const out = evs.map((e) => Object.assign({}, e, { duration: s.table[e.duration] }));
    return out.every((e) => e.duration && inScope(e)) ? out : null;
  };
  const bars = copyableBars(ext).filter((b) => scale(barEvents(ext, b), scaling));
  if (!bars.length) return null;
  const b = pick(rng, bars);
  const evs = barEvents(ext, b);
  const answer = scale(evs, scaling);
  const scaledOption = (notes, s) => ({ evs: notes, clef: ext.clef, beams: beamsIn(notes, `${m.num}/${s.beatDen(m.den)}`) });
  const options = [scaledOption(answer, scaling), { evs, clef: ext.clef, beams: barBeams(ext, b) }];
  const scaledOther = scale(evs, other);
  if (scaledOther) options.push(scaledOption(scaledOther, other));
  const swapAt = (k) => {
    const swapped = answer.slice();
    swapped[k] = withValue(answer[k], answer[k + 1]);
    swapped[k + 1] = withValue(answer[k + 1], answer[k]);
    return swapped;
  };
  const swaps = range(0, evs.length - 2).filter((k) => RM.valueName(answer[k]) !== RM.valueName(answer[k + 1])
    && swapAt(k).every(inScope));
  if (swaps.length) options.push(scaledOption(swapAt(pick(rng, swaps)), scaling));
  const changes = [...new Map(evs.map((e, k) => [RM.valueName(e), valueChange(e, answer[k])])).values()];
  return notatedFact(rng, ext, {
    topic: "scaled-rhythm",
    group: "scaled-rhythm",
    options,
    ask: `Which of these is bar ${b} of the ${ext.line} with every note value ${scaling.word}, the pitches staying the same?`,
    why: `With every value ${scaling.word}, ${M.andList(changes)}, and the notes keep their order and pitches.`,
  });
}

// The phrase, cadence and halves facts read the phrase engine's plan, which
// only a composed extract has.
const planned = (build) => (rng, ext) => (ext.harmony ? build(rng, ext) : null);

const BUILDERS = [
  keyFact, scaleFact, timeFact,
  (rng, ext) => termFact(rng, ext, "tempo"),
  (rng, ext) => termFact(rng, ext, "dynamic"),
  nameFact, degreeFact, intervalFact, handsIntervalFact, curveFact,
  (rng, ext) => signFacts(rng, ext, ext.features.articulation, "articulation"),
  (rng, ext) => signFacts(rng, ext, ext.features.hairpin, "hairpin"),
  ornamentFact, valueFact, worthFact,
  (rng, ext) => extremeFacts(rng, ext, "highest"),
  (rng, ext) => extremeFacts(rng, ext, "lowest"),
  sameRhythmFact, countPitchFact, valuesFact, intervalCountFact,
  instrumentFact, handFact, suitabilityFact,
  planned(phraseFact), planned(cadenceFact), repeatFact, planned(halvesFact),
  sameSoundFact, octaveFact, scaledRhythmFact,
];

// --- Formats ------------------------------------------------------------------

function untrue(f) {
  const key = f.key || String;
  return (f.untrue || f.choices || f.wrong.flat()).filter((x) => key(x) !== key(f.answer));
}

const FORMATS = {
  pick: (f) => !!f.ask && !f.number,
  number: (f) => !!f.number,
  complete: (f) => !!f.sentence,
  trueFalse: (f) => !!f.sentence && untrue(f).length > 0,
};

const BLANK = "…";

function fill(sentence, value) {
  const out = sentence.replace("{a}", value === BLANK ? value : `${aOrAn(value)} ${value}`).replace("{}", value);
  return value === BLANK ? out.replace(`${BLANK}.`, BLANK) : out;
}

function asPart(rng, fact, format) {
  const base = { kind: fact.topic, format, explanation: fact.why, ...(fact.about ? { about: fact.about } : {}) };
  if (format === "trueFalse") {
    const truth = rng.bool();
    const claim = fill(fact.sentence, truth ? fact.answer : pick(rng, untrue(fact)));
    return Object.assign(base, { prompt: `True or false? ${claim}`, choices: ["True", "False"], answer: truth ? "True" : "False" });
  }
  const prompt = format === "complete" ? `Complete the sentence: ${fill(fact.sentence, BLANK)}` : fact.ask;
  const list = fact.choices || tieredChoices(rng, fact.answer, fact.wrong, { key: fact.key });
  return Object.assign(base, { prompt, choices: list, answer: fact.answer });
}

// One fact per format slot, the scarcest formats filled first. A set never
// asks two facts on one topic, stars more than one pair of notes, or names
// the key in one part and asks for it in another. Null when this extract
// cannot fill every slot.
function chooseParts(rng, ext) {
  const facts = rng.shuffle(BUILDERS.flatMap((b) => [].concat(b(rng, ext) || [])));
  const slots = SECTION[ext.grade].formats;
  const chosen = new Array(slots.length).fill(null);
  const taken = () => chosen.filter(Boolean).map((c) => c.fact);
  const group = (f) => f.group || f.topic;
  const fits = (f) => taken().every((c) => group(c) !== group(f) && !(c.marked && f.marked)
    && !(c.asksKey && f.namesKey) && !(c.namesKey && f.asksKey));
  const place = (f, i) => { chosen[i] = { fact: f, format: slots[i] }; };
  const needs = EXTRACT_KINDS[ext.kind].needs;
  if (needs) {
    const options = facts.filter((f) => f.topic === needs).flatMap((f) => slots.map((s, i) => [f, i]).filter(([, i]) => FORMATS[slots[i]](f)));
    if (!options.length) return null;
    place(...pick(rng, options));
  }
  for (const format of ["number", "pick", "trueFalse", "complete"]) {
    for (let i = 0; i < slots.length; i++) {
      if (slots[i] !== format || chosen[i]) continue;
      const f = facts.find((x) => FORMATS[format](x) && fits(x));
      if (!f) return null;
      place(f, i);
    }
  }
  return chosen;
}

function extractQuestion(rng, grade) {
  const section = SECTION[grade];
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const kind = pick(rng, section.kinds);
    const ext = (kind !== "passage" && rng.bool(REAL_SHARE) && realExtract(rng, grade, kind)) || buildExtract(rng, grade, kind);
    const chosen = ext && chooseParts(rng, ext);
    if (!chosen) continue;
    const withMarks = chosen.find((c) => c.fact.marked);
    const specs = systems(ext, withMarks ? withMarks.fact.marked : []);
    const parts = chosen.map((c) => asPart(rng, c.fact, c.format));
    const text = `${EXTRACT_KINDS[ext.kind].intro(ext)} then answer the questions about it.`;
    const described = specs.map((spec, k) => `Bars ${k * HALF + 1} to ${(k + 1) * HALF}: ${N.describe(spec)}`);
    return {
      prompt: text + specs.map(staffBlock).join(""),
      a11yText: [text.replace(/<[^>]+>/g, "")].concat(described).join(" "),
      extract: { parts },
      explanation: ext.credit,
      meta: { type: "extract", about: parts.flatMap((p) => p.about || []), key: ext.key, mode: ext.mode, kind: ext.kind, ...(ext.excerpt ? { excerpt: ext.excerpt.id } : {}) },
    };
  }
  throw new Error(`No Grade ${grade} extract set in ${MAX_ATTEMPTS} tries`);
}

const api = { extractQuestion, SECTION };

export default api;
