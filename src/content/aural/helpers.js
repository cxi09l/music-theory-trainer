/* content/aural/helpers.js - authoring helpers for the aural tasks.
 *
 * Playback routing (sampled piano when ready, synth otherwise), the
 * cancellable scheduler for multi-part stimuli, staff and sung-target
 * builders for mic tasks, the rhythm-accent builders, and the aural
 * answer-choice shuffler.
 */
import music from "../../music.js";
import notation from "../../notation.js";
import audioEngine from "../../audio.js";
import audioPiano from "../../audio-piano.js";
import melodyEngine from "./melody-engine.js";
import phraseEngine from "./phrase-engine.js";
import RM from "../../rhythm-model.js";
import auralData from "./data.js";

const { BEAT_NAMES, MULTI_BEAT } = auralData;

function audio() {
  const main = audioEngine;
  // Honour the sound toggle: the sampled-piano engine has no enabled flag of
  // its own, so when sound is off fall back to the synth engine, whose play
  // calls are gated and become no-ops. Otherwise "Hear it" would blast the
  // piano at full volume with sound switched off.
  if (main && main.isEnabled && !main.isEnabled()) return main;
  const piano = audioPiano;
  return (piano && piano.isReady()) ? piano : main;
}

// Schedule a later phase of a multi-part stimulus through the audio module's
// cancellable scheduler, so leaving the view mid-phrase silences it. Falls
// back to a plain setTimeout where the coordinator isn't present (e.g. tests).
function later(fn, ms) {
  const a = audioEngine;
  if (a && a.after) return a.after(fn, ms);
  return globalThis.setTimeout(fn, ms);
}

function auralGen() { return melodyEngine; }

// A melody for a spec with `metres`: one metre is chosen and the rhythm drawn
// bar by bar from the phrase engine's tune rhythms.
function metredMelody(rng, spec) {
  const metre = rng.pick(spec.metres);
  const rhythms = phraseEngine.barRhythms(rng, metre, spec.bars);
  const { beatsPerBar } = phraseEngine.METRES[metre];
  return Object.assign(melodyEngine.generateMelody(rng, Object.assign({}, spec, { rhythms, beatsPerBar })), { metre });
}

// Notation helpers — render a treble-clef staff snippet inline in a prompt.
function sequenceStaff(notes) {
  const N = notation;
  if (!N) return "";
  return `<div class="staff-wrap">${N.staffHTML({ clef: "treble", notes: notes })}</div>`;
}
function midiStaff(midiNotes, useFlats) {
  return sequenceStaff(midiNotes.map((midi) => music.midiToSpelled(midi, useFlats)));
}

function spellMelody(melody) {
  const M = music;
  const scaleType = melody.mode === "minor" ? "naturalMinor" : "major";
  const scale = M.scale(melody.key, scaleType, 4);
  return melody.notes.map(function (midi, i) {
    const degree = melody.degrees[i];
    const idx = ((degree % 7) + 7) % 7;
    const template = scale[idx];
    const baseMidi = M.spelledToMidi(template);
    return {
      letter: template.letter,
      accidental: template.accidental,
      octave: template.octave + ((midi - baseMidi) / 12),
    };
  });
}

// Written value of a duration in crotchet beats.
const NOTE_VALUE = { 0.5: { duration: "8" }, 1: { duration: "q" }, 1.5: { duration: "q", dots: 1 },
  2: { duration: "h" }, 3: { duration: "h", dots: 1 }, 4: { duration: "w" } };

// The rhythm of a metred melody written out: each note's value, its bar
// lines, and quaver pairs beamed within their beat.
function writtenRhythm(melody, notes) {
  const beams = [];
  let at = 0;
  const written = notes.map(function (note, i) {
    const d = melody.durations[i];
    if (d === 0.5 && Number.isInteger(at) && melody.durations[i + 1] === 0.5) beams.push([i, i + 1]);
    at += d;
    return Object.assign({}, note, NOTE_VALUE[d]);
  });
  const barlines = RM.expectedBarlines({ timeSignature: melody.metre, events: written });
  return { notes: written, timeSignature: melody.metre, barlines, beams, endBar: "final" };
}

function sightSingNotation(melody) {
  const notes = spellMelody(melody);
  return Object.assign({
    clefs: ["treble", "bass"],
    notes: notes,
    keySignature: music.keySignature(melody.key, melody.mode),
  }, melody.metre ? writtenRhythm(melody, notes) : null);
}

// A low voice reads sight-singing in bass clef and sings it an octave below
// the treble-clef line.
const OCTAVES_BELOW_TREBLE = { treble: 0, bass: 1 };

// A sight-singing line in each clef it may be read in, with that reading's
// written notes and sung targets. ui/quiz/mic-sequence.js sets `clef` when the
// learner chooses; `semitones` is how far the music played around the line
// moves to stay in the singer's register.
function clefReadings(melody, useFlats) {
  const written = sightSingNotation(melody);
  const byClef = {};
  written.clefs.forEach(function (clef) {
    const down = OCTAVES_BELOW_TREBLE[clef];
    const notes = down
      ? written.notes.map((note) => Object.assign({}, note, music.transpose(note, 1 + 7 * down, "perfect", -1)))
      : written.notes;
    byClef[clef] = { notes, targets: makeSequenceTargets(notes.map(music.spelledToMidi), useFlats, notes), semitones: -12 * down };
  });
  const reading = {
    written,
    byClef,
    clef: written.clefs[0],
    get semitones() { return byClef[reading.clef].semitones; },
  };
  return reading;
}

// A lead (see leadFor) that sounds in the register of the chosen reading.
function readingLead(lead, reading) {
  return {
    beats: lead.beats,
    beatSec: lead.beatSec,
    get chord() { return lead.chord.map((midi) => midi + reading.semitones); },
    get note() { return lead.note + reading.semitones; },
  };
}

// The tonic chord of a melody's key in root position, as MIDI numbers, with
// its root at the melody's tonic.
function tonicChordOf(melody) {
  const notes = music.triad(melody.key, melody.mode, 1, 0, 4).map(music.spelledToMidi);
  const shift = melody.tonicMidi - notes[0];
  return notes.map((n) => n + shift);
}

// What an examiner plays before a sung test: the key chord, the starting
// note, and a count-in of `beats` beats `beatSec` apart. ui/quiz/lead-in.js
// plays it; practice questions leave it out.
function leadFor(melody, start, beats, beatSec) {
  return { chord: tonicChordOf(melody), note: start, beats: beats || 0, beatSec: beatSec || 0.5 };
}

function keyModeLabel(melody) {
  return `${melody.key} ${melody.mode}`;
}

// Draws from the rng differently from the shared choices() in
// content/helpers.js, so it is kept apart: a seed then rebuilds the same
// aural question.
function choices(rng, correct, distractors, n) {
  n = n || 4;
  const pool = rng.shuffle([...new Set(distractors)].filter((d) => d !== correct));
  return rng.shuffle([correct, ...pool.slice(0, n - 1)]);
}

// Build a targets array for a sequence micTask.
// Each entry: { midi, name, pitchName, staffHtml } — ui/quiz/mic-sequence.js uses staffHtml to show the
// current note to sing, midi/name for pitch comparison and meter label, and
// pitchName (no octave) to name a note any octave of which will do.
// useFlats should be true for flat keys so note names spell correctly
// (e.g. "B♭4" not "A♯4") in the Expected and You-sang feedback rows.
function makeSequenceTargets(midiNotes, useFlats, spelledNotes) {
  const M = music;
  return midiNotes.map(function (midi, i) {
    const spelled = (spelledNotes && spelledNotes[i]) || M.midiToSpelled(midi, useFlats);
    const pitchName = M.spelledName(spelled);
    return { midi: midi, name: pitchName + spelled.octave, pitchName: pitchName, staffHtml: sequenceStaff([spelled]) };
  });
}

function melodyUsesFlats(melody) {
  return music.keyUsesFlats(melody.key, melody.mode);
}

// --- Rhythm patterns ------------------------------------------------------

function patternGlyphs(pattern) {
  return pattern.map((beats) => notation.glyph(BEAT_NAMES[beats])).join(" ");
}

function patternLabel(signature, pattern) {
  return `<b>${signature}</b>: ${patternGlyphs(pattern)}`;
}

// Per-note loudness for a clapped rhythm so the bar-lines are audible: the
// first note of each bar is accented, and four-time gets a lighter secondary
// accent on beat 3. `durations` is the flat (already bar-repeated) array.
function rhythmAccents(durations, beatsPerBar) {
  const vel = [];
  let beatPos = 0;
  for (let i = 0; i < durations.length; i++) {
    const inBar = ((beatPos % beatsPerBar) + beatsPerBar) % beatsPerBar;
    if (inBar < 1e-6) vel.push(1.0);
    else if (beatsPerBar === 4 && Math.abs(inBar - 2) < 1e-6) vel.push(0.66);
    else vel.push(0.4);
    beatPos += durations[i];
  }
  return vel;
}

function compoundRhythmAccents(durations) {
  const velocities = [];
  let beatPos = 0;
  durations.forEach(function (duration) {
    const inBar = ((beatPos % 3) + 3) % 3;
    if (inBar < 1e-6) velocities.push(1.0);
    else if (Math.abs(inBar - 1.5) < 1e-6) velocities.push(0.66);
    else velocities.push(0.4);
    beatPos += duration;
  });
  return velocities;
}

// Milliseconds a rhythmic phrase sounds for, plus a small buffer, used to
// time when the mic opens for a clap-back response.
function echoRespondMs(durations, beatSec) {
  const total = durations.reduce(function (s, d) { return s + d; }, 0);
  return Math.round(total * beatSec * 1000 + 350);
}

// micTask payload for a clap-back interaction (answer mode "clap"). The target
// rhythm plays via the question's top-level `audio` (so the match-the-notation
// fallback still hears it when no mic is available); ui/quiz/clap.js detects the clapped
// onsets and grades the inter-onset intervals against `targetIOIs` (in ms). The
// final note carries no following onset, so only the gaps between notes count.
function buildClapMicTask(durations, beatSec, beatsPerBar) {
  return {
    type: "clap",
    beatsPerBar: beatsPerBar,
    bars: durations.reduce(function (sum, duration) { return sum + duration; }, 0) / beatsPerBar,
    targetIOIs: durations.slice(0, -1).map(function (d) { return d * beatSec * 1000; }),
    autoPlayAndRespondMs: echoRespondMs(durations, beatSec),
  };
}

// Play several note-against-note lines together with a shared rhythm.
function playParts(lines, durations) {
  return function () {
    const a = audio();
    lines.forEach(function (line) { a.sequenceRhythm(line, durations, MULTI_BEAT); });
  };
}

const api = { auralAudio: audio, later, auralGen, metredMelody, sequenceStaff, midiStaff, spellMelody,
  sightSingNotation, clefReadings, readingLead, keyModeLabel, tonicChordOf, leadFor, auralChoices: choices, makeSequenceTargets, melodyUsesFlats,
  patternGlyphs, patternLabel, rhythmAccents,
  compoundRhythmAccents, echoRespondMs, buildClapMicTask, playParts };

export default api;
