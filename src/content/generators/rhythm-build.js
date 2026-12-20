/* content/generators/rhythm-build.js - constructed rhythm drills.
 *
 * Each question hands the learner a staff editor with rhythm tools
 * (src/staff-editor.js) and grades the model it reads back with
 * src/rhythm-model.js: add the bar lines, beam the notes by the beat,
 * complete a bar, or mark the tuplets.
 *
 * Bars are composed beat by beat from patterns that each fill exactly one
 * beat (or one unit of an irregular bar), so the written beaming always
 * follows the beat and bar lines fall between patterns.
 */
import M from "../../music.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";

const { pick, staffBlock } = helpers;
const { rhythmBuildQ, pickInScope, rhythmAudio } = buildTasks;
const { describeTicks } = RM;
const SCOPE = curriculum.WRITTEN_SCOPE;

// A pattern is a list of [duration, dots?, rest?]. BEAT_PATTERNS fill one
// beat; LONG_PATTERNS span several beats and say where they may start.
const BEAT_PATTERNS = {
  crotchet: [[["q"]], [["8"], ["8"]], [["16"], ["16"], ["16"], ["16"]], [["8"], ["16"], ["16"]], [["16"], ["16"], ["8"]], [["8", 1], ["16"]], [["q", 0, true]]],
  minim: [[["h"]], [["q"], ["q"]], [["q"], ["8"], ["8"]], [["8"], ["8"], ["q"]], [["h", 0, true]]],
  quaver: [[["8"]], [["16"], ["16"]], [["8", 0, true]]],
  "dotted crotchet": [[["q", 1]], [["q"], ["8"]], [["8"], ["8"], ["8"]], [["8", 1], ["16"], ["8"]], [["16"], ["16"], ["8"], ["8"]], [["8"], ["q"]], [["q", 1, true]]],
  "dotted quaver": [[["8", 1]], [["16"], ["16"], ["16"]], [["8"], ["16"]]],
  "dotted minim": [[["h", 1]], [["h"], ["q"]], [["q"], ["q"], ["q"]]],
};

const LONG_PATTERNS = {
  crotchet: [
    { beats: 2, notes: [["h"]] }, { beats: 2, notes: [["q", 1], ["8"]] },
    { beats: 3, notes: [["h", 1]] }, { beats: 4, notes: [["w"]] },
  ],
  minim: [{ beats: 2, notes: [["w"]] }],
  quaver: [{ beats: 2, notes: [["q"]] }, { beats: 3, notes: [["q", 1]] }],
  "dotted crotchet": [{ beats: 2, notes: [["h", 1]] }],
};

const UNIT_NAME = { 1: "crotchet", 2: "minim", 0.5: "quaver", 1.5: "dotted crotchet", 0.75: "dotted quaver", 3: "dotted minim" };

function beatName(sig) {
  const m = RM.metre(sig);
  return UNIT_NAME[m.beat / RM.TICKS_PER_CROTCHET];
}

const isIrregular = (sig) => /^(5|7)\/8$/.test(sig);

// Strong beats where a long value may start: the first beat, and the middle
// of a four-beat bar.
function longStarts(beats, span) {
  const out = [0];
  if (beats === 4 && span <= 2) out.push(2);
  return out.filter((b) => b + span <= beats);
}

function pitchWalk(rng) {
  const scale = M.scale("C", "major").concat(M.scale("C", "major").map((n) => ({ ...n, octave: n.octave + 1 })));
  let at = rng.int(2, 7);
  return () => {
    at = Math.max(2, Math.min(9, at + pick(rng, [-2, -1, -1, 1, 1, 2, 0])));
    return { ...scale[at] };
  };
}

function toBeats(pattern, pitch) {
  return pattern.map(([duration, dots, rest]) => ({ note: pitch(), duration, dots: dots || 0, rest: !!rest }));
}

// One bar as a list of groups, each group a list of events that fill one
// beat, unit, or long value. Rests are kept off the first beat.
function composeBar(rng, sig, pitch, opts = {}) {
  const m = RM.metre(sig);
  const unit = beatName(sig);
  const allowRests = opts.rests !== false;
  const usable = (p, first) => (allowRests && !first) || !p.some((n) => n[2]);
  if (isIrregular(sig)) {
    const units = pick(rng, compositionsOf(m.num));
    return units.map((size, k) => {
      const pool = size === 2 ? [[["8"], ["8"]], [["q"]]] : [[["8"], ["8"], ["8"]], [["q"], ["8"]], [["q", 1]]];
      return toBeats(pick(rng, opts.quaversOnly ? [pool[0]] : pool.filter((p) => usable(p, k === 0))), pitch);
    });
  }
  const beats = m.bar / m.beat;
  const groups = [];
  let b = 0;
  while (b < beats) {
    const longs = (LONG_PATTERNS[unit] || []).filter((p) => longStarts(beats, p.beats).includes(b) && !opts.noLong);
    if (longs.length && rng.bool(opts.longChance === undefined ? 0.3 : opts.longChance)) {
      const p = pick(rng, longs);
      groups.push(toBeats(p.notes, pitch));
      b += p.beats;
      continue;
    }
    const pool = (opts.patterns || BEAT_PATTERNS[unit]).filter((p) => usable(p, b === 0));
    groups.push(toBeats(pick(rng, pool), pitch));
    b += 1;
  }
  return groups;
}

function compositionsOf(n) {
  if (n === 0) return [[]];
  const out = [];
  [2, 3].forEach((p) => { if (p <= n) compositionsOf(n - p).forEach((r) => out.push([p].concat(r))); });
  return out;
}

// Flattens bars of groups into editor columns, with the bar lines and the
// beams (each group's runs of beamable notes) that a correct copy shows.
function flatten(bars) {
  const events = [];
  const barlines = [];
  const beams = [];
  bars.forEach((groups, bi) => {
    groups.forEach((group) => {
      let run = [];
      const close = () => { if (run.length > 1) beams.push([run[0], run[run.length - 1]]); run = []; };
      group.forEach((ev) => {
        if (RM.beamable(ev)) run.push(events.length); else close();
        events.push(ev);
      });
      close();
    });
    if (bi < bars.length - 1) barlines.push(events.length - 1);
  });
  return { events, barlines, beams };
}

function editorFields(events) {
  return {
    columns: events.map((e) => [e.note]),
    rhythm: events.map((e) => ({ duration: e.duration, dots: e.dots, rest: e.rest })),
  };
}

function staffOf(sig, flat, extra) {
  return Object.assign({
    clef: "treble", timeSignature: sig, accidentals: "bar", endBar: "final",
    notes: flat.events.map((e) => Object.assign({}, e.note, { duration: e.duration, dots: e.dots, rest: e.rest })),
    barlines: flat.barlines, beams: flat.beams,
  }, extra || {});
}

// --- Add the bar lines ----------------------------------------------------

function barlinesQuestion(rng, grade, sigs) {
  const sig = pick(rng, sigs || SCOPE[grade].timeSignatures);
  const pitch = pitchWalk(rng);
  const barCount = grade <= 2 ? 3 : 4;
  const bars = Array.from({ length: barCount }, () => composeBar(rng, sig, pitch));
  const flat = flatten(bars);
  const m = RM.metre(sig);
  const beats = m.bar / m.beat;
  return rhythmBuildQ({
    prompt: `Add the <b>bar lines</b> to this melody in <b>${sig}</b>. Select a note and press <b>B</b> (or the | button) to put a bar line after it.`,
    a11yText: `Add the bar lines to this melody in ${sig}. Select a note and press B to put a bar line after it.`,
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    beams: flat.beams,
    barlines: [],
    tools: ["barline"],
    check: { check: "barlines" },
    answerText: `a bar line after every ${beats} ${beatName(sig)} beat${beats === 1 ? "" : "s"}`,
    explanation: `<b>${sig}</b> has ${beats} ${beatName(sig)} beat${beats === 1 ? "" : "s"} in a bar, so a bar line follows each group of notes that adds up to that.`
      + staffBlock(staffOf(sig, flat)),
    audio: rhythmAudio(flat),
  });
}

// --- Beam the notes -------------------------------------------------------

function beamingQuestion(rng, grade, sigs) {
  const sig = pick(rng, sigs);
  const pitch = pitchWalk(rng);
  const bars = Array.from({ length: 2 }, () => composeBar(rng, sig, pitch, { longChance: 0.1, quaversOnly: rng.bool(0.3) }));
  const flat = flatten(bars);
  if (!flat.beams.length) return beamingQuestion(rng, grade, sigs);
  const unit = isIrregular(sig) ? "group of 2 or 3 quavers" : beatName(sig) + " beat";
  return rhythmBuildQ({
    prompt: `Beam these notes correctly for <b>${sig}</b>. Select a note and press <b>G</b> (or the Beam button) to join it to the next one, or to split them.`,
    a11yText: `Beam these notes correctly for ${sig}. Select a note and press G to beam it to the next one, or to split them.`,
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    barlines: flat.barlines,
    beams: [],
    tools: ["beam"],
    check: { check: "beams" },
    answerText: `notes beamed by the ${unit}`,
    explanation: `Beams show the beat: notes that share a ${unit} are beamed together, and a beam never joins two beats. `
      + (isIrregular(sig) ? `In ${sig} the bar falls into unequal groups of 2 and 3 quavers, and the beaming shows which.` : "")
      + staffBlock(staffOf(sig, flat)),
    audio: rhythmAudio(flat),
  });
}

// Metres whose beaming conventions are settled: crotchet, dotted-crotchet and
// dotted-quaver beats, and the 2+3 groupings of 5/8 and 7/8.
const SETTLED_BEAMING = ["2/4", "3/4", "4/4", "6/8", "9/8", "12/8", "6/16", "9/16", "12/16", "5/8", "7/8"];
// A grade's settled metres, weighted toward those it adds.
function gradeBeamingQuestion(rng, grade) {
  const sig = pickInScope(rng, grade, "timeSignatures", (s) => SETTLED_BEAMING.includes(s));
  return beamingQuestion(rng, grade, [sig]);
}

// --- Complete the bar -----------------------------------------------------

const COMPLETE_DURATIONS = ["w", "h", "q", "8", "16"];

function completeBarQuestion(rng) {
  const sig = pick(rng, SCOPE[1].timeSignatures);
  const pitch = pitchWalk(rng);
  const groups = composeBar(rng, sig, pitch, { rests: false });
  if (groups.length < 2) return completeBarQuestion(rng);
  const keep = rng.int(1, groups.length - 1);
  const written = groups.slice(0, keep).flat();
  const missing = groups.slice(keep).flat();
  const m = RM.metre(sig);
  const gapTicks = missing.reduce((t, e) => t + RM.valueTicks(e.duration, e.dots), 0);
  const placeholderValue = gapTicks === RM.valueTicks("q", 0) ? "8" : "q";
  const placeholder = { note: pitch(), duration: placeholderValue, dots: 0, rest: false };
  const start = written.concat([placeholder]);
  const full = flatten([groups]);
  const beats = (t) => t / RM.TICKS_PER_CROTCHET;
  return rhythmBuildQ({
    prompt: `Complete this bar of <b>${sig}</b> by adding notes or rests after the written ones. Change the value of the last note, and add more notes if you need them.`,
    a11yText: `Complete this bar of ${sig} by adding notes or rests after the written ones. Change the value of the last note, and add more if needed.`,
    timeSignature: sig,
    ...editorFields(start),
    editableCols: [start.length - 1],
    beams: flatten([groups.slice(0, keep)]).beams,
    barlines: [],
    tools: ["duration", "dot", "rest", "insert"],
    durations: COMPLETE_DURATIONS,
    check: { check: "bar-total" },
    answerText: `${beats(gapTicks)} crotchet beat${beats(gapTicks) === 1 ? "" : "s"} more, for example ${missing.map(RM.valueName).join(", ")}`,
    explanation: `<b>${sig}</b> holds ${beats(m.bar)} crotchet beats. The written notes fill ${beats(m.bar - gapTicks)}, so ${beats(gapTicks)} more ${beats(gapTicks) === 1 ? "is" : "are"} needed. One way:`
      + staffBlock(staffOf(sig, full)),
    audio: rhythmAudio(full),
  });
}

// --- Upbeats ---------------------------------------------------------------

const sounded = (unit) => BEAT_PATTERNS[unit].filter((p) => !p.some((n) => n[2]));
const ticksOf = (groups) => groups.flat().reduce((t, e) => t + RM.valueTicks(e.duration, e.dots), 0);

// The single value (plain or dotted) lasting `ticks`.
function valueOf(ticks) {
  for (const duration of ["w", "h", "q", "8", "16"]) {
    for (const dots of [0, 1]) if (RM.valueTicks(duration, dots) === ticks) return { duration, dots };
  }
  throw new Error("No single value lasts " + ticks + " ticks");
}

// The notes before the first strong beat: the closing beats of a bar, or in
// compound time a single quaver leading into the first beat.
function composeUpbeat(rng, sig, pitch) {
  const m = RM.metre(sig);
  if (m.compound && rng.bool()) return [toBeats([["8"]], pitch)];
  const count = rng.int(1, m.bar / m.beat - 1);
  return Array.from({ length: count }, () => toBeats(pick(rng, sounded(beatName(sig))), pitch));
}

// The closing bar: what the upbeat leaves of a bar, so that the two make one
// whole bar. It ends on a held note.
function composeEnding(rng, sig, pitch, upbeat) {
  const m = RM.metre(sig);
  const unit = beatName(sig);
  const left = m.bar - upbeat;
  const beats = Math.floor(left / m.beat);
  const part = left - beats * m.beat;
  const groups = Array.from({ length: beats - 1 }, () => toBeats(pick(rng, sounded(unit)), pitch));
  if (!part) return groups.concat([toBeats(BEAT_PATTERNS[unit][0], pitch)]);
  const held = valueOf(part);
  return groups.concat([toBeats(pick(rng, sounded(unit)), pitch), toBeats([[held.duration, held.dots]], pitch)]);
}

// An upbeat, `fullBars` complete bars and the closing bar, in a metre of
// Grade 3, weighted toward the compound metres it adds.
function upbeatMelody(rng, fullBars) {
  const sig = pickInScope(rng, 3, "timeSignatures");
  const pitch = pitchWalk(rng);
  const upbeat = composeUpbeat(rng, sig, pitch);
  const ticks = ticksOf(upbeat);
  const middle = Array.from({ length: fullBars }, () => composeBar(rng, sig, pitch));
  return { sig, pitch, ticks, bars: [upbeat, ...middle, composeEnding(rng, sig, pitch, ticks)] };
}

function upbeatWords(sig, ticks) {
  const m = RM.metre(sig);
  const beats = ticks / m.beat;
  return Number.isInteger(beats) ? `${beats} ${beatName(sig)} beat${beats === 1 ? "" : "s"}` : describeTicks(ticks);
}

const UPBEAT_WHY = "Bar lines mark the strong beats, not where the music happens to start, so notes before the first strong beat stand on their own as an incomplete bar.";

function upbeatBarlinesQuestion(rng) {
  const { sig, ticks, bars } = upbeatMelody(rng, 3);
  const flat = flatten(bars);
  const m = RM.metre(sig);
  const beats = m.bar / m.beat;
  const beatWords = `${beats} ${beatName(sig)} beat${beats === 1 ? "" : "s"}`;
  return rhythmBuildQ({
    prompt: `This melody in <b>${sig}</b> begins with an <b>upbeat</b>, and its first bar line is given. Add the other <b>bar lines</b>. Select a note and press <b>B</b> (or the | button) to put a bar line after it.`,
    a11yText: `This melody in ${sig} begins with an upbeat, and its first bar line is given. Add the other bar lines. Select a note and press B to put a bar line after it.`,
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    beams: flat.beams,
    barlines: [flat.barlines[0]],
    tools: ["barline"],
    check: { check: "barlines", upbeat: ticks },
    answerText: `a bar line after every ${beatWords}, counted from the first bar line`,
    explanation: `${UPBEAT_WHY} Here the upbeat lasts ${upbeatWords(sig, ticks)}. From the first bar line on, each bar of <b>${sig}</b> holds ${beatWords}. The last bar is left short by the length of the upbeat, so the two together make one whole bar.`
      + staffBlock(staffOf(sig, flat)),
    audio: rhythmAudio(flat),
  });
}

// The closing bar of an upbeat melody to finish: as long as a bar less the
// upbeat. Some or none of its notes are written.
function upbeatCompleteQuestion(rng) {
  const { sig, ticks, bars, pitch } = upbeatMelody(rng, 1);
  const ending = bars[bars.length - 1];
  const keep = rng.int(0, ending.length - 1);
  const given = bars.slice(0, -1).concat([ending.slice(0, keep)]);
  const gapTicks = ticksOf(ending.slice(keep));
  const placeholder = { note: pitch(), duration: gapTicks === RM.valueTicks("q", 0) ? "8" : "q", dots: 0, rest: false };
  const shown = flatten(given);
  const start = shown.events.concat([placeholder]);
  const full = flatten(bars);
  const closing = RM.metre(sig).bar - ticks;
  return rhythmBuildQ({
    prompt: `This melody in <b>${sig}</b> begins with an <b>upbeat</b>. Complete the <b>last bar</b> by adding notes or rests after the written ones. Change the value of the last note, and add more notes if you need them.`,
    a11yText: `This melody in ${sig} begins with an upbeat. Complete the last bar by adding notes or rests after the written ones. Change the value of the last note, and add more if needed.`,
    timeSignature: sig,
    ...editorFields(start),
    editableCols: [start.length - 1],
    beams: shown.beams,
    barlines: full.barlines,
    tools: ["duration", "dot", "rest", "insert"],
    durations: COMPLETE_DURATIONS,
    check: { check: "bar-total", upbeat: ticks },
    answerText: `${describeTicks(gapTicks)} more, for example ${ending.slice(keep).flat().map(RM.valueName).join(", ")}`,
    explanation: `${UPBEAT_WHY} The upbeat lasts ${upbeatWords(sig, ticks)}, so the last bar holds the rest of a bar of <b>${sig}</b>, ${describeTicks(closing)}, and the two make one whole bar between them. `
      + (keep ? `The written notes fill ${describeTicks(closing - gapTicks)} of it, leaving ${describeTicks(gapTicks)}. ` : "")
      + "One way:"
      + staffBlock(staffOf(sig, full)),
    audio: rhythmAudio(full),
  });
}

// --- Whole-bar rests --------------------------------------------------------

// A whole-bar rest sounds for its bar, not for a semibreve.
function barSounding(flat, sig) {
  const bar = valueOf(RM.metre(sig).bar);
  return { events: flat.events.map((e) => (e.wholeBar ? Object.assign({}, e, bar) : e)) };
}

// A few bars with one silent bar, which holds a semibreve rest. Never the
// first bar, so the melody has started before the silence.
function wholeBarRestMelody(rng, sig, barCount) {
  const pitch = pitchWalk(rng);
  const silent = rng.int(1, barCount - 1);
  const bars = Array.from({ length: barCount }, (_, i) => (i === silent
    ? [[{ note: pitch(), duration: "w", dots: 0, rest: true, wholeBar: true }]]
    : composeBar(rng, sig, pitch, { rests: false })));
  const flat = flatten(bars);
  return { flat, silent, col: flat.events.findIndex((e) => e.wholeBar), audio: rhythmAudio(barSounding(flat, sig)) };
}

const WHOLE_BAR_REST_WHY = "One sign that always means a whole bar's silence is quicker to read than rests that add up to the bar, so a silent bar takes a semibreve rest in any time signature, even where the bar is shorter than a semibreve.";

function wholeBarRestBuildQuestion(rng) {
  const sig = pick(rng, SCOPE[1].timeSignatures);
  const { flat, silent, col, audio } = wholeBarRestMelody(rng, sig, 3);
  const start = flat.events.map((e, i) => (i === col ? Object.assign({}, e, { duration: pick(rng, ["h", "q"]) }) : e));
  const beats = Number(sig.split("/")[0]);
  return rhythmBuildQ({
    prompt: `Bar ${silent + 1} of this melody in <b>${sig}</b> is silent. Give the selected rest the value that shows a whole bar of silence.`,
    a11yText: `Bar ${silent + 1} of this melody in ${sig} is silent. Give the selected rest the value that shows a whole bar of silence.`,
    timeSignature: sig,
    ...editorFields(start),
    editableCols: [col],
    beams: flat.beams,
    barlines: flat.barlines,
    tools: ["duration"],
    durations: ["w", "h", "q", "8"],
    check: { check: "whole-bar-rest", col },
    answerText: "a semibreve rest",
    explanation: `${WHOLE_BAR_REST_WHY} Here it lasts the ${beats} crotchet beats of a bar of ${sig}.`
      + staffBlock(staffOf(sig, flat)),
    audio,
  });
}

// --- Fill a gap with one note --------------------------------------------

// Groups that each span whole beats of `unit`; `gaps` lists which events may
// be the one left wrong.
const GAP_FEATURES = {
  3: [
    { unit: "q", notes: [["8"], ["16", 1], ["32"]], gaps: [1, 2] },
    { unit: "q", notes: [["16", 1], ["32"], ["8"]], gaps: [0, 1] },
    { unit: "q", notes: [["32"], ["32"], ["16"], ["8"]], gaps: [0, 1] },
    { unit: "q", notes: [["8", 1], ["32"], ["32"]], gaps: [1, 2] },
    { unit: "q", notes: [["16"], ["32"], ["32"], ["8"]], gaps: [1, 2] },
    { unit: "q", notes: [["8", 1], ["32", 0, true], ["32"]], gaps: [1] },
    { unit: "q", notes: [["16", 1], ["32", 0, true], ["8"]], gaps: [1] },
  ],
  4: [
    { unit: "q", notes: [["8", 2], ["32"]], gaps: [0] },
    { unit: "q", notes: [["q", 2], ["16"]], gaps: [0] },
    { unit: "q", notes: [["h", 2], ["8"]], gaps: [0] },
    { unit: "h", notes: [["q", 2], ["16"]], gaps: [0] },
    { unit: "h", notes: [["h", 2], ["8"]], gaps: [0] },
    { unit: "h", notes: [["w", 2], ["q"]], gaps: [0] },
    { unit: "h", notes: [["breve"]], gaps: [0] },
  ],
};
const GAP_SIGS = { q: ["2/4", "3/4", "4/4"], h: ["2/2", "3/2", "4/2"] };
const GAP_DURATIONS = { 3: ["w", "h", "q", "8", "16", "32"] };
GAP_DURATIONS[4] = ["breve", ...GAP_DURATIONS[3]];

const spanBeats = (f) => f.notes.reduce((t, [d, dots]) => t + RM.valueTicks(d, dots || 0), 0) / RM.valueTicks(f.unit, 0);
const beatsIn = (sig) => { const m = RM.metre(sig); return m.bar / m.beat; };

const VALUE_FACT = {
  demisemiquaver: "A demisemiquaver is half a semiquaver: eight of them make a crotchet.",
  "demisemiquaver rest": "A demisemiquaver rest lasts as long as a demisemiquaver: an eighth of a crotchet.",
  "dotted semiquaver": "A dot adds half the note's value again, so a dotted semiquaver lasts three demisemiquavers.",
  breve: "A breve lasts two semibreves, so it fills a whole bar of 4/2 on its own.",
};
const EIGHTHS = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];

function crotchetsText(ticks) {
  const x = ticks / RM.TICKS_PER_CROTCHET;
  const whole = Math.floor(x);
  const part = EIGHTHS[Math.round((x - whole) * 8)];
  if (!whole) return `${part} of a crotchet`;
  return `${whole}${part} crotchet${x === 1 ? "" : "s"}`;
}

// Any other offered value would do as the start; a neighbouring one keeps the
// written beams valid.
function startValue(answer, durations) {
  if (answer.dots) return { duration: answer.duration, dots: 0 };
  const i = durations.indexOf(answer.duration);
  return { duration: durations[i + 1] || durations[i - 1], dots: 0 };
}

// A bar with one value left wrong. Only that value can change and the number
// of events is fixed, so the one value that fills the bar is the answer.
function fillGapQuestion(rng, grade) {
  const feature = pick(rng, GAP_FEATURES[grade]);
  const span = spanBeats(feature);
  const sig = pick(rng, GAP_SIGS[feature.unit].filter((s) => beatsIn(s) >= span));
  const start = rng.int(0, beatsIn(sig) - span);
  const pitch = pitchWalk(rng);
  const groups = composeBar(rng, sig, pitch, { noLong: true });
  groups.splice(start, span, toBeats(feature.notes, pitch));
  const gap = groups.slice(0, start).flat().length + pick(rng, feature.gaps);
  const full = flatten([groups]);
  const answer = full.events[gap];
  const durations = GAP_DURATIONS[grade];
  const startEvents = full.events.map((e, i) => (i === gap ? Object.assign({}, e, startValue(answer, durations)) : e));
  const name = RM.valueName(answer);
  const thing = answer.rest ? "rest" : "note";
  const bar = RM.metre(sig).bar;
  const length = RM.valueTicks(answer.duration, answer.dots);
  const plain = RM.valueName({ duration: answer.duration });
  const fact = answer.dots === 2
    ? `A second dot adds half of what the first dot added, so a ${name} lasts a ${plain}, plus half a ${plain}, plus a quarter of a ${plain}: ${crotchetsText(length)}.`
    : VALUE_FACT[name];
  return rhythmBuildQ({
    prompt: `One ${thing} in this bar of <b>${sig}</b> has the wrong value. Give the selected ${thing} the value that makes the bar exactly full: set the value with the buttons or keys, and add dots with the dot button or the . key.`,
    a11yText: `One ${thing} in this bar of ${sig} has the wrong value. Give the selected ${thing} the value that makes the bar exactly full.`,
    timeSignature: sig,
    ...editorFields(startEvents),
    editableCols: [gap],
    beams: full.beams,
    barlines: [],
    tools: ["duration", "dot"],
    durations,
    maxDots: grade >= 4 ? 2 : 1,
    check: { check: "gap", col: gap },
    answerText: `a ${name}`,
    explanation: (length === bar
      ? `A bar of ${sig} holds ${crotchetsText(bar)} and this ${thing} is the only one, so it must last all of them: one <b>${name}</b>. ${fact}`
      : `A bar of ${sig} holds ${crotchetsText(bar)}. Everything else fills ${crotchetsText(bar - length)}, leaving ${crotchetsText(length)}: exactly one <b>${name}</b>. ${fact}`)
      + staffBlock(staffOf(sig, full)),
    audio: rhythmAudio(full),
  });
}

// --- Mark the tuplets -----------------------------------------------------

// Each kind fits `notes` equal values into the time of `occupied`, as one
// beat of a metre whose beat would normally divide differently.
const TUPLET_KINDS = {
  triplet: { notes: 3, occupied: 2, value: "8", sigs: ["2/4", "3/4", "4/4"], name: "triplet" },
  duplet: { notes: 2, occupied: 3, value: "8", sigs: ["6/8", "9/8"], name: "duplet" },
  quintuplet: { notes: 5, occupied: 4, value: "16", sigs: ["2/4", "3/4"], name: "quintuplet" },
  sextuplet: { notes: 6, occupied: 4, value: "16", sigs: ["2/4", "3/4"], name: "sextuplet" },
};

function tupletBuildQuestion(rng, kindName) {
  const kind = TUPLET_KINDS[kindName];
  const sig = pick(rng, kind.sigs);
  const pitch = pitchWalk(rng);
  const bars = Array.from({ length: 2 }, () => composeBar(rng, sig, pitch, { noLong: true }));
  const slots = [];
  bars.forEach((groups, bi) => groups.forEach((_, gi) => slots.push([bi, gi])));
  const chosen = new Set();
  const count = rng.bool(0.3) ? 2 : 1;
  while (chosen.size < count) chosen.add(pick(rng, slots).join(":"));
  [...chosen].forEach((k, id) => {
    const [bi, gi] = k.split(":").map(Number);
    const withRest = kindName === "triplet" && rng.bool(0.25);
    bars[bi][gi] = Array.from({ length: kind.notes }, (_, i) => ({
      note: pitch(), duration: kind.value, dots: 0, rest: withRest && i === 1, tupletId: id + 1,
    }));
  });
  const flat = flatten(bars);
  const target = [];
  flat.events.forEach((e, i) => {
    if (e.tupletId && (i === 0 || flat.events[i - 1].tupletId !== e.tupletId)) target.push([i, i + kind.notes - 1, kind.occupied]);
  });
  const unit = beatName(sig);
  const what = `${kind.notes} ${RM.VALUE_NAME[kind.value]}s in the time of ${kind.occupied}`;
  return rhythmBuildQ({
    prompt: `Some beats in this <b>${sig}</b> melody hold too many or too few notes. Mark each one as a <b>${kind.name}</b>: select its first note and press <b>U</b> (or the ${kind.notes} button).`,
    a11yText: `Some beats in this ${sig} melody hold too many or too few notes. Mark each as a ${kind.name}: select its first note and press U.`,
    timeSignature: sig,
    ...editorFields(flat.events),
    editableCols: [],
    barlines: flat.barlines,
    beams: flat.beams,
    tuplets: [],
    tools: ["tuplet"],
    tuplet: { notes: kind.notes, occupied: kind.occupied },
    check: { check: "tuplets", tuplets: target },
    answerText: `${target.length} ${kind.name}${target.length === 1 ? "" : "s"}`,
    explanation: `A ${unit} beat normally holds ${kind.occupied} ${RM.VALUE_NAME[kind.value]}s. A ${kind.name} fits ${what}, so a beat of ${kind.notes} needs its number.`
      + staffBlock(staffOf(sig, flat, { tuplets: target })),
    audio: rhythmAudio(flat, { tuplets: target }),
  });
}

const api = {
  BEAT_PATTERNS, TUPLET_KINDS, composeBar, flatten, barlinesQuestion, beamingQuestion, gradeBeamingQuestion,
  completeBarQuestion, tupletBuildQuestion, fillGapQuestion, upbeatBarlinesQuestion, upbeatCompleteQuestion,
  wholeBarRestMelody, wholeBarRestBuildQuestion, WHOLE_BAR_REST_WHY, staffOf,
};

export default api;
