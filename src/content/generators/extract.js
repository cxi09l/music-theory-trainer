/* content/generators/extract.js - question sets on one short extract.
 *
 * A set prints a few bars of melody in a key, with a tempo word, a dynamic and
 * the usual signs, and asks several questions about it in turn: the key, the
 * time signature, a note, an interval, a term, a sign, a repeated rhythm. Each
 * answer has to be read off the same score, as in the music-in-context
 * section of a theory paper. From the grade that adds orchestral instruments,
 * the extract is a passage for a named instrument, in that instrument's clef,
 * and the set may ask about the instrument or an ornament.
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

const { pick, choices, tieredChoices, staffBlock, a11y, keyName, cap, aOrAn, keyPitches, keyWalk } = helpers;
const { pickScopeKey } = buildTasks;
const { composeBar, flatten } = rhythmBuild;
const { termMeaningQuestion, termsUpTo, signsUpTo, writtenForm, withSign, passageKindQuestion, PASSAGE_INSTRUMENTS } = terminology;
const { INTERVAL_NAME_POOL, G4_INTERVAL_POOL, intervalNumberChoices } = intervals;
const { SIGNS } = signsData;
const { ORNAMENTS } = ornamentsData;
const SCOPE = curriculum.WRITTEN_SCOPE;

const PARTS_PER_SET = 5;
// The melody stays within this many steps of the clef's middle line: on the
// stave, or a ledger line beyond it.
const REACH = 5;
const ORDINAL_POSITION = ["first", "second", "third"];
const NUMBER_WORD = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 9: "nine", 12: "twelve" };
const VALUE_NAMES = ["w", "h", "q", "8", "16"].map((d) => RM.VALUE_NAME[d]);

// --- The extract ------------------------------------------------------------

const rhythmOf = (events) => events.map((e) => `${e.duration}.${e.dots}.${e.rest ? "r" : "n"}`).join(" ");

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
  const starts = [0].concat(flat.barlines.map((i) => i + 1));
  let bar = 0;
  const barOf = events.map((_, i) => (starts[bar] === i ? ++bar : bar));
  return Object.assign(flat, { barOf, starts });
}

const notesIn = (ext, bar) => ext.events.map((e, i) => i).filter((i) => ext.barOf[i] === bar && !ext.events[i].rest);

// "the second note of bar 3", counted over notes, not rests.
function placeOf(ext, i) {
  const notes = notesIn(ext, ext.barOf[i]);
  const k = notes.indexOf(i);
  const which = k === notes.length - 1 && k > 0 ? "last" : ORDINAL_POSITION[k];
  return which ? `the ${which} note of bar ${ext.barOf[i]}` : null;
}

// A tie or a slur over the bar line after bar 1 or 2. A tie needs the same
// pitch on both sides, so the note after the bar line is changed to match; a
// slur needs a different one.
function addCurve(rng, ext) {
  const a = pick(rng, ext.barlines.slice(0, Math.max(1, ext.barCount - 2)));
  const b = a + 1;
  const ev = ext.events;
  if (ev[a].rest || ev[b].rest || b >= ev.length - 2) return null;
  const tie = rng.bool();
  const from = M.diatonic(ev[a].note);
  if (tie) {
    ev[b].note = Object.assign({}, ev[a].note);
    ev[a].tieToNext = true;
  } else {
    if (from === M.diatonic(ev[b].note)) ev[b].note = ext.pitches.at(from + (from > ext.centre ? -1 : 1));
    ext.slurs.push([a, b]);
  }
  return { tie, from: ext.barOf[a] };
}

const ARTICULATIONS = ["staccato", "accent", "tenuto", "staccatissimo", "marcato"];
const ON_EVERY_NOTE = ["staccato", "tenuto", "staccatissimo"];

// In a bar with no curve, staccato and its kin mark every note, since they
// say how a run is played; an accent picks out the first note alone.
function addArticulation(rng, ext) {
  const sign = pick(rng, signsUpTo(ext.grade).filter((s) => ARTICULATIONS.includes(s.id)));
  const curved = new Set(ext.slurs.flat().concat(ext.events.map((e, i) => (e.tieToNext ? [i, i + 1] : [])).flat()));
  const bars = Array.from({ length: ext.barCount - 1 }, (_, b) => notesIn(ext, b + 1))
    .filter((notes) => notes.length >= 2 && notes.every((i) => !curved.has(i)));
  if (!bars.length) return null;
  const inBar = pick(rng, bars);
  const every = ON_EVERY_NOTE.includes(sign.id);
  const notes = every ? inBar : inBar.slice(0, 1);
  notes.forEach((i) => { ext.events[i].articulation = sign.id; });
  const where = every
    ? `What do the signs on the notes in bar ${ext.barOf[inBar[0]]} tell the player?`
    : `What does the sign on ${placeOf(ext, notes[0])} tell the player?`;
  return { sign, where };
}

function addHairpin(rng, ext) {
  const dim = rng.bool();
  const bar = rng.int(1, ext.barCount - 1);
  const first = ext.starts[bar - 1];
  const last = ext.starts[bar] - 1;
  if (last <= first) return null;
  ext.hairpins.push([first, last, dim ? "dim" : "cresc"]);
  return { sign: SIGNS.find((s) => s.id === (dim ? "dim" : "cresc")), where: `What does the sign under bar ${bar} mean?` };
}

function addOrnament(rng, ext) {
  if (ext.grade < 4) return null;
  const candidates = ext.events.map((e, i) => i).filter((i) => {
    const e = ext.events[i];
    return i > 0 && i < ext.events.length - 2 && !e.rest && !e.articulation && !e.tieToNext && !ext.events[i - 1].tieToNext
      && RM.valueTicks(e.duration, e.dots) >= RM.TICKS_PER_CROTCHET && placeOf(ext, i);
  });
  if (!candidates.length) return null;
  const i = pick(rng, candidates);
  const o = pick(rng, ORNAMENTS);
  const signed = withSign(o, ext.events[i].note, ext.sig);
  Object.assign(ext.events[i], { ornament: signed.ornament, grace: signed.grace });
  return { o, at: i };
}

function opening(rng, ext, grade) {
  const pool = termsUpTo(grade);
  const tempo = pick(rng, pool.filter((t) => t.cat === "tempo"));
  const dynamic = pick(rng, pool.filter((t) => t.cat === "dynamics" && t.loud));
  const first = ext.events[0];
  first.text = writtenForm(tempo);
  first.dynamic = writtenForm(dynamic);
  return { tempo, dynamic, pool };
}

function instrumentFor(rng, grade) {
  if (grade < 4) return null;
  const inst = pick(rng, PASSAGE_INSTRUMENTS.filter((i) => SCOPE[grade].clefs.includes(i.clef)));
  const clef = inst.upper && SCOPE[grade].clefs.includes(inst.upper) && rng.bool() ? inst.upper : inst.clef;
  return { inst, clef };
}

function buildExtract(rng, grade) {
  const scope = SCOPE[grade];
  const { key, mode, label } = pickScopeKey(rng, grade);
  const player = instrumentFor(rng, grade);
  const clef = player ? player.clef : pick(rng, scope.clefs);
  const timeSignature = pick(rng, scope.timeSignatures);
  const m = RM.metre(timeSignature);
  const ext = {
    grade, key, mode, label, clef, timeSignature, player,
    sig: M.keySignature(key, mode),
    pitches: keyPitches(key, mode),
    centre: N.middleLine(clef),
    barCount: m.bar / m.beat > 4 ? 3 : 4,
    slurs: [],
    hairpins: [],
  };
  Object.assign(ext, composeMelody(rng, ext));
  ext.features = {
    curve: addCurve(rng, ext),
    articulation: addArticulation(rng, ext),
    hairpin: addHairpin(rng, ext),
    ornament: addOrnament(rng, ext),
    opening: opening(rng, ext, grade),
  };
  return ext;
}

function staffSpec(ext, marked) {
  return {
    clef: ext.clef,
    keySignature: ext.sig,
    timeSignature: ext.timeSignature,
    accidentals: "bar",
    barlines: ext.barlines,
    beams: ext.beams,
    slurs: ext.slurs,
    hairpins: ext.hairpins,
    endBar: "final",
    notes: ext.events.map((e, i) => {
      const n = Object.assign({}, e.note, { duration: e.duration, dots: e.dots });
      ["rest", "tieToNext", "articulation", "ornament", "grace", "text", "dynamic"].forEach((f) => { if (e[f]) n[f] = e[f]; });
      if (marked.includes(i)) n.mark = true;
      return n;
    }),
  };
}

// --- The parts ----------------------------------------------------------------

// Each kind reads one thing off the extract and returns a part, or null when
// this extract does not have what it asks about.

// Keys with the same tonic sound and mode (F♯ and G♭ major) are one choice.
function keySound(label) {
  const [tonic, mode] = label.split(" ");
  return M.spelledPitchClass(tonic) + mode;
}

// A note as it must be written against the key signature: B♮ in C minor.
function shownName(n, sig) {
  return n.accidental === 0 && M.keyAccidental(sig, n.letter) !== 0 ? `${n.letter}♮` : M.spelledName(n);
}

function keyPart(rng, ext) {
  const { key, mode, label, sig, grade } = ext;
  const relative = mode === "major" ? `${keyName(M.relativeMinorOf(key))} minor` : `${keyName(M.relativeMajorOf(key))} major`;
  const scope = SCOPE[grade];
  const others = scope.majorKeys.map((k) => `${keyName(k)} major`).concat(scope.minorKeys.map((k) => `${keyName(k)} minor`));
  const parallel = `${keyName(key)} ${mode === "major" ? "minor" : "major"}`;
  const tonic = keyName(key);
  const sigText = sig.count === 0 ? "no sharps or flats" : M.sigCount(sig);
  let why;
  if (grade === 1) {
    why = `A key signature of ${sigText} belongs to ${label}, and the melody ends on its key note, ${tonic}.`;
  } else if (mode === "major") {
    const relTonic = M.parseSpelled(M.relativeMinorOf(key), 4);
    const raised = shownName(M.transpose(relTonic, 7, "major"), sig);
    why = `A key signature of ${sigText} could mean ${label} or ${relative}. The melody ends on ${tonic}, and there is no ${raised}, the raised 7th ${relative} would need, so it is ${label}.`;
  } else {
    const raised = shownName(M.transpose(M.parseSpelled(key, 4), 7, "major"), sig);
    why = `A key signature of ${sigText} could mean ${relative} or ${label}. The ${raised} is the raised 7th of ${label}, and the melody ends on ${tonic}, so it is ${label}.`;
  }
  return {
    prompt: "Which key is this melody in?",
    choices: tieredChoices(rng, label, grade > 1 ? [[relative], others.includes(parallel) ? [parallel] : [], others] : [others], { key: keySound }),
    answer: label,
    explanation: why,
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

function timeSignaturePart(rng, ext) {
  const t = metreAnswer(ext.timeSignature);
  const answer = beatsText(t.count, t.unit);
  const units = ["minim", "crotchet", "quaver", "dotted crotchet", "dotted minim"].filter((u) => u !== t.unit);
  const near = [t.count - 1, t.count + 1].filter((c) => c >= 2 && c <= 5).map((c) => beatsText(c, t.unit));
  const traps = t.compound ? [beatsText(t.num, t.simpleUnit)] : [];
  const why = t.compound
    ? `The top number divides by 3, so ${ext.timeSignature} is compound time: its ${t.num} ${t.simpleUnit}s group in threes, making <b>${answer}</b>.`
    : `The top number gives the number of beats and the bottom number the beat's value, so ${ext.timeSignature} means <b>${answer}</b>.`;
  return {
    prompt: "What does the time signature mean?",
    choices: tieredChoices(rng, answer, [traps, near, units.map((u) => beatsText(t.count, u))]),
    answer,
    explanation: why,
  };
}

function termPart(rng, ext, which) {
  const opening = ext.features.opening;
  const q = termMeaningQuestion(rng, opening[which], opening.pool);
  q.prompt = `What does <i>${writtenForm(opening[which])}</i>, at the start, mean?`;
  return q;
}

function signPart(rng, ext, feature) {
  if (!feature) return null;
  const { sign, where } = feature;
  const pool = signsUpTo(ext.grade).filter((s) => s.id !== sign.id && !["slur", "tie"].includes(s.id));
  const close = pool.filter((s) => (sign.id === "cresc" || sign.id === "dim" ? ["cresc", "dim"] : ARTICULATIONS).includes(s.id));
  return {
    prompt: where,
    choices: tieredChoices(rng, sign.meaning, [close.map((s) => s.meaning), pool.map((s) => s.meaning)]),
    answer: sign.meaning,
    explanation: `It is ${aOrAn(sign.name)} <b>${sign.name}</b>: ${sign.meaning}. ${sign.note}`,
  };
}

function curvePart(rng, ext) {
  const curve = ext.features.curve;
  if (!curve) return null;
  const sign = SIGNS.find((s) => s.id === (curve.tie ? "tie" : "slur"));
  return {
    prompt: `Is the curved line joining bars ${curve.from} and ${curve.from + 1} a tie or a slur?`,
    choices: rng.shuffle(["a tie", "a slur"]),
    answer: curve.tie ? "a tie" : "a slur",
    explanation: `The notes it joins are ${curve.tie ? "the same pitch, so it is a <b>tie</b>" : "different pitches, so it is a <b>slur</b>"}. ${sign.note}`,
  };
}

function nameablePositions(ext) {
  return ext.events.map((e, i) => i).filter((i) => !ext.events[i].rest && placeOf(ext, i));
}

function noteNamePart(rng, ext) {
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
    prompt: `Name ${place}.`,
    choices: choices(rng, answer, [plain].concat(neighbours), 4, { excludeEnharmonic: true }),
    answer,
    explanation: `In the ${ext.clef} clef, ${place} is <b>${answer}</b>.${fromSig}`,
  };
}

function degreePart(rng, ext) {
  const positions = nameablePositions(ext).filter((i) => ext.pitches.degree(M.diatonic(ext.events[i].note)) > 1);
  if (!positions.length) return null;
  const i = pick(rng, positions);
  const place = placeOf(ext, i);
  const n = ext.events[i].note;
  const degree = ext.pitches.degree(M.diatonic(n));
  if (ext.grade >= 4) {
    const answer = M.degreeName(degree);
    return {
      prompt: `In this key, what is the technical name of ${place}?`,
      choices: choices(rng, answer, M.DEGREE_NAMES),
      answer,
      explanation: `${cap(place)} is ${M.spelledName(n)}, degree ${degree} of ${ext.label}: the <b>${answer}</b>.`,
    };
  }
  const answer = String(degree);
  return {
    prompt: `In this key, which degree of the scale is ${place}? (the key note is 1)`,
    choices: choices(rng, answer, ["2", "3", "4", "5", "6", "7"]),
    answer,
    explanation: `${cap(place)} is ${M.spelledName(n)}. Counting ${keyName(ext.key)} as 1 and stepping up the scale, it is degree <b>${degree}</b>.`,
  };
}

// Grades 1 and 2 name the number only; later grades the number and type,
// from the grade's own pool of interval names.
function intervalQuestion(rng, iv, grade) {
  if (grade < 3) {
    const { choices: list, answer } = intervalNumberChoices(rng, iv.number, iv.semitones);
    return { ask: "Give the number of the interval", answer, choices: list };
  }
  const pool = grade === 3 ? INTERVAL_NAME_POOL : G4_INTERVAL_POOL;
  const sameNumber = pool.filter((x) => x.endsWith(" " + M.ordinal(iv.number)));
  return { ask: "Name the interval (number and type)", answer: iv.name, choices: tieredChoices(rng, iv.name, [sameNumber, pool]) };
}

// Grades 1-3 name intervals above the key note only, so the lower note of the
// pair must be the key note; Grade 4 on, any two neighbouring notes in the key.
function intervalPairs(ext) {
  const out = [];
  const ev = ext.events;
  for (let i = 0; i + 1 < ev.length; i++) {
    if (ev[i].rest || ev[i + 1].rest || ev[i].tieToNext) continue;
    const [a, b] = [ev[i].note, ev[i + 1].note];
    const [low, high] = M.spelledToMidi(a) <= M.spelledToMidi(b) ? [a, b] : [b, a];
    const iv = M.interval(low, high);
    if (iv.number < 2 || iv.number > 8 || !iv.quality) continue;
    if (ext.grade <= 3 && ext.pitches.degree(M.diatonic(low)) !== 1) continue;
    out.push({ at: [i, i + 1], low, high, iv });
  }
  return out;
}

function intervalPart(rng, ext) {
  const pairs = intervalPairs(ext);
  if (!pairs.length) return null;
  const p = pick(rng, pairs);
  const { ask, answer, choices: list } = intervalQuestion(rng, p.iv, ext.grade);
  const span = ext.grade >= 3 ? ` It spans ${M.semitoneCount(p.iv.semitones)}.` : "";
  return {
    marked: p.at,
    prompt: `${ask} between the two notes marked *.`,
    choices: list,
    answer,
    explanation: `From ${M.spelledName(p.low)} up to ${M.spelledName(p.high)} is ${p.iv.number} letter names counting both ends, ${aOrAn(answer)} <b>${answer}</b>.${span}`,
  };
}

function highestPart(rng, ext) {
  const notes = ext.events.map((e, i) => i).filter((i) => !ext.events[i].rest);
  const midi = (i) => M.spelledToMidi(ext.events[i].note);
  const top = Math.max(...notes.map(midi));
  const bars = [...new Set(notes.filter((i) => midi(i) === top).map((i) => ext.barOf[i]))];
  if (bars.length !== 1) return null;
  const labels = Array.from({ length: ext.barCount }, (_, b) => `bar ${b + 1}`);
  const name = M.spelledName(ext.events[notes.find((i) => midi(i) === top)].note);
  return {
    prompt: "Which bar has the highest note?",
    choices: choices(rng, `bar ${bars[0]}`, labels),
    answer: `bar ${bars[0]}`,
    explanation: `The highest note, ${name}, is in <b>bar ${bars[0]}</b>. Higher on the stave means higher in pitch, whatever the clef.`,
  };
}

function sameRhythmPart(rng, ext) {
  const barEvents = (b) => ext.events.filter((e, i) => ext.barOf[i] === b);
  const first = rhythmOf(barEvents(1));
  const matches = [];
  for (let b = 2; b <= ext.barCount; b++) if (rhythmOf(barEvents(b)) === first) matches.push(b);
  if (matches.length !== 1) return null;
  const labels = Array.from({ length: ext.barCount - 1 }, (_, b) => `bar ${b + 2}`);
  return {
    prompt: "Which bar has exactly the same rhythm as bar 1?",
    choices: choices(rng, `bar ${matches[0]}`, labels),
    answer: `bar ${matches[0]}`,
    explanation: `<b>Bar ${matches[0]}</b> repeats the rhythm of bar 1 with different notes. Repeating a rhythm while the pitches change is one of the commonest ways a melody holds together.`,
  };
}

const CROTCHET_SHARE = { 0.25: "a quarter of a crotchet", 0.5: "half a crotchet", 0.75: "three quarters of a crotchet", 1: "one crotchet" };

// The last note, or a rest that is the only one in its bar.
function valuePart(rng, ext) {
  const ev = ext.events;
  const rests = ev.map((e, i) => i).filter((i) => ev[i].rest && ev.filter((x, j) => x.rest && ext.barOf[j] === ext.barOf[i]).length === 1);
  const i = rests.length && rng.bool() ? pick(rng, rests) : ev.length - 1;
  const e = ev[i];
  const answer = RM.valueName(e);
  const suffix = e.rest ? " rest" : "";
  const pool = VALUE_NAMES.flatMap((v) => [v, `dotted ${v}`]).map((v) => v + suffix);
  const near = [RM.valueName(Object.assign({}, e, { dots: e.dots ? 0 : 1 }))];
  const where = e.rest ? `the rest in bar ${ext.barOf[i]}` : "the last note";
  const beats = RM.valueTicks(e.duration, e.dots) / RM.TICKS_PER_CROTCHET;
  return {
    prompt: `What is the value of ${where}?`,
    choices: tieredChoices(rng, answer, [near, pool]),
    answer,
    explanation: `${cap(where)} is ${aOrAn(answer)} <b>${answer}</b>, worth ${CROTCHET_SHARE[beats] || `${beats} crotchets`}.${e.dots ? " The dot adds half the value again." : ""}`,
  };
}

function instrumentPart(rng, ext) {
  if (!ext.player) return null;
  const kind = passageKindQuestion(rng, ext.player.inst);
  return { prompt: kind.question, choices: kind.choices, answer: kind.answer, explanation: kind.why };
}

function ornamentPart(rng, ext) {
  const orn = ext.features.ornament;
  if (!orn) return null;
  return {
    prompt: `Name the ornament on ${placeOf(ext, orn.at)}.`,
    choices: choices(rng, orn.o.name, ORNAMENTS.map((x) => x.name)),
    answer: orn.o.name,
    explanation: `${cap(orn.o.looks)} marks ${aOrAn(orn.o.name)} <b>${orn.o.name}</b>: ${orn.o.desc}.`,
  };
}

// In the order a set asks them.
const KINDS = [
  { id: "key", make: keyPart },
  { id: "time", make: timeSignaturePart },
  { id: "tempo", make: (rng, ext) => termPart(rng, ext, "tempo") },
  { id: "dynamic", make: (rng, ext) => termPart(rng, ext, "dynamic") },
  { id: "name", make: noteNamePart },
  { id: "degree", make: degreePart },
  { id: "interval", make: intervalPart },
  { id: "curve", make: curvePart },
  { id: "articulation", make: (rng, ext) => signPart(rng, ext, ext.features.articulation) },
  { id: "hairpin", make: (rng, ext) => signPart(rng, ext, ext.features.hairpin) },
  { id: "ornament", make: ornamentPart },
  { id: "value", make: valuePart },
  { id: "highest", make: highestPart },
  { id: "rhythm", make: sameRhythmPart },
  { id: "instrument", make: instrumentPart },
];

// Every part this extract can support, then PARTS_PER_SET of them in KINDS
// order. A passage always asks about its instrument, and a degree question
// always follows the key question, so it can say "in this key".
const KEPT = ["instrument", "degree", "key"];

function chooseParts(rng, ext) {
  const made = KINDS.map((k) => { const p = k.make(rng, ext); return p && Object.assign(p, { kind: k.id }); }).filter(Boolean);
  const chosen = new Set(rng.shuffle(made.map((p) => p.kind)).slice(0, PARTS_PER_SET));
  const ensure = (id) => {
    if (chosen.has(id) || !made.some((p) => p.kind === id)) return;
    chosen.delete([...chosen].find((x) => !KEPT.includes(x)));
    chosen.add(id);
  };
  if (ext.player) ensure("instrument");
  if (chosen.has("degree")) ensure("key");
  return made.filter((p) => chosen.has(p.kind));
}

function extractQuestion(rng, grade) {
  const ext = buildExtract(rng, grade);
  const parts = chooseParts(rng, ext);
  const withMarks = parts.find((p) => p.marked);
  const spec = staffSpec(ext, withMarks ? withMarks.marked : []);
  parts.forEach((p) => { delete p.marked; });
  const text = ext.player
    ? `This passage is for the <b>${ext.player.inst.name}</b>. Read it, then answer the questions about it.`
    : "Read this melody, then answer the questions about it.";
  return {
    prompt: text + staffBlock(spec),
    a11yText: a11y(text.replace(/<[^>]+>/g, ""), spec),
    extract: { parts },
    meta: { type: "extract", key: ext.key, mode: ext.mode },
  };
}

const api = { extractQuestion, KINDS };

export default api;
