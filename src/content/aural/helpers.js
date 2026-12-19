/* content/aural/helpers.js - authoring helpers for the aural tasks.
 *
 * Playback routing (sampled piano when ready, synth otherwise), the
 * cancellable scheduler for multi-part stimuli, staff and sung-target
 * builders for mic tasks, the click-track and rhythm-accent builders, and the
 * aural answer-choice shuffler.
 */
(function (global) {
  "use strict";

  const P = global.MTT.contentParts;
  const { MIDI, BEAT_NAMES, MULTI_BEAT } = P.data;

  function audio() {
    const main = global.MTT.audio;
    // Honour the sound toggle: the sampled-piano engine has no enabled flag of
    // its own, so when sound is off fall back to the synth engine, whose play
    // calls are gated and become no-ops. Otherwise "Hear it" would blast the
    // piano at full volume with sound switched off.
    if (main && main.isEnabled && !main.isEnabled()) return main;
    const piano = global.MTT.audioPiano;
    return (piano && piano.isReady()) ? piano : main;
  }

  // Schedule a later phase of a multi-part stimulus through the audio module's
  // cancellable scheduler, so leaving the view mid-phrase silences it. Falls
  // back to a plain setTimeout where the coordinator isn't present (e.g. tests).
  function later(fn, ms) {
    const a = global.MTT.audio;
    if (a && a.after) return a.after(fn, ms);
    return global.setTimeout(fn, ms);
  }

  function auralGen() { return global.MTT.auralGen; }

  // Notation helpers — render a treble-clef staff snippet inline in a prompt.
  function sequenceStaff(notes) {
    const N = global.MTT.notation;
    if (!N) return "";
    return `<div class="staff-wrap">${N.staffHTML({ clef: "treble", notes: notes })}</div>`;
  }
  function midiStaff(midiNotes, useFlats) {
    return sequenceStaff(midiNotes.map((midi) => global.MTT.music.midiToSpelled(midi, useFlats)));
  }

  function spellMelody(melody) {
    const M = global.MTT.music;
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

  function sightSingNotation(melody) {
    return {
      clefs: ["treble", "bass"],
      notes: spellMelody(melody),
      keySignature: global.MTT.music.keySignature(melody.key, melody.mode),
    };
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
  // Each entry: { midi, name, staffHtml } — ui/quiz/mic-sequence.js uses staffHtml to show the
  // current note to sing and midi/name for pitch comparison and meter label.
  // useFlats should be true for flat keys so note names spell correctly
  // (e.g. "B♭4" not "A♯4") in the Expected and You-sang feedback rows.
  function makeSequenceTargets(midiNotes, useFlats, spelledNotes) {
    const M = global.MTT.music;
    return midiNotes.map(function (midi, i) {
      const spelled = spelledNotes && spelledNotes[i];
      const name = spelled ? M.spelledName(spelled) + spelled.octave : M.midiToName(midi, useFlats);
      return { midi: midi, name: name, staffHtml: sequenceStaff([spelled || M.midiToSpelled(midi, useFlats)]) };
    });
  }

  function melodyUsesFlats(melody) {
    return global.MTT.music.keyUsesFlats(melody.key, melody.mode);
  }

  // --- Rhythmic meter patterns --------------------------------------------
  // Play a metrically clear "click track" to establish the pulse. Accent is
  // carried by BOTH pitch and loudness so two-time and four-time are actually
  // distinguishable: the downbeat is high (E5) and loudest; in four-time beat 3
  // gets a medium accent (the secondary stress); every other beat is soft and
  // low (E4). Returns parallel `notes` and `velocities` arrays for sequence().
  // Playing 3 bars makes the pattern unmistakable.
  function meterNotes(beatsPerBar, bars) {
    bars = bars || 3;
    const notes = [];
    const velocities = [];
    for (let b = 0; b < bars; b++) {
      for (let beat = 0; beat < beatsPerBar; beat++) {
        if (beat === 0) { notes.push(MIDI.E5); velocities.push(1.0); }
        else if (beatsPerBar === 4 && beat === 2) { notes.push(MIDI.E4); velocities.push(0.66); }
        else { notes.push(MIDI.E4); velocities.push(0.34); }
      }
    }
    return { notes: notes, velocities: velocities };
  }

  // 6/8 compound click: two dotted-crotchet main beats per bar, each divided
  // into three quavers (STRONG-weak-weak, medium-weak-weak). Played at quaver
  // speed so the lilting "1-and-a 2-and-a" grouping is audibly distinct from
  // the two even clicks of simple two-time.
  function compoundSixEightNotes(bars) {
    bars = bars || 3;
    const notes = [];
    const velocities = [];
    for (let b = 0; b < bars; b++) {
      for (let q = 0; q < 6; q++) {
        if (q === 0) { notes.push(MIDI.E5); velocities.push(1.0); }
        else if (q === 3) { notes.push(MIDI.E5); velocities.push(0.66); }
        else { notes.push(MIDI.E4); velocities.push(0.34); }
      }
    }
    return { notes: notes, velocities: velocities };
  }

  function patternGlyphs(pattern) {
    return pattern.map((beats) => global.MTT.notation.glyph(BEAT_NAMES[beats])).join(" ");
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

  // micTask payload for a tap-the-pulse interaction (answer mode "pulse"). The
  // pulse plays via `playFn`; ui/quiz/pulse-tap.js captures taps and grades stability, tempo,
  // and downbeat accents through MTT.rhythmGrade.gradeTaps.
  function buildPulseMicTask(beatsPerBar, bars, beatSec, notes, velocities, gradeAccents) {
    return {
      type: "pulse",
      beatsPerBar: beatsPerBar,
      totalBeats: beatsPerBar * bars,
      beatMs: beatSec * 1000,
      gradeAccents: gradeAccents !== false,
      playFn: function () { audio().sequence(notes, beatSec, 0.12, velocities); },
    };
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

  const api = { auralAudio: audio, later, auralGen, sequenceStaff, midiStaff, spellMelody,
    sightSingNotation, keyModeLabel, auralChoices: choices, makeSequenceTargets, melodyUsesFlats,
    meterNotes, compoundSixEightNotes, patternGlyphs, patternLabel, rhythmAccents,
    compoundRhythmAccents, echoRespondMs, buildPulseMicTask, buildClapMicTask, playParts };

  Object.assign(P.helpers, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
