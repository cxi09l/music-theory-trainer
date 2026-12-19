/* content/aural/generators/rhythm.js - question generators for the
 * aural-rhythm strand: tapping and clapping the pulse, clapping rhythms back,
 * and naming the metre.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const P = global.MTT.contentParts;
  const { Q, QM, pick, auralAudio: audio, auralChoices: choices, meterNotes,
    compoundSixEightNotes, patternGlyphs, patternLabel, rhythmAccents, compoundRhythmAccents,
    buildPulseMicTask, buildClapMicTask } = P.helpers;
  const { MIDI, CLAP_RHYTHM_PATTERNS, CLAP_RHYTHM_PATTERNS_68 } = P.data;

  // Test 1A: Identify 2 vs 3 time.
  function g1TimeSigQuestion(rng) {
    const beats = pick(rng, [2, 3]);
    const label = String(beats);
    const { notes, velocities } = meterNotes(beats);
    return {
      prompt: `Listen to this rhythmic pattern — notice which beat sounds <strong>stronger</strong>. How many beats are in each bar?`,
      audio: function () { audio().sequence(notes, 0.5, 0.12, velocities); },
      choices: choices(rng, label, ["2", "3"], 2),
      answer: label,
      explanation: `That was in <b>${beats}/4</b> time — ${beats} beats per bar. The first beat of each bar has a stronger accent. Tap along and count: "ONE two, ONE two" for 2, or "ONE two three" for 3.`,
    };
  }

  // Test 1A (the exam's actual task): tap the pulse. A steady pulse plays and
  // the learner taps every beat, accenting the first beat of each bar. Graded on
  // tempo stability, tempo accuracy, and accent placement (no mic needed).
  function pulseTapQuestion(rng, beatOptions, gradeAccents) {
    const beats = pick(rng, beatOptions);
    const bars = 4;
    const beatSec = 0.6;
    const { notes, velocities } = meterNotes(beats, bars);
    const count = beats === 2 ? "ONE two" : (beats === 3 ? "ONE two three" : "ONE two THREE four");
    const accentsRequired = gradeAccents !== false;
    return {
      prompt: accentsRequired
        ? `Tap along with the pulse: a steady <strong>tap on every beat</strong>, and a firmer <strong>accent tap on the first beat of each bar</strong>. Keep the gaps even.`
        : `Tap along with the <strong>steady pulse</strong>. Tap every beat and keep the gaps even.`,
      micTask: buildPulseMicTask(beats, bars, beatSec, notes, velocities, accentsRequired),
      choices: ["I tapped the pulse", "I lost the pulse"],
      answer: "I tapped the pulse",
      explanation: accentsRequired
        ? `That pulse was in <b>${beats}/4</b>: ${beats} beats per bar, with the accent on beat 1. Feel the pulse and mark the downbeat as "${count}".`
        : `Keep each tap evenly spaced as the music continues. The played passage was in <b>${beats}/4</b>, counted "${count}".`,
    };
  }
  function g1PulseTapQuestion(rng) { return pulseTapQuestion(rng, [2, 3]); }
  function g3PulseTapQuestion(rng) { return pulseTapQuestion(rng, [2, 3, 4]); }

  // Test 3A: Identify 2, 3, or 4 time (also reused at Grades 4-6, which repeat
  // this same task — 4 time is new at Grade 3; 6/8 doesn't appear until Grade 7).
  function g3TimeSigQuestion(rng) {
    const options = [
      { beats: 2, sig: "2/4" },
      { beats: 3, sig: "3/4" },
      { beats: 4, sig: "4/4" },
    ];
    const opt = pick(rng, options);
    const { notes, velocities } = meterNotes(opt.beats);
    const label = String(opt.beats);
    const expl = {
      "2/4": "2/4 has two crotchet beats — a march feel. Only beat 1 is accented.",
      "3/4": "3/4 has three crotchet beats — a waltz feel: a strong beat 1, then two lighter beats.",
      "4/4": "4/4 (common time) has four crotchet beats. Beat 1 is strongest and beat 3 has a lighter secondary accent — that extra mid-bar stress is what tells four-time apart from two-time.",
    };
    return {
      prompt: `Listen to this rhythmic pattern. How many <strong>beats</strong> are in each bar?`,
      audio: function () { audio().sequence(notes, 0.5, 0.12, velocities); },
      choices: choices(rng, label, ["2", "3", "4"], 3),
      answer: label,
      explanation: `That was in <b>${opt.sig}</b> time. ${expl[opt.sig]}`,
    };
  }

  // Test 4C part 2 (Grades 4-6): after clapping the rhythm back, say whether
  // the passage is in two, three or four time. Clapping is drilled by
  // clapBackQuestion; this asks the metre of a clapped-rhythm stimulus. Two-time
  // runs for more bars so it never sounds like a single bar of four-time with a
  // weak third beat.
  const METRE_STIMULUS_MIN_BEATS = 8;
  function rhythmMetreQuestion(rng) {
    const beatsPerBar = pick(rng, [2, 3, 4]);
    const pattern = pick(rng, CLAP_RHYTHM_PATTERNS[beatsPerBar]);
    const bars = Math.ceil(METRE_STIMULUS_MIN_BEATS / beatsPerBar);
    const durations = [].concat(...Array(bars).fill(pattern));
    const notes = durations.map(() => MIDI.E4);
    const velocities = rhythmAccents(durations, beatsPerBar);
    const label = String(beatsPerBar);
    const fourTimeHint = beatsPerBar === 4 ? " Four-time also has a lighter accent on beat 3." : "";
    return {
      prompt: `Listen to this rhythm, clapped on a single note. Is it in <strong>two, three or four time</strong>?`,
      audio: function () { audio().sequenceRhythm(notes, durations, 0.5, velocities); },
      choices: choices(rng, label, ["2", "3", "4"], 3),
      answer: label,
      explanation: `That was in <b>${beatsPerBar}/4</b>: ${patternGlyphs(pattern)} in each bar. Ignore the long and short notes and count the beats from one accented downbeat to the next.${fourTimeHint}`,
    };
  }

  // Time signature including compound time (6/8) — this is the first grade
  // where 6/8 appears in the aural test.
  function g7TimeSigQuestion(rng) {
    const options = [
      { label: "Two time (2/4)", sig: "2/4", compound: false, beats: 2, note: "two even crotchet beats, only beat 1 accented (march feel)" },
      { label: "Three time (3/4)", sig: "3/4", compound: false, beats: 3, note: "three crotchet beats, a strong beat 1 then two lighter beats (waltz feel)" },
      { label: "Four time (4/4)", sig: "4/4", compound: false, beats: 4, note: "four crotchet beats with a strong beat 1 and a lighter accent on beat 3" },
      { label: "Compound time (6/8)", sig: "6/8", compound: true, beats: 2, note: "two main beats, but each divides into <em>three</em> quavers — a lilting 1-and-a 2-and-a swing" },
    ];
    const opt = pick(rng, options);
    const played = opt.compound ? compoundSixEightNotes() : meterNotes(opt.beats);
    const step = opt.compound ? 0.28 : 0.5;
    return {
      prompt: `Listen to this rhythmic pattern. Is it in <strong>two, three, four or 6/8 time</strong>? Listen for whether each beat divides in two (simple) or three (compound).`,
      audio: function () { audio().sequence(played.notes, step, 0.12, played.velocities); },
      choices: choices(rng, opt.label, options.map((o) => o.label), 4),
      answer: opt.label,
      explanation: `That was in <b>${opt.sig}</b> time — ${opt.note}. The tell for 6/8 is the triple subdivision: you can count "1-and-a, 2-and-a" against just two main pulses.`,
    };
  }

  function clapBackQuestion(rng, allowCompound) {
    const isCompound = allowCompound && rng.int(0, 3) === 3;
    const beatsPerBar = isCompound ? 3 : pick(rng, [2, 3, 4]);
    const patterns = isCompound ? CLAP_RHYTHM_PATTERNS_68 : CLAP_RHYTHM_PATTERNS[beatsPerBar];
    const pattern = pick(rng, patterns);
    const durations = pattern.concat(pattern);
    const notes = durations.map(function () { return MIDI.E4; });
    const velocities = isCompound ? compoundRhythmAccents(durations) : rhythmAccents(durations, beatsPerBar);
    const signature = isCompound ? "6/8" : `${beatsPerBar}/4`;
    const label = patternLabel(signature, pattern);
    const distractors = patterns.filter(function (candidate) { return candidate !== pattern; })
      .map(function (candidate) { return patternLabel(signature, candidate); });
    return {
      prompt: `Listen to this two-bar rhythm in <strong>${signature}</strong>, then clap it back. No mic? Pick the notation you heard instead.`,
      audio: function () { audio().sequenceRhythm(notes, durations, 0.5, velocities); },
      micTask: Object.assign(buildClapMicTask(durations, 0.5, beatsPerBar), { metre: signature }),
      choices: choices(rng, label, distractors, 3),
      answer: label,
      explanation: `That was in <b>${signature}</b>. Reproduce the long and short notes while keeping the bar grouping clear.`,
    };
  }

  function g4ClapBackQuestion(rng) { return clapBackQuestion(rng, false); }
  function simpleMetreQuestions(grade) {
    return QM([
      Q(`aural-rhythm.clap-metre.perform.g${grade}`, "Clap back a rhythm in simple metre", "aural-rhythm", "perform", grade, g4ClapBackQuestion),
      Q(`aural-rhythm.metre.identify.g${grade}`, "Identify two, three and four time", "aural-rhythm", "recognise", grade, rhythmMetreQuestion),
    ], (rng) => rng.bool() ? 0 : 1);
  }
  function g7ClapBackQuestion(rng) { return clapBackQuestion(rng, true); }

  // Initial Test A: clap the pulse. Reuses the Grade 1 tap-the-pulse interaction.
  function g0PulseClapQuestion(rng) { return pulseTapQuestion(rng, [2, 3], false); }

  // Initial Test B practice: echo one of the two required phrases at a time.
  // Each phrase is two bars in three or four time.
  function g0EchoClapQuestion(rng) {
    const beatsPerBar = pick(rng, [3, 4]);
    const beatSec = 0.6;
    const patterns = CLAP_RHYTHM_PATTERNS[beatsPerBar];
    const firstBar = pick(rng, patterns);
    const secondBar = pick(rng, patterns);
    const durations = firstBar.concat(secondBar);
    const notes = durations.map(function () { return MIDI.E4; });
    const velocities = rhythmAccents(durations, beatsPerBar);
    const twoBarLabel = function (one, two) {
      return `<b>${beatsPerBar}/4</b>: ${patternGlyphs(one)} &nbsp;|&nbsp; ${patternGlyphs(two)}`;
    };
    const ans = twoBarLabel(firstBar, secondBar);
    const distractors = patterns.flatMap(function (one) {
      return patterns.map(function (two) { return twoBarLabel(one, two); });
    });
    return {
      prompt: `Listen to this two-bar rhythm in ${beatsPerBar} time, then <strong>clap it back</strong>. No mic? Pick the pattern you heard instead.`,
      audio: function () { audio().sequenceRhythm(notes, durations, beatSec, velocities); },
      micTask: buildClapMicTask(durations, beatSec, beatsPerBar),
      choices: choices(rng, ans, distractors, 3),
      answer: ans,
      explanation: `That rhythm was ${patternGlyphs(firstBar)} | ${patternGlyphs(secondBar)} in ${beatsPerBar}/4. Clap the long and short notes exactly as you heard them, feeling the start of each bar.`,
    };
  }

  const api = { g1TimeSigQuestion, g1PulseTapQuestion, g3PulseTapQuestion, g3TimeSigQuestion,
    g7TimeSigQuestion, simpleMetreQuestions, g7ClapBackQuestion, g0PulseClapQuestion,
    g0EchoClapQuestion };

  Object.assign(P.generators, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
