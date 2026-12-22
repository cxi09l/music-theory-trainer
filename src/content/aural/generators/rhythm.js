/* content/aural/generators/rhythm.js - question generators for the
 * aural-rhythm strand: tapping and clapping the pulse, clapping rhythms back,
 * and naming the metre.
 *
 * Pulse and metre questions play a passage (a harmonised phrase, or a
 * public-domain excerpt), never a click track, so the metre is heard through
 * the music's own accents and accompaniment. Clap-back plays a tune, since the
 * task is to clap the rhythm of a melody; from Grade 4 that tune may be an
 * unaccompanied extract of a real piece.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
import helpers from "../../helpers.js";
import auralData from "../data.js";
import auralHelpers from "../helpers.js";
import listeningNotes from "../listening-notes.js";
import stimulus from "../stimulus.js";

const { QM, pick } = helpers;
const { Q } = listeningNotes;
const { auralAudio: audio, auralGen, auralChoices: choices, patternGlyphs, rhythmAccents,
  compoundRhythmAccents, buildClapMicTask } = auralHelpers;
const { CLAP_RHYTHM_PATTERNS, CLAP_RHYTHM_PATTERNS_68, BEAT_NAMES } = auralData;
const S = stimulus;

const METRE_EVIDENCE = {
  "2/4": "two beats in a bar, a march-like ONE-two, with the strongest accent on every other beat",
  "3/4": "three beats in a bar, the ONE-two-three of a waltz: a strong beat and two lighter ones",
  "4/4": "four beats in a bar: beat 1 strongest and beat 3 a lighter second accent, ONE-two-THREE-four",
  "6/8": "two main beats, each divided into three quavers: a lilting ONE-and-a TWO-and-a",
};

const { meta } = S;

// A phrase or excerpt in one of `metres`, for a question about its metre.
function metreStimulus(rng, grade, metres) {
  const excerpts = S.excerpts.matching("metre", (ex) => metres.indexOf(ex.facts.metre) !== -1);
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts));
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.metre);
    return { stage, stim: S.excerptStimulus(ex), metre: ex.facts.metre, bpm: ex.tempo.bpm, bars: S.excerpts.bars(ex) };
  }
  const metre = pick(rng, metres);
  return { stage, stim: S.phrase(rng, { metre, bars: 4 }), metre, bpm: metre === "6/8" ? rng.int(56, 72) : rng.int(88, 112), bars: 4 };
}

// Name the metre of a passage as 2, 3 or 4 beats in a bar.
function metreQuestion(grade, beatOptions) {
  return function (rng) {
    const { stage, stim, metre, bpm } = metreStimulus(rng, grade, beatOptions.map((b) => `${b}/4`));
    const label = metre.split("/")[0];
    return {
      prompt: `Listen to this passage and feel where the <strong>strong beats</strong> fall. How many <strong>beats</strong> are in each bar?`,
      audio: S.playable(stim, { tempo: { bpm }, articulation: "detached", dynamics: { level: "mf" } }),
      choices: choices(rng, label, beatOptions.map(String), beatOptions.length),
      answer: label,
      explanation: `That was in <b>${metre}</b>: ${METRE_EVIDENCE[metre]}. Count along from one strong beat to the next.${S.credit(stim)}`,
      meta: meta(stage, stim),
    };
  };
}

// Grade 7 adds compound time (6/8).
const METRE_OPTIONS_G7 = [
  { label: "Two time (2/4)", metre: "2/4" },
  { label: "Three time (3/4)", metre: "3/4" },
  { label: "Four time (4/4)", metre: "4/4" },
  { label: "6/8 time", metre: "6/8" },
];
function g7TimeSigQuestion(rng) {
  const { stage, stim, metre, bpm } = metreStimulus(rng, 7, METRE_OPTIONS_G7.map((o) => o.metre));
  const opt = METRE_OPTIONS_G7.find((o) => o.metre === metre);
  return {
    prompt: `Listen to this passage. Is it in <strong>two, three, four or 6/8 time</strong>? Listen for whether each beat divides in two (simple) or three (compound).`,
    audio: S.playable(stim, { tempo: { bpm }, articulation: "detached", dynamics: { level: "mf" } }),
    choices: choices(rng, opt.label, METRE_OPTIONS_G7.map((o) => o.label), 4),
    answer: opt.label,
    explanation: `That was in <b>${metre}</b>: ${METRE_EVIDENCE[metre]}. The tell for 6/8 is the beat dividing into three: count "1-and-a, 2-and-a" against two main pulses.${S.credit(stim)}`,
    meta: meta(stage, stim),
  };
}

// The question an examiner asks once the music has been heard, about its
// metre, with no further playing. Grades 1-6 name the time without its
// signature; Grade 7 adds 6/8.
const TIME_NAMES = { "2/4": "Two time", "3/4": "Three time", "4/4": "Four time", "6/8": "6/8 time" };
function metreAskedQuestion(rng, metre, options) {
  const ans = TIME_NAMES[metre];
  return {
    prompt: `Was the music in ${options.map((m) => TIME_NAMES[m].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " or $1")}?`,
    choices: choices(rng, ans, options.map((m) => TIME_NAMES[m]), options.length),
    answer: ans,
    explanation: `That was in <b>${metre}</b>: ${METRE_EVIDENCE[metre]}.`,
    meta: meta("generalise", null),
  };
}

// Tap the pulse of a passage: every beat, with a firmer tap on each
// downbeat. Graded on tempo stability, tempo accuracy and accent placement,
// so the passage keeps a strict tempo, held to a comfortable tapping speed.
function pulseTapQuestion(rng, grade, beatOptions, gradeAccents) {
  const { stage, stim, metre, bpm, bars } = metreStimulus(rng, grade, beatOptions.map((b) => `${b}/4`));
  const beats = Number(metre.split("/")[0]);
  const tapBpm = Math.min(120, Math.max(60, bpm));
  const count = beats === 2 ? "ONE two" : (beats === 3 ? "ONE two three" : "ONE two THREE four");
  const accentsRequired = gradeAccents !== false;
  return {
    prompt: accentsRequired
      ? `Tap along with the music: a steady <strong>tap on every beat</strong>, and a firmer <strong>accent tap on the first beat of each bar</strong>. Keep the gaps even.`
      : `Tap along with the <strong>steady pulse</strong> of the music. Tap every beat and keep the gaps even.`,
    micTask: { type: "pulse", beatsPerBar: beats, totalBeats: beats * bars, beatMs: 60000 / tapBpm, gradeAccents: accentsRequired,
      playFn: S.playable(stim, { tempo: { bpm: tapBpm }, articulation: "detached", dynamics: { level: "mf" } }) },
    choices: ["I tapped the pulse", "I lost the pulse"],
    answer: "I tapped the pulse",
    explanation: (accentsRequired
      ? `That passage was in <b>${beats}/4</b>: ${beats} beats per bar, with the accent on beat 1. Feel the pulse and mark the downbeat as "${count}".`
      : `Keep each tap evenly spaced while the music goes on, whatever the tune does. The passage was in <b>${beats}/4</b>, counted "${count}".`) + S.credit(stim),
    meta: meta(stage, stim),
  };
}
function g1PulseTapQuestion(rng) { return pulseTapQuestion(rng, 1, [2, 3]); }
function g3PulseTapQuestion(rng) { return pulseTapQuestion(rng, 3, [2, 3, 4]); }
function g0PulseClapQuestion(rng) { return pulseTapQuestion(rng, 0, [2, 3], false); }

// A tune carrying a given rhythm, ending on its key note.
function tuneFor(rng, durations) {
  const total = durations.reduce((s, d) => s + d, 0);
  return auralGen().generateMelody(rng, { keys: ["C", "G", "F", "D"], mode: "major", range: { above: 4, below: 0 },
    bars: 1, beatsPerBar: total, rhythmPalette: [durations], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" }).notes;
}

function clapAccents(durations, beatsPerBar, compound) {
  return compound ? compoundRhythmAccents(durations) : rhythmAccents(durations, beatsPerBar);
}

// One-bar rhythms a clap-back answer may be confused with: the same bar
// with two neighbouring notes swapped, two quavers merged, or a crotchet
// split, each still filling the bar.
function rhythmVariants(bar) {
  const out = [];
  for (let i = 0; i + 1 < bar.length; i++) {
    if (bar[i] !== bar[i + 1]) out.push(bar.slice(0, i).concat([bar[i + 1], bar[i]], bar.slice(i + 2)));
    if (bar[i] === 0.5 && bar[i + 1] === 0.5) out.push(bar.slice(0, i).concat([1], bar.slice(i + 2)));
  }
  bar.forEach(function (d, i) { if (d === 1) out.push(bar.slice(0, i).concat([0.5, 0.5], bar.slice(i + 1))); });
  return out;
}

// From Grade 4 the clap-back tune may be an unaccompanied two-bar extract
// from a real piece, as long as its rhythm uses only the note values the
// answer notation can show and varies enough to give two wrong answers.
function clapExcerpts(compoundAllowed) {
  return S.excerpts.matching("clap", (ex) => (compoundAllowed || ex.facts.clap.metre !== "6/8") && clappable(ex.facts.clap.bars));
}

function clapBackQuestion(rng, grade, allowCompound) {
  const excerpts = grade >= 4 ? clapExcerpts(allowCompound) : [];
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts));
  if (stage === "transfer") return excerptClap(rng, pick(rng, excerpts), stage);
  const compound = allowCompound && rng.int(0, 3) === 3;
  const beatsPerBar = compound ? 3 : pick(rng, [2, 3, 4]);
  const patterns = compound ? CLAP_RHYTHM_PATTERNS_68 : CLAP_RHYTHM_PATTERNS[beatsPerBar];
  const one = pick(rng, patterns);
  const bars = [one, one];
  return clapQuestion(rng, { signature: compound ? "6/8" : `${beatsPerBar}/4`, bars,
    notes: tuneFor(rng, bars[0].concat(bars[1])), crotchetSec: 0.5, stage, stim: null });
}

function excerptClap(rng, ex, stage) {
  return clapQuestion(rng, { signature: ex.facts.clap.metre, bars: ex.facts.clap.bars, notes: ex.facts.clap.notes,
    crotchetSec: 60 / ex.tempo.bpm, stage, stim: S.excerptStimulus(ex) });
}

// Clap back two bars of a tune: `bars` are its note lengths in crotchets,
// bar by bar, and `notes` its pitches.
function clapQuestion(rng, { signature, bars, notes, crotchetSec, stage, stim }) {
  const compound = signature === "6/8";
  const beatsPerBar = compound ? 3 : Number(signature.split("/")[0]);
  const durations = [].concat(...bars);
  const beatSec = Math.min(0.6, crotchetSec);
  const label = (bs) => bs.map((b) => patternGlyphs(b)).join(" &nbsp;|&nbsp; ");
  const answer = `<b>${signature}</b>: ${label(bars)}`;
  const distractors = rhythmVariants(bars[0]).map((v) => [v, bars[1]])
    .concat(rhythmVariants(bars[1]).map((v) => [bars[0], v]))
    .map((bs) => `<b>${signature}</b>: ${label(bs)}`);
  return {
    prompt: `Listen to this two-bar tune in <strong>${signature}</strong>, then clap its rhythm back. No mic? Pick the notation you heard instead.`,
    audio: function () { audio().sequenceRhythm(notes, durations, beatSec, clapAccents(durations, beatsPerBar, compound)); },
    micTask: Object.assign(buildClapMicTask(durations, beatSec, beatsPerBar), { metre: signature }),
    choices: choices(rng, answer, distractors, 3),
    answer,
    explanation: `That was in <b>${signature}</b>. Reproduce the long and short notes while keeping the bar grouping clear.${S.credit(stim)}`,
    meta: meta(stage, stim, "atomic"),
  };
}

// Whether two bars of note lengths can be clapped back: every value is one
// the answer notation shows, and there are at least two wrong answers.
function clappable(bars) {
  return bars.flat().every((d) => BEAT_NAMES[d] != null)
    && bars.reduce((n, bar) => n + rhythmVariants(bar).length, 0) >= 2;
}

// The tune of a generated score, bar by bar: note lengths and pitches.
function melodyBars(score) {
  const barLen = score.beatsPerBar * (score.beatUnit || 1);
  const bars = [];
  score.events.filter((e) => e.voice === "melody").forEach(function (e) {
    const b = Math.floor(e.at / barLen + 1e-9);
    (bars[b] = bars[b] || { durations: [], notes: [] });
    bars[b].durations.push(e.beats);
    bars[b].notes.push(e.notes[0]);
  });
  return bars;
}

// The exam's clap-back for a piece: two bars of its tune, unharmonised.
// From a generated piece the first two clappable bars of its tune; from an
// excerpt the clap-back extract of `clapEx`, which comes from the same
// piece. Null if the tune has no two clappable bars in a row.
function pieceClapQuestion(rng, p, clapEx) {
  if (clapEx) return excerptClap(rng, clapEx, "transfer");
  const score = p.stim.score;
  const bars = melodyBars(score);
  for (let b = 0; b + 1 < bars.length; b++) {
    const pair = [bars[b], bars[b + 1]];
    if (!pair.every(Boolean) || !clappable(pair.map((x) => x.durations))) continue;
    const shift = p.perf.transpose || 0;
    return clapQuestion(rng, { signature: p.facts.metre, bars: pair.map((x) => x.durations),
      notes: pair.flatMap((x) => x.notes).map((n) => n + shift),
      crotchetSec: 60 / p.perf.tempo.bpm / (score.beatUnit || 1), stage: "generalise", stim: p.stim });
  }
  return null;
}

function g4ClapBackQuestion(grade) { return (rng) => clapBackQuestion(rng, grade, false); }
function g7ClapBackQuestion(rng) { return clapBackQuestion(rng, 7, true); }

function simpleMetreQuestions(grade) {
  return QM([
    Q(`aural-rhythm.clap-metre.perform.g${grade}`, "Clap back a rhythm in simple metre", "aural-rhythm", "perform", grade, g4ClapBackQuestion(grade)),
    Q(`aural-rhythm.metre.identify.g${grade}`, "Identify two, three and four time", "aural-rhythm", "recognise", grade, metreQuestion(grade, [2, 3, 4])),
  ], (rng) => rng.bool() ? 0 : 1);
}

// Initial Test B practice: echo one of the two required phrases at a time.
// Each phrase is two bars in three or four time.
function g0EchoClapQuestion(rng, fixedBeatsPerBar) {
  const beatsPerBar = fixedBeatsPerBar || pick(rng, [3, 4]);
  const beatSec = 0.6;
  const patterns = CLAP_RHYTHM_PATTERNS[beatsPerBar];
  const firstBar = pick(rng, patterns);
  const secondBar = pick(rng, patterns);
  const durations = firstBar.concat(secondBar);
  const notes = tuneFor(rng, durations);
  const twoBarLabel = (one, two) => `<b>${beatsPerBar}/4</b>: ${patternGlyphs(one)} &nbsp;|&nbsp; ${patternGlyphs(two)}`;
  const ans = twoBarLabel(firstBar, secondBar);
  const distractors = patterns.flatMap((one) => patterns.map((two) => twoBarLabel(one, two)));
  return {
    prompt: `Listen to this two-bar tune in ${beatsPerBar} time, then <strong>clap its rhythm back</strong>. No mic? Pick the pattern you heard instead.`,
    audio: function () { audio().sequenceRhythm(notes, durations, beatSec, rhythmAccents(durations, beatsPerBar)); },
    micTask: buildClapMicTask(durations, beatSec, beatsPerBar),
    choices: choices(rng, ans, distractors, 3),
    answer: ans,
    explanation: `That rhythm was ${patternGlyphs(firstBar)} | ${patternGlyphs(secondBar)} in ${beatsPerBar}/4. Clap the long and short notes exactly as you heard them, feeling the start of each bar.`,
    lead: { chord: null, note: null, beats: 2 * beatsPerBar, beatSec },
    meta: meta("generalise", null, "atomic"),
  };
}

const api = { metreQuestion, g1PulseTapQuestion, g3PulseTapQuestion, g7TimeSigQuestion, simpleMetreQuestions,
  g7ClapBackQuestion, g0PulseClapQuestion, g0EchoClapQuestion, metreAskedQuestion, pieceClapQuestion, clappable,
  TIME_NAMES };

export default api;
