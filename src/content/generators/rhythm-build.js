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
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import buildTasks from "../build-tasks.js";
import helpers from "../helpers.js";

const { pick, staffBlock } = helpers;
const { rhythmBuildQ } = buildTasks;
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

function rhythmAudio(flat, tuplets) {
  const spans = RM.spans({ events: flat.events, tuplets: tuplets || [] });
  const notes = flat.events.map((e) => (e.rest ? null : e.note));
  const beats = spans.map(([a, b]) => (b - a) / RM.TICKS_PER_CROTCHET);
  return () => audio.sequenceRhythm(notes, beats);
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

// --- Fill a gap with one note --------------------------------------------

// Groups that show off a grade's new values, each spanning whole beats, with
// the index of the note the learner writes. Grade 3: demisemiquavers (and the
// dotted semiquaver they pair with); Grade 4: double dots and the breve.
const GAP_FEATURES = {
  3: [
    { unit: "crotchet", beats: 1, notes: [["8"], ["16", 1], ["32"]], gaps: [1, 2] },
    { unit: "crotchet", beats: 1, notes: [["16", 1], ["32"], ["8"]], gaps: [0, 1] },
    { unit: "crotchet", beats: 1, notes: [["32"], ["32"], ["16"], ["8"]], gaps: [0, 1] },
    { unit: "crotchet", beats: 1, notes: [["8", 1], ["32"], ["32"]], gaps: [1, 2] },
    { unit: "crotchet", beats: 1, notes: [["16"], ["32"], ["32"], ["8"]], gaps: [1, 2] },
  ],
  4: [
    { unit: "crotchet", beats: 1, notes: [["8", 2], ["32"]], gaps: [0] },
    { unit: "crotchet", beats: 2, notes: [["q", 2], ["16"]], gaps: [0] },
    { unit: "crotchet", beats: 4, notes: [["h", 2], ["8"]], gaps: [0] },
    { unit: "minim", beats: 1, notes: [["q", 2], ["16"]], gaps: [0] },
    { unit: "minim", beats: 2, notes: [["h", 2], ["8"]], gaps: [0] },
    { unit: "minim", beats: 4, notes: [["w", 2], ["q"]], gaps: [0] },
    { unit: "minim", beats: 4, notes: [["breve"]], gaps: [0] },
  ],
};
const GAP_SIGS = { crotchet: ["2/4", "3/4", "4/4"], minim: ["2/2", "3/2", "4/2"] };
const GAP_DURATIONS = { 3: ["w", "h", "q", "8", "16", "32"], 4: ["breve", "w", "h", "q", "8", "16", "32"] };

const VALUE_FACT = {
  32: "A demisemiquaver is half a semiquaver: eight of them make a crotchet.",
  16: "A dot adds half the note's value again, so a dotted semiquaver lasts three demisemiquavers.",
  breve: "A breve lasts two semibreves, eight crotchets, so it fills a whole bar of 4/2 on its own.",
};
const START_VALUE = { 32: "16", breve: "w" };
const EIGHTHS = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];

// 3.875 -> "3⅞", 0.125 -> "⅛"
function crotchetText(x) {
  const whole = Math.floor(x);
  const part = EIGHTHS[Math.round((x - whole) * 8)];
  return whole && part ? `${whole}${part}` : part || String(whole);
}

const DOUBLE_DOT = "A second dot adds half of what the first dot added, so a double-dotted note lasts its own value plus a half plus a quarter.";

// A bar with one note's value left wrong. Only its value can change and the
// number of notes is fixed, so the one value that fills the bar is the answer.
function fillGapQuestion(rng, grade) {
  const feature = pick(rng, GAP_FEATURES[grade]);
  const sig = pick(rng, GAP_SIGS[feature.unit].filter((s) => RM.metre(s).bar / RM.metre(s).beat >= feature.beats));
  const beats = RM.metre(sig).bar / RM.metre(sig).beat;
  const start = rng.int(0, beats - feature.beats);
  const pitch = pitchWalk(rng);
  const groups = [];
  let gap = 0;
  for (let b = 0; b < beats; b++) {
    if (b === start) {
      gap = groups.flat().length + pick(rng, feature.gaps);
      groups.push(toBeats(feature.notes, pitch));
      b += feature.beats - 1;
    } else {
      groups.push(toBeats(pick(rng, BEAT_PATTERNS[feature.unit].filter((p) => b > 0 || !p.some((n) => n[2]))), pitch));
    }
  }
  const full = flatten([groups]);
  const answer = full.events[gap];
  // The starting value keeps the written beams valid and is never the answer.
  const startValue = answer.dots ? { duration: answer.duration, dots: 0 } : { duration: START_VALUE[answer.duration], dots: 0 };
  const startEvents = full.events.map((e, i) => (i === gap ? Object.assign({}, e, startValue) : e));
  const name = RM.valueName(answer);
  const fact = answer.dots === 2 ? DOUBLE_DOT : VALUE_FACT[answer.duration];
  const crotchets = (ticks) => crotchetText(ticks / RM.TICKS_PER_CROTCHET);
  const bar = RM.metre(sig).bar, length = RM.valueTicks(answer.duration, answer.dots);
  return rhythmBuildQ({
    prompt: `One note in this bar of <b>${sig}</b> has the wrong value. Give the selected note the value that makes the bar exactly full: set the value with the buttons or keys, and add dots with the dot button or the . key.`,
    a11yText: `One note in this bar of ${sig} has the wrong value. Give the selected note the value that makes the bar exactly full.`,
    timeSignature: sig,
    ...editorFields(startEvents),
    editableCols: [gap],
    beams: full.beams,
    barlines: [],
    tools: ["duration", "dot"],
    durations: GAP_DURATIONS[grade],
    maxDots: grade >= 4 ? 2 : 1,
    check: { check: "gap", col: gap },
    answerText: `a ${name}`,
    explanation: (length === bar
      ? `A bar of ${sig} holds ${crotchets(bar)} crotchets and this note is the only one, so it must last all ${crotchets(bar)}: one <b>${name}</b>. ${fact}`
      : `A bar of ${sig} holds ${crotchets(bar)} crotchets. The other notes fill ${crotchets(bar - length)}, leaving ${crotchets(length)}: exactly one <b>${name}</b>. ${fact}`)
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
  septuplet: { notes: 7, occupied: 4, value: "16", sigs: ["2/4", "3/4"], name: "septuplet" },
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
    audio: rhythmAudio(flat, target),
  });
}

const api = {
  BEAT_PATTERNS, TUPLET_KINDS, composeBar, flatten, barlinesQuestion, beamingQuestion,
  completeBarQuestion, tupletBuildQuestion, fillGapQuestion, GAP_FEATURES,
};

export default api;
