/* content/generators/extract.js - question sets on one short extract.
 *
 * A set prints a few bars of music in a key, with a tempo word, a dynamic and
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
 * The extract is a score: the melody's events with its bars, slurs and
 * hairpins and the signs written on its notes, an optional left hand (`lh`)
 * for piano, the key, metre and any named instrument. The builders below
 * compose one, but the facts read only the score (readFeatures finds its
 * signs), so a score from another source can take its place.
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

const { pick, tieredChoices, staffBlock, a11y, keyName, cap, aOrAn, keyPitches, keyWalk } = helpers;
const { pickScopeKey } = buildTasks;
const { composeBar, flatten } = rhythmBuild;
const { termMeaningQuestion, termsUpTo, signsUpTo, writtenForm, withSign, passageKindQuestion, PASSAGE_INSTRUMENTS } = terminology;
const { INTERVAL_NAME_POOL, G4_INTERVAL_POOL, intervalNumberChoices } = intervals;
const { SIGNS } = signsData;
const { ORNAMENTS } = ornamentsData;
const { SOUNDING_RANGES } = instrumentsData;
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

// What each extract kind is called, and the topic a set on it must include.
const EXTRACT_KINDS = {
  melody: { noun: "melody" },
  passage: { noun: "passage", needs: "instrument" },
  piano: { noun: "music", line: "right-hand part", needs: "instrument" },
};

// The melody stays within this many steps of the clef's middle line: on the
// stave, or a ledger line beyond it.
const REACH = 5;
const ORDINAL_POSITION = ["first", "second", "third"];
const NUMBER_WORD = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 9: "nine", 12: "twelve" };
const VALUE_NAMES = ["w", "h", "q", "8", "16"].map((d) => RM.VALUE_NAME[d]);
const G5_INTERVAL_POOL = G4_INTERVAL_POOL.concat(G4_INTERVAL_POOL.map((name) => {
  const [quality, num] = name.split(" ");
  return `${quality} ${M.ordinal((num === "octave" ? 8 : parseInt(num, 10)) + 7)}`;
}));
const MAX_ATTEMPTS = 40;

// --- The extract ------------------------------------------------------------

const rhythmOf = (events) => events.map((e) => `${e.duration}.${e.dots}.${e.rest ? "r" : "n"}`).join(" ");
const midi = (n) => M.spelledToMidi(n);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const barNumbers = (ext) => range(1, ext.barCount);

// Bar numbers (from 1) and each bar's first event index for flattened bars.
function withBars(flat) {
  const starts = [0].concat(flat.barlines.map((i) => i + 1));
  let bar = 0;
  const barOf = flat.events.map((_, i) => (starts[bar] === i ? ++bar : bar));
  return Object.assign(flat, { barOf, starts });
}

// Bars of events. One bar after the first may copy the first bar's rhythm
// with new pitches; the melody ends on the key note, approached from the
// leading note so a minor key shows its raised 7th.
function composeMelody(rng, ext) {
  const { timeSignature, barCount, pitches, centre } = ext;
  const pitch = keyWalk(rng, pitches, centre, REACH);
  const echo = rng.bool(0.6) ? rng.int(1, barCount - 2) : -1;
  const bars = [];
  for (let b = 0; b < barCount; b++) {
    const groups = b === echo
      ? bars[0].map((g) => g.map((e) => Object.assign({}, e, { note: pitch() })))
      : composeBar(rng, timeSignature, pitch, { longChance: b === barCount - 1 ? 0.6 : 0.3 });
    bars.push(groups);
  }
  const flat = flatten(bars);
  const events = flat.events;
  const last = events[events.length - 1];
  const below = centre - (pitches.degree(centre) - 1);
  const home = [below, below + 7].sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre))[0];
  const before = events[events.length - 2];
  Object.assign(last, { rest: false, note: pitches.at(home) });
  Object.assign(before, { rest: false, note: pitches.at(home - 1) });
  return withBars(flat);
}

const triadDegrees = (root) => [0, 2, 4].map((k) => ((root - 1 + k) % 7) + 1);

const VALUES = ["w", "h", "q", "8", "16"].flatMap((duration) => [[duration, 1], [duration, 0]])
  .sort((a, b) => RM.valueTicks(...b) - RM.valueTicks(...a));

// A left hand of held tonic or dominant bass notes, whichever triad holds
// more of the bar's melody, ending on the tonic. A bar no single value fills
// holds the note across tied values, each a whole number of beats.
function composeBass(ext) {
  const { timeSignature, barCount, pitches } = ext;
  const m = RM.metre(timeSignature);
  const low = N.middleLine("bass") - 4;
  const bars = range(1, barCount).map((b) => {
    const degrees = notesIn(ext, b).map((i) => pitches.degree(M.diatonic(ext.events[i].note)));
    const fit = (root) => degrees.filter((d) => triadDegrees(root).includes(d)).length;
    const root = b < barCount && fit(5) > fit(1) ? 5 : 1;
    const note = pitches.at(range(low, low + 6).find((d) => pitches.degree(d) === root));
    const held = [];
    for (let left = m.bar; left > 0;) {
      const [duration, dots] = VALUES.find((v) => RM.valueTicks(...v) <= left && RM.valueTicks(...v) % m.beat === 0);
      held.push({ note, duration, dots, rest: false, tieToNext: true });
      left -= RM.valueTicks(duration, dots);
    }
    held[held.length - 1].tieToNext = false;
    return [held];
  });
  return Object.assign(withBars(flatten(bars)), { clef: "bass", slurs: [], hairpins: [] });
}

const notesIn = (line, bar) => line.events.map((e, i) => i).filter((i) => line.barOf[i] === bar && !line.events[i].rest);
const soundingIn = (line) => line.events.map((e, i) => i).filter((i) => !line.events[i].rest);

// "the second note of bar 3", counted over notes, not rests.
function placeOf(ext, i) {
  const notes = notesIn(ext, ext.barOf[i]);
  const k = notes.indexOf(i);
  const which = k === notes.length - 1 && k > 0 ? "last" : ORDINAL_POSITION[k];
  return which ? `the ${which} note of bar ${ext.barOf[i]}${ext.lh ? " in the right hand" : ""}` : null;
}

// A tie or a slur over the bar line after bar 1 or 2. A tie needs the same
// pitch on both sides, so the note after the bar line is changed to match; a
// slur needs a different one.
function addCurve(rng, ext) {
  const a = pick(rng, ext.barlines.slice(0, Math.max(1, ext.barCount - 2)));
  const b = a + 1;
  const ev = ext.events;
  if (ev[a].rest || ev[b].rest || b >= ev.length - 2) return;
  const tie = rng.bool();
  const from = M.diatonic(ev[a].note);
  if (tie) {
    ev[b].note = Object.assign({}, ev[a].note);
    ev[a].tieToNext = true;
  } else {
    if (from === M.diatonic(ev[b].note)) ev[b].note = ext.pitches.at(from + (from > ext.centre ? -1 : 1));
    ext.slurs.push([a, b]);
  }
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
  const candidates = ext.events.map((e, i) => i).filter((i) => {
    const e = ext.events[i];
    return i > 0 && i < ext.events.length - 2 && !e.rest && !e.articulation && !e.tieToNext && !ext.events[i - 1].tieToNext
      && RM.valueTicks(e.duration, e.dots) >= RM.TICKS_PER_CROTCHET && placeOf(ext, i);
  });
  if (!candidates.length) return;
  const i = pick(rng, candidates);
  const signed = withSign(pick(rng, ORNAMENTS), ext.events[i].note, ext.sig);
  Object.assign(ext.events[i], { ornament: signed.ornament, grace: signed.grace });
}

function addOpening(rng, ext) {
  const pool = termsUpTo(ext.grade);
  const first = ext.events[0];
  first.text = writtenForm(pick(rng, pool.filter((t) => t.cat === "tempo")));
  first.dynamic = writtenForm(pick(rng, pool.filter((t) => t.cat === "dynamics" && t.loud)));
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

  const marked = ev.map((e, i) => i).filter((i) => ev[i].articulation);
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
  const term = (cat, text) => pool.find((t) => (cat === "tempo" ? t.cat === "tempo" : t.cat === "dynamics") && writtenForm(t) === text);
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
  const { key, mode, label } = pickScopeKey(rng, grade);
  const player = kind === "passage" ? instrumentFor(rng, grade) : null;
  let clef = kind === "piano" ? "treble" : pick(rng, scope.clefs);
  if (player) clef = player.clef;
  const timeSignature = pick(rng, scope.timeSignatures);
  const m = RM.metre(timeSignature);
  const { noun, line = noun } = EXTRACT_KINDS[kind];
  const ext = {
    grade, kind, noun, line, key, mode, label, clef, timeSignature, player,
    sig: M.keySignature(key, mode),
    pitches: keyPitches(key, mode),
    centre: N.middleLine(clef),
    barCount: m.bar / m.beat > 4 ? 3 : 4,
    slurs: [],
    hairpins: [],
    lh: null,
  };
  Object.assign(ext, composeMelody(rng, ext));
  if (kind === "piano") ext.lh = composeBass(ext);
  [addCurve, addArticulation, addHairpin, addOrnament, addOpening].forEach((add) => add(rng, ext));
  ext.features = readFeatures(ext);
  return ext;
}

function lineSpec(ext, line, marked) {
  return {
    clef: line.clef,
    keySignature: ext.sig,
    timeSignature: ext.timeSignature,
    accidentals: "bar",
    barlines: line.barlines,
    beams: line.beams,
    slurs: line.slurs,
    hairpins: line.hairpins,
    endBar: "final",
    notes: line.events.map((e, i) => {
      const n = Object.assign({}, e.note, { duration: e.duration, dots: e.dots });
      ["rest", "tieToNext", "articulation", "ornament", "grace", "text", "dynamic"].forEach((f) => { if (e[f]) n[f] = e[f]; });
      if (marked.some(([l, j]) => l === line && j === i)) n.mark = true;
      return n;
    }),
  };
}

function staffSpec(ext, marked) {
  const upper = lineSpec(ext, ext, marked);
  return ext.lh ? { brace: true, staves: [upper, lineSpec(ext, ext.lh, marked)] } : upper;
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
  return M.spelledPitchClass(tonic) + mode;
}

// A note as it must be written against the key signature: B♮ in C minor.
function shownName(n, sig) {
  return n.accidental === 0 && M.keyAccidental(sig, n.letter) !== 0 ? `${n.letter}♮` : M.spelledName(n);
}

function scopeKeys(grade) {
  const scope = SCOPE[grade];
  return scope.majorKeys.map((k) => ({ key: k, mode: "major" })).concat(scope.minorKeys.map((k) => ({ key: k, mode: "minor" })));
}

const keyLabel = ({ key, mode }) => `${keyName(key)} ${mode}`;

function keyFact(rng, ext) {
  const { key, mode, label, sig, grade, noun } = ext;
  const relative = mode === "major" ? `${keyName(M.relativeMinorOf(key))} minor` : `${keyName(M.relativeMajorOf(key))} major`;
  const others = scopeKeys(grade).map(keyLabel);
  const parallel = `${keyName(key)} ${mode === "major" ? "minor" : "major"}`;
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
    why = `A key signature of ${sigText} could mean ${relative} or ${label}. The ${raised} is the raised 7th of ${label}, and the ${noun} ends on ${tonic}, so it is ${label}.`;
  }
  return {
    topic: "key",
    asksKey: true,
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
    const names = new Set(M.scale(k.key, k.mode === "minor" ? "harmonicMinor" : "major").map((n) => M.spelledName(n)));
    return [...written].filter((n) => !names.has(n));
  };
  const own = { key: ext.key, mode: ext.mode };
  const wrong = scopeKeys(ext.grade).filter((k) => misses(k).length);
  if (!wrong.length) return null;
  const answer = scaleName(own);
  return {
    topic: "key",
    asksKey: true,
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
  const otherBars = barNumbers(ext).filter((b) => b !== feature.bar).map(String);
  const what = `It is ${aOrAn(sign.name)} <b>${sign.name}</b>: ${sign.meaning}. ${sign.note}`;
  const meaning = { topic, answer: sign.meaning, wrong: [close.map((s) => s.meaning), pool.map((s) => s.meaning)], why: what };
  const inBar = { topic, number: true, answer: String(feature.bar), wrong: [otherBars], why: `The ${sign.name} is in <b>bar ${feature.bar}</b>. ${what}` };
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
    fromSig = ` The ${word} is not in the key signature: it is the raised 7th of ${ext.label}, written as an accidental that lasts to the end of the bar.`;
  } else if (n.accidental !== 0) {
    fromSig = ` The ${word} comes from the key signature, which applies to every ${n.letter} in every octave.`;
  }
  return {
    topic: "name",
    ask: `Name ${place}.`,
    sentence: `${cap(place)} is {}.`,
    answer,
    wrong: [[plain].concat(neighbours)],
    key: M.spelledPitchClass,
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
    return { ask: "Give the number of the interval", answer, choices: list };
  }
  const pool = { 3: INTERVAL_NAME_POOL, 4: G4_INTERVAL_POOL }[grade] || G5_INTERVAL_POOL;
  const sameNumber = pool.filter((x) => x.endsWith(" " + M.ordinal(iv.number)));
  return { ask: "Name the interval (number and type)", answer: iv.name, choices: tieredChoices(rng, iv.name, [sameNumber, pool]) };
}

function lowHigh(a, b) {
  return midi(a) <= midi(b) ? [a, b] : [b, a];
}

// Grades 1-3 name intervals above the key note only, so the lower note of the
// pair must be the key note; Grade 4 on, any two neighbouring notes in the key.
function intervalPairs(ext) {
  const out = [];
  const ev = ext.events;
  for (let i = 0; i + 1 < ev.length; i++) {
    if (ev[i].rest || ev[i + 1].rest || ev[i].tieToNext) continue;
    const [low, high] = lowHigh(ev[i].note, ev[i + 1].note);
    const iv = M.interval(low, high);
    if (iv.number < 2 || iv.number > 8 || !iv.quality) continue;
    if (ext.grade <= 3 && ext.pitches.degree(M.diatonic(low)) !== 1) continue;
    out.push({ at: [i, i + 1], low, high, iv });
  }
  return out;
}

function markedIntervalFact(rng, ext, low, high, iv, marked, ask) {
  const { ask: name, answer, choices: list } = intervalChoices(rng, iv, ext.grade);
  const span = ext.grade >= 3 ? ` It spans ${M.semitoneCount(iv.semitones)}.` : "";
  const simple = iv.compound && M.interval(low, M.spelled(high.letter, high.accidental, high.octave - 1)).name;
  const compound = simple ? ` Take away the octave and it is ${aOrAn(simple)} ${simple}.` : "";
  return {
    topic: "marked",
    marked,
    ask: `${name} between ${ask}.`,
    sentence: `The interval between the notes marked * is {a}.`,
    answer,
    choices: list,
    why: `From ${M.spelledName(low)} up to ${M.spelledName(high)} is ${iv.number} letter names counting both ends, ${aOrAn(answer)} <b>${answer}</b>.${compound}${span}`,
  };
}

function intervalFact(rng, ext) {
  const pairs = intervalPairs(ext);
  if (!pairs.length) return null;
  const p = pick(rng, pairs);
  return markedIntervalFact(rng, ext, p.low, p.high, p.iv, p.at.map((i) => [ext, i]), "the two notes marked *");
}

// Ticks from the start to each event.
function onsets(line) {
  let t = 0;
  return line.events.map((e) => { const at = t; t += RM.valueTicks(e.duration, e.dots); return at; });
}

// A right-hand note and the left-hand note struck with it, a compound
// interval at most two octaves apart.
function handsIntervalFact(rng, ext) {
  if (!ext.lh) return null;
  const upper = onsets(ext);
  const lower = onsets(ext.lh);
  const pairs = [];
  ext.events.forEach((e, i) => {
    const j = lower.indexOf(upper[i]);
    const struck = (line, k) => k >= 0 && !line.events[k].rest && !(k > 0 && line.events[k - 1].tieToNext);
    if (!struck(ext, i) || !struck(ext.lh, j)) return;
    const iv = M.interval(ext.lh.events[j].note, e.note);
    if (iv.quality && iv.number >= 2 && iv.number <= 14 && G5_INTERVAL_POOL.includes(iv.name)) pairs.push({ i, j, iv });
  });
  if (!pairs.length) return null;
  const { i, j, iv } = pick(rng, pairs);
  return markedIntervalFact(rng, ext, ext.lh.events[j].note, ext.events[i].note, iv, [[ext, i], [ext.lh, j]],
    "the two notes marked *, one in each hand");
}

function extremeFacts(rng, ext, end) {
  const notes = allNotes(ext);
  const target = (end === "highest" ? Math.max : Math.min)(...notes.map(midi));
  const at = notes.filter((n) => midi(n) === target);
  const name = M.spelledName(at[0]);
  const bars = [...new Set(at.map((n) => n.bar))];
  const where = ext.lh ? (end === "highest" ? " It is in the right hand." : " It is in the left hand.") : "";
  const facts = [];
  const others = [...new Set(notes.map((n) => M.spelledName(n)))].filter((x) => M.spelledPitchClass(x) !== M.spelledPitchClass(name));
  if (others.length >= 2) {
    facts.push({
      topic: end,
      ask: `What is the ${end} note in the ${ext.noun}?`,
      sentence: `The ${end} note in the ${ext.noun} is {}.`,
      answer: name,
      wrong: [others],
      key: M.spelledPitchClass,
      why: `The ${end} note is <b>${name}</b>, in bar ${bars.join(" and bar ")}.${where} ${end === "highest" ? "Higher" : "Lower"} on the stave means ${end === "highest" ? "higher" : "lower"} in pitch, whatever the clef.`,
    });
  }
  if (bars.length === 1) {
    facts.push({
      topic: end,
      number: true,
      ask: `In which bar is the ${end} note?`,
      sentence: `The ${end} note in the ${ext.noun} is in bar {}.`,
      answer: String(bars[0]),
      wrong: [barNumbers(ext).filter((b) => b !== bars[0]).map(String)],
      why: `The ${end} note, ${name}, is in <b>bar ${bars[0]}</b>.${where}`,
    });
  }
  return facts;
}

// Every sounding note of the extract, both hands, each with its bar.
function allNotes(ext) {
  return [ext].concat(ext.lh ? [ext.lh] : []).flatMap((line) => soundingIn(line).map((i) => Object.assign({ bar: line.barOf[i] }, line.events[i].note)));
}

function sameRhythmFact(rng, ext) {
  const barEvents = (b) => ext.events.filter((e, i) => ext.barOf[i] === b);
  const first = rhythmOf(barEvents(1));
  const matches = range(2, ext.barCount).filter((b) => rhythmOf(barEvents(b)) === first);
  if (matches.length !== 1) return null;
  return {
    topic: "rhythm",
    number: true,
    ask: `Which bar of the ${ext.line} has exactly the same rhythm as bar 1?`,
    sentence: `The rhythm of bar 1 of the ${ext.line} comes back exactly in bar {}.`,
    answer: String(matches[0]),
    wrong: [range(2, ext.barCount).filter((b) => b !== matches[0]).map(String)],
    why: `<b>Bar ${matches[0]}</b> repeats the rhythm of bar 1 with different notes. Repeating a rhythm while the pitches change is one of the commonest ways a melody holds together.`,
  };
}

const CROTCHET_SHARE = { 0.25: "a quarter of a crotchet", 0.5: "half a crotchet", 0.75: "three quarters of a crotchet", 1: "one crotchet" };

// The last note, or a rest that is the only one in its bar.
function valueFact(rng, ext) {
  const ev = ext.events;
  const rests = ev.map((e, i) => i).filter((i) => ev[i].rest && ev.filter((x, j) => x.rest && ext.barOf[j] === ext.barOf[i]).length === 1);
  const i = rests.length && rng.bool() ? pick(rng, rests) : ev.length - 1;
  const e = ev[i];
  const answer = RM.valueName(e);
  const suffix = e.rest ? " rest" : "";
  const pool = VALUE_NAMES.flatMap((v) => [v, `dotted ${v}`]).map((v) => v + suffix);
  const near = [RM.valueName(Object.assign({}, e, { dots: e.dots ? 0 : 1 }))];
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

// A count answered from nearby numbers, none below `min`.
function countFact(topic, n, min) {
  return { topic, number: true, answer: String(n), wrong: [[n - 1, n + 1], [n + 2, n - 2], [n + 3]].map((t) => t.filter((x) => x >= min).map(String)) };
}

// How long a note lasts in a shorter value: a dotted crotchet is three quavers.
function worthFact(rng, ext) {
  const options = nameablePositions(ext).flatMap((i) => {
    const e = ext.events[i];
    if (e.tieToNext || (i > 0 && ext.events[i - 1].tieToNext)) return [];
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
  const keyOf = (i) => (byDegree ? ext.pitches.degree(M.diatonic(part.events[i].note)) : M.spelledName(part.events[i].note));
  const notes = soundingIn(part);
  const tied = new Set(notes.filter((i) => part.events[i].tieToNext).map(keyOf));
  const groups = new Map();
  notes.forEach((i) => groups.set(keyOf(i), (groups.get(keyOf(i)) || []).concat(i)));
  const usable = [...groups].filter(([k, list]) => list.length >= 2 && !tied.has(k));
  if (!usable.length) return null;
  const [k, list] = pick(rng, usable);
  const n = list.length;
  const bars = [...new Set(list.map((i) => part.barOf[i]))];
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
    why: `${cap(what)}${byDegree ? `, ${M.spelledName(part.events[list[0]].note)},` : ""} appears <b>${n}</b> times in the ${part.name}, in bar ${M.andList(bars.map(String))}.`,
  });
}

// How many of one value the melody holds, or how many bars hold one.
function valuesFact(rng, ext) {
  const ev = ext.events;
  const names = [...new Set(ev.map((e) => RM.valueName(e)))];
  const name = pick(rng, names);
  const at = ev.map((e, i) => i).filter((i) => RM.valueName(ev[i]) === name);
  const bars = [...new Set(at.map((i) => ext.barOf[i]))];
  const roll = rng.next();
  if (roll < 0.35 && bars.length === 1) {
    return {
      topic: "values",
      number: true,
      ask: `In which bar of the ${ext.line} is the only ${name}?`,
      sentence: `The only ${name} in the ${ext.line} is in bar {}.`,
      answer: String(bars[0]),
      wrong: [barNumbers(ext).filter((b) => b !== bars[0]).map(String)],
      why: `There is one ${name}, in <b>bar ${bars[0]}</b>.`,
    };
  }
  if (roll < 0.7 && at.length >= 2 && at.length <= 9) {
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
  const pool = ext.grade === 4 ? G4_INTERVAL_POOL : G5_INTERVAL_POOL;
  const name = (a, b) => M.interval(...lowHigh(a, b)).name;
  const ev = ext.events;
  const notes = soundingIn(ext);
  const adjacent = range(0, ev.length - 2).filter((i) => !ev[i].rest && !ev[i + 1].rest).map((i) => name(ev[i].note, ev[i + 1].note));
  const across = range(0, notes.length - 2).map((k) => name(ev[notes[k]].note, ev[notes[k + 1]].note));
  const count = (list, n) => list.filter((x) => x === n).length;
  const names = [...new Set(across)].filter((n) => pool.includes(n) && count(across, n) === count(adjacent, n));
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
  return { topic: "instrument", ask: kind.question, answer: kind.answer, choices: kind.choices, why: kind.why };
}

function ornamentFact(rng, ext) {
  const orn = ext.features.ornament;
  if (!orn) return null;
  const place = placeOf(ext, orn.at);
  return {
    topic: "ornament",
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
  const namesIn = (line, b) => new Set(notesIn(line, b).map((i) => M.spelledName(line.events[i].note)));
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
const withOctave = (n) => M.spelledName(n) + n.octave;

// Which instrument could play two bars of one hand at the same pitch. An
// instrument counts as unable only when the part runs more than a whole tone
// past its usual range, so no choice rests on a disputed edge.
function suitabilityFact(rng, ext) {
  if (!ext.lh) return null;
  const part = partOf(rng, ext);
  const from = rng.int(1, ext.barCount - 1);
  const notes = soundingIn(part).filter((i) => part.barOf[i] === from || part.barOf[i] === from + 1).map((i) => part.events[i].note);
  const [low, high] = [Math.min, Math.max].map((f) => notes.find((n) => midi(n) === f(...notes.map(midi))));
  const fits = [];
  const unable = [];
  Object.keys(SOUNDING_RANGES).forEach((name) => {
    const [lo, hi] = rangeOf(name);
    if (midi(lo) <= midi(low) && midi(high) <= midi(hi)) fits.push(name);
    else if (midi(low) < midi(lo) - 2) unable.push([name, `the ${name} cannot play below ${withOctave(lo)}`]);
    else if (midi(high) > midi(hi) + 2) unable.push([name, `the ${name} rarely goes above ${withOctave(hi)}`]);
  });
  if (!fits.length || unable.length < 3) return null;
  const answer = pick(rng, fits);
  const wrong = rng.shuffle(unable).slice(0, 3);
  const [lo, hi] = rangeOf(answer).map(withOctave);
  const what = `the ${part.name} of bars ${from}-${from + 1}`;
  return {
    topic: "instrument",
    ask: `Which of these instruments could play ${what} at the same pitch?`,
    sentence: `${cap(what)} could be played at the same pitch on {a}.`,
    answer,
    wrong: [wrong.map(([name]) => name)],
    why: `${cap(what)} runs from ${withOctave(low)} to ${withOctave(high)} (middle C is C4). The <b>${answer}</b> plays from ${lo} to about ${hi}, so it can play all of it at the same pitch, but ${M.andList(wrong.map(([, reason]) => reason))}.`,
  };
}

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
  const base = { kind: fact.topic, format, explanation: fact.why };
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
  const fits = (f) => taken().every((c) => c.topic !== f.topic && !(c.marked && f.marked)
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
    const ext = buildExtract(rng, grade, pick(rng, section.kinds));
    const chosen = chooseParts(rng, ext);
    if (!chosen) continue;
    const withMarks = chosen.find((c) => c.fact.marked);
    const spec = staffSpec(ext, withMarks ? withMarks.fact.marked : []);
    const parts = chosen.map((c) => asPart(rng, c.fact, c.format));
    const intro = { melody: "Read this melody,", passage: `This passage is for the <b>${ext.player && ext.player.inst.name}</b>. Read it,`, piano: "This music is for piano. Read it," }[ext.kind];
    const text = `${intro} then answer the questions about it.`;
    return {
      prompt: text + staffBlock(spec),
      a11yText: a11y(text.replace(/<[^>]+>/g, ""), spec),
      extract: { parts },
      meta: { type: "extract", key: ext.key, mode: ext.mode, kind: ext.kind },
    };
  }
  throw new Error(`No Grade ${grade} extract set in ${MAX_ATTEMPTS} tries`);
}

const api = { extractQuestion, SECTION, G5_INTERVAL_POOL };

export default api;
