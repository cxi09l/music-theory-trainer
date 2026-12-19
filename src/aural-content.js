/* aural-content.js - grade aural trainer topics, Grades 1-8.
 *
 * Stores aural practice topics in MTT.content.auralGrades after
 * content/index.js has loaded. Covers:
 *   - Time signature identification (clapping/pulse tasks)
 *   - Spot the change (beginning or end)
 *   - Major/minor tonality
 *   - Dynamics (loud/quiet) and articulation (smooth/detached)
 *   - Singing back notes (mic pitch-detection)
 *
 * All multi-choice questions conform to the existing Question schema and pass
 * through the existing SRS, session, and quiz infrastructure unchanged.
 * Singing questions additionally carry a `micTask` field that the quiz view
 * uses to show a pitch-detection panel instead of numbered choice buttons.
 *
 * Aural test topics by grade:
 *   Grade 1: pulse & time sig, echo sing, spot change, dynamics/articulation
 *   Grade 2: 2 or 3 time, echo sing, pitch or rhythm change, dynamics/tempo/articulation
 *   Grade 3: 2/3/4 time, echo sing, spot change longer phrase, tonality/dynamics/tempo
 *   Grade 4: echo 4-bar, sight-sing 5 notes, character, features + time sig
 *   Grade 5: echo 4-bar, sight-sing 6 notes, features + style/texture description
 *   Grade 6: two-part echo (upper), sight-sing, cadences, texture, structure
 *   Grade 7: two-part echo (lower), sight-sing w/ accompaniment, cadences +
 *            interrupted, chord/modulation ID, time sig incl. 6/8
 *   Grade 8: three-part echo (lowest), sight-sing, cadences + plagal,
 *            extended chord/modulation ID
 */
(function (global) {
  "use strict";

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

  // Per-grade generator specs (see aural-generators.js). These encode the exam-board
  // constraints for each task so echo/memory/spot-change stimuli are generated
  // fresh each time instead of being drawn from a memorisable fixed bank.
  const SIGHT_SING_78 = {
    keys: ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"],
    minorKeys: ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"],
    mode: "either",
    range: { above: 4, below: 3 },
    bars: 1,
    beatsPerBar: 6,
    rhythmPalette: [[1, 1, 1, 1, 1, 1]],
    maxLeap: 3,
    startsOn: "free",
    endsOn: "free",
  };

  // Grades 7-8 ask for closer tuning than the sing grader's default, in
  // semitones either side of the target.
  const SING_TOLERANCE_ADVANCED = 0.4;

  const MELODY_SPECS = {
    g1Echo: { keys: ["C"], mode: "major", range: { above: 2, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: ["tonic", "mediant"], endsOn: "free" },
    g2Echo: { keys: ["C", "G", "F"], mode: "major", range: { above: 4, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
    g3Echo: { keys: ["C", "G", "F"], mode: "either", range: { above: 4, below: 3 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2], [0.5, 0.5, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
    memory: { keys: ["C", "G", "D", "A", "F", "Bb", "Eb"], minorKeys: ["A", "E", "B", "F#", "D", "G", "C"], mode: "either", range: { above: 4, below: 3 }, bars: 2, beatsPerBar: 3, rhythmPalette: [[1, 1, 1], [2, 1], [1, 2]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" },
    g1Change: { keys: ["C"], mode: "major", range: { above: 4, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
    g3Change: { keys: ["C", "G", "F"], mode: "either", range: { above: 4, below: 3 }, bars: 4, beatsPerBar: 2, rhythmPalette: [[1, 1], [2], [0.5, 0.5, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
    // Grade 4 and 5 use tonic and interval rules. Grade 6 uses major and minor
    // keys, free endpoints and a full-octave melodic range.
    g4SightSing: { keys: ["C", "F", "G"], mode: "major", range: { above: 2, below: 2 }, bars: 1, beatsPerBar: 5, rhythmPalette: [[1, 1, 1, 1, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" },
    g5SightSing: { keys: ["C", "F", "G", "D", "Bb"], mode: "major", range: { above: 4, below: 3 }, bars: 1, beatsPerBar: 6, rhythmPalette: [[1, 1, 1, 1, 1, 1]], maxLeap: 1, startsOn: "tonic", endsOn: "tonic", leap: { from: -3, to: 0, chance: 0.5 } },
    g6SightSing: {
      keys: ["C", "G", "D", "A", "F", "Bb", "Eb"],
      minorKeys: ["A", "E", "B", "F#", "D", "G", "C"],
      mode: "either",
      range: { above: 4, below: 3 },
      bars: 1,
      beatsPerBar: 7,
      rhythmPalette: [[1, 1, 1, 1, 1, 1, 1]],
      maxLeap: 3,
      startsOn: "free",
      endsOn: "free",
    },
    g7SightSing: SIGHT_SING_78,
    g8SightSing: SIGHT_SING_78,
    // Initial Grade echo: a single-bar tonic-mediant phrase, the simplest possible.
    initEcho: { keys: ["C"], mode: "major", range: { above: 2, below: 0 }, bars: 1, beatsPerBar: 4, rhythmPalette: [[1, 1, 1, 1], [2, 1, 1]], maxLeap: 2, startsOn: ["tonic", "mediant"], endsOn: "free" },
  };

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

  function pick(rng, arr) { return rng.pick(arr); }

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

  // --- Musical constants ---------------------------------------------------

  const MIDI = {
    C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
    C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71,
    C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, B5: 83,
  };
  const O = global.MTT.objectives;

  function Q(id, title, strand, taskKind, difficulty, generator) {
    return O.wrap(O.define(id, title, strand, taskKind, difficulty), generator);
  }

  function QM(generators, select) {
    return O.mix(generators, select);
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

  // --- Rhythm (note-value) helpers ----------------------------------------
  // Durations are in beats (1 = crotchet, 0.5 = quaver, 1.5 = dotted
  // crotchet, 2 = minim). Used anywhere a phrase needs real mixed note
  // values instead of an isochronous pulse.

  const BEAT_NAMES = { 0.5: "quaver", 1: "crotchet", 1.5: "dotted crotchet", 2: "minim" };

  function patternGlyphs(pattern) {
    return pattern.map((beats) => global.MTT.notation.glyph(BEAT_NAMES[beats])).join(" ");
  }

  function patternLabel(signature, pattern) {
    return `<b>${signature}</b>: ${patternGlyphs(pattern)}`;
  }

  // One-bar rhythm patterns (beats sum to the time signature) for the Grade 4+
  // clap-back and metre tasks, played on a single repeated pitch since a
  // clapped rhythm carries no pitch information.
  const CLAP_RHYTHM_PATTERNS = {
    2: [[1, 1], [0.5, 0.5, 1], [1, 0.5, 0.5], [1.5, 0.5]],
    3: [[1, 1, 1], [2, 1], [1, 2], [0.5, 0.5, 1, 1], [1.5, 0.5, 1]],
    4: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 1, 1], [2, 0.5, 0.5, 1]],
  };
  const CLAP_RHYTHM_PATTERNS_68 = [
    [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
    [1, 0.5, 1, 0.5],
    [1.5, 0.5, 0.5, 0.5],
    [0.5, 1, 1.5],
  ];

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

  // Grades 4-6 sight-sing phrases are generated (see MELODY_SPECS.g4SightSing
  // /g5SightSing/g6SightSing) rather than drawn from a fixed bank.

  // =========================================================================
  // Grade 1 generators
  // =========================================================================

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

  // Test 1C: Spot where the pitch change is (beginning or end).
  // Play a phrase, then its one-note variant, each with its own rhythm.
  function playChangePair(orig, mod, beatSec) {
    const totalMs = orig.durations.reduce(function (s, d) { return s + d; }, 0) * beatSec * 1000;
    return function () {
      const a = audio();
      a.sequenceRhythm(orig.notes, orig.durations, beatSec);
      later(function () { a.sequenceRhythm(mod.notes, mod.durations, beatSec); }, totalMs + 700);
    };
  }

  // Spot-where-the-change-is (exam-board 1C/3C): a generated phrase is played, then
  // repeated with one note altered near the beginning or the end.
  function spotChangeQuestion(rng, specKey) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS[specKey]);
    const c = auralGen().generateChange(rng, m, { allowRhythm: false });
    const dirWord = c.direction === "up" ? "higher" : "lower";
    return {
      prompt: `Listen to this phrase played <strong>twice</strong>. One note is <strong>different</strong> the second time. Where is the change?`,
      audio: playChangePair(c.original, c.modified, 0.5),
      choices: choices(rng, "At the " + c.position, ["At the beginning", "At the end"], 2),
      answer: "At the " + c.position,
      explanation: `The change was <b>near the ${c.position}</b>. Compare the ${c.position === "beginning" ? "opening" : "closing"} notes of each playing — the second time one note was a step ${dirWord}.`,
    };
  }
  function g1SpotChangeQuestion(rng) { return spotChangeQuestion(rng, "g1Change"); }

  // Test 1D: Identify dynamics (loud / quiet).
  function g1DynamicsQuestion(rng) {
    if (rng.bool()) {
      // Crescendo (getting louder) vs diminuendo (getting quieter): use same melody,
      // first softly then loudly (or vice versa), ask which direction.
      const isGrow = rng.bool();
      const notes = [MIDI.C4, MIDI.D4, MIDI.E4, MIDI.F4, MIDI.G4, MIDI.A4, MIDI.G4, MIDI.E4];
      const lo = 0.22, hi = 1.0;
      const ramp = notes.map(function (_, i) {
        const frac = i / (notes.length - 1);
        return isGrow ? lo + (hi - lo) * frac : hi - (hi - lo) * frac;
      });
      const ans = isGrow ? "Getting louder (crescendo)" : "Getting quieter (diminuendo)";
      return {
        prompt: `Listen — does this music get <strong>louder</strong> or <strong>quieter</strong>?`,
        audio: function () { audio().sequence(notes, 0.42, 0.4, ramp); },
        choices: choices(rng, ans, ["Getting louder (crescendo)", "Getting quieter (diminuendo)"], 2),
        answer: ans,
        explanation: `That was a <b>${isGrow ? "crescendo" : "diminuendo"}</b> — the volume changed <em>gradually</em> across the phrase, note by note (marked ${isGrow ? "<em>cresc.</em> or a widening hairpin &lt;" : "<em>dim.</em>/<em>decresc.</em> or a narrowing hairpin &gt;"} in the score), not as a sudden step between two levels.`,
      };
    }
    return loudQuietQuestion(rng);
  }

  function loudQuietQuestion(rng) {
    const isLoud = rng.bool();
    const notes = [MIDI.C4, MIDI.E4, MIDI.G4, MIDI.E4];
    const ans = isLoud ? "Loud (forte)" : "Quiet (piano)";
    return {
      prompt: `Listen — is this music <strong>loud</strong> or <strong>quiet</strong>?`,
      audio: function () { audio().sequenceAt(notes, isLoud ? 0.75 : 0.12, 0.5, 0.45); },
      choices: choices(rng, ans, ["Loud (forte)", "Quiet (piano)"], 2),
      answer: ans,
      explanation: isLoud
        ? `That was <b>forte</b> (f) — loud. The marking <em>f</em> appears at the start of a loud passage.`
        : `That was <b>piano</b> (p) — quiet. The marking <em>p</em> appears at the start of a quiet passage.`,
    };
  }

  // Test 1D (alt): Identify articulation (smooth vs detached).
  function g1ArticulationQuestion(rng) {
    const isLegato = rng.bool();
    const notes = [MIDI.C4, MIDI.D4, MIDI.E4, MIDI.F4, MIDI.G4];
    const ans = isLegato ? "Smooth (legato)" : "Detached (staccato)";
    return {
      prompt: `Listen — are these notes played <strong>smoothly</strong> or <strong>detached</strong>?`,
      audio: function () { audio().sequence(notes, 0.5, isLegato ? 0.55 : 0.08); },
      choices: choices(rng, ans, ["Smooth (legato)", "Detached (staccato)"], 2),
      answer: ans,
      explanation: isLegato
        ? `That was <b>legato</b> — the notes are connected smoothly, flowing into each other. A slur mark (a curved line over the notes) tells a player to do this.`
        : `That was <b>staccato</b> — the notes are clipped short and separated. Dots above or below the noteheads signal staccato in the score.`,
    };
  }

  // Test 1B: Echo a short melody (Grade 1 - 3 notes, C major, C4-E4).
  // Phrase plays once, then the mic opens automatically for an immediate response.
  //
  // Multi-phrase echo generator: presents PHRASE_COUNT distinct phrases in
  // sequence, matching the real exam-board exam format where the examiner plays
  // three different phrases and the candidate sings each one back immediately.
  // ui/quiz/multi-echo.js renders these one at a time (mic task type "multiEcho").
  const ECHO_PHRASE_COUNT = 3;
  function multiEchoMelodyQuestion(rng, specKey, copy) {
    const beatSec = 0.55;
    const phrases = [];
    const phraseCount = copy.phraseCount || ECHO_PHRASE_COUNT;
    for (let i = 0; i < phraseCount; i++) {
      // Each melody is generated from the shared RNG so the sequence is
      // deterministic for the same seed.
      const m = auralGen().generateMelody(rng, MELODY_SPECS[specKey]);
      const useFlats = melodyUsesFlats(m);
      const spelled = spellMelody(m);
      // Capture m by value in the IIFE so each audioFn closes over its own notes.
      phrases.push((function (notes, durations, uf) {
        return {
          targets: makeSequenceTargets(notes, uf, spelled),
          durations: durations,
          durationBeats: durations.reduce(function (sum, duration) { return sum + duration; }, 0),
          audioFn: function () { audio().sequenceRhythm(notes, durations, beatSec); },
          autoPlayAndRespondMs: echoRespondMs(durations, beatSec),
          useFlats: uf,
          revealStaffHtml: sequenceStaff(spelled),
        };
      })(m.notes, m.durations, useFlats));
    }
    return {
      prompt: copy.prompt,
      // No top-level audio: each phrase plays within its own mic panel.
      micTask: {
        type: "multiEcho",
        phrases: phrases,
      },
      choices: copy.choices || ["I sang all three phrases", "I couldn't match some"],
      answer: (copy.choices || ["I sang all three phrases"])[0],
      explanation: copy.explanation,
    };
  }

  function g1EchoMelodyQuestion(rng) {
    return multiEchoMelodyQuestion(rng, "g1Echo", {
      prompt: `Listen to each short phrase, then <strong>sing it back immediately</strong>. Three phrases in turn — the notes stay hidden until you're done.`,
      explanation: `Grade 1 echo singing: the examiner plays three different short phrases and you sing each one back immediately after hearing it. Focus on the contour — whether each note goes up, stays the same, or goes down.`,
    });
  }

  // =========================================================================
  // Grade 2 generators
  // =========================================================================

  // Tests 2C and 3C: identify a pitch or rhythm change.
  function changeTypeQuestion(rng, specKey) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS[specKey]);
    const c = auralGen().generateChange(rng, m, { allowRhythm: true });
    const isPitch = c.kind === "pitch";
    const ans = isPitch ? "A pitch (note) change" : "A rhythm change";
    return {
      prompt: `Listen to this phrase played <strong>twice</strong>. One thing is <strong>different</strong> the second time — is it the <em>pitch</em> (which note) or the <em>rhythm</em> (how long)?`,
      audio: playChangePair(c.original, c.modified, 0.5),
      choices: choices(rng, ans, ["A pitch (note) change", "A rhythm change"], 2),
      answer: ans,
      explanation: isPitch
        ? `The change was in the <b>pitch</b> — near the ${c.position}, one note moved a step ${c.direction === "up" ? "higher" : "lower"} the second time. Listen for whether any note sounds higher or lower, not shorter or longer.`
        : `The change was in the <b>rhythm</b> — near the ${c.position}, one note became ${c.longer ? "longer" : "shorter"} the second time. Listen for whether a note is held longer or cut shorter, not whether it's higher or lower.`,
    };
  }
  function g2ChangeTypeQuestion(rng) { return changeTypeQuestion(rng, "g1Change"); }
  function g3ChangeTypeQuestion(rng) { return changeTypeQuestion(rng, "g3Change"); }

  // Tempo question: is the piece speeding up, slowing down, or staying the same?
  function g2TempoQuestion(rng) {
    const options = [
      { type: "accelerando", label: "Getting faster", play: function () {
        const notes = [MIDI.C4, MIDI.D4, MIDI.E4, MIDI.F4, MIDI.G4, MIDI.A4];
        // Play at slow step then faster step to simulate accel.
        audio().sequence(notes.slice(0, 3), 0.7, 0.65);
        later(function () { audio().sequence(notes.slice(3), 0.3, 0.28); }, 3 * 700 + 400);
      }},
      { type: "ritardando", label: "Getting slower", play: function () {
        const notes = [MIDI.C4, MIDI.D4, MIDI.E4, MIDI.F4, MIDI.G4, MIDI.A4];
        audio().sequence(notes.slice(0, 3), 0.3, 0.28);
        later(function () { audio().sequence(notes.slice(3), 0.7, 0.65); }, 3 * 300 + 400);
      }},
      { type: "steady", label: "Staying the same", play: function () {
        audio().sequence([MIDI.C4, MIDI.D4, MIDI.E4, MIDI.F4, MIDI.G4, MIDI.A4], 0.45, 0.42);
      }},
    ];
    const opt = pick(rng, options);
    return {
      prompt: `Listen — is the <strong>tempo</strong> (speed) getting faster, slower, or staying the same?`,
      audio: opt.play,
      choices: choices(rng, opt.label, ["Getting faster", "Getting slower", "Staying the same"], 3),
      answer: opt.label,
      explanation: {
        accelerando: `That was an <b>accelerando</b> (accel.) — the music was gradually speeding up.`,
        ritardando: `That was a <b>ritardando</b> (rit.) — the music was gradually slowing down.`,
        steady: `The tempo stayed <b>steady</b> throughout — no acceleration or slowing down.`,
      }[opt.type],
    };
  }

  // Grade 2 echo melody: major only (tonic-to-dominant); minor enters at 3B.
  function g2EchoMelodyQuestion(rng) {
    return multiEchoMelodyQuestion(rng, "g2Echo", {
      prompt: `Listen to each major-key phrase, then <strong>sing it back immediately</strong>. Three phrases in turn — notes hidden until you're done.`,
      explanation: `Grade 2 echo singing: three short major-key phrases, each spanning up to a 5th from tonic to dominant. Fix the tonic in your ear first, then follow the shape up and down from it.`,
    });
  }

  // Grade 3 echo melody: major or minor, range within an octave.
  function g3EchoMelodyQuestion(rng) {
    return multiEchoMelodyQuestion(rng, "g3Echo", {
      prompt: `Listen to each phrase (it may be major or minor), then <strong>sing it back immediately</strong>. Three phrases in turn — notes hidden until you're done.`,
      explanation: `Grade 3 echo singing: three phrases within a single octave, major or minor. Mostly stepwise motion with the occasional leap of a 3rd — hum the shape internally before you sing.`,
    });
  }

  // =========================================================================
  // Grade 3 generators
  // =========================================================================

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

  // Test 3D: Major or minor?
  function g3TonalityQuestion(rng) {
    const isMajor = rng.bool();
    const root = MIDI.C4;
    const steps = global.MTT.music.scaleOffsets(isMajor ? "major" : "naturalMinor");
    const scale = steps.slice(0, 5).map((s) => root + s);
    const ans = isMajor ? "Major" : "Minor";
    return {
      prompt: `Listen to this short passage. Is it in a <strong>major</strong> or <strong>minor</strong> key?`,
      audio: function () { audio().sequence(scale, 0.45, 0.42); },
      choices: choices(rng, ans, ["Major", "Minor"], 2),
      answer: ans,
      explanation: isMajor
        ? `That was <b>major</b> — it uses a major scale. Major keys tend to sound bright, confident, and stable. The key note and the 3rd above it (a <em>major</em> 3rd) are the clearest signal.`
        : `That was <b>minor</b> — it uses a minor scale. The lowered 3rd (a semitone closer to the root than in major) gives the characteristic darker sound.`,
    };
  }

  // =========================================================================
  // Grade 4 generators
  // =========================================================================

  // Test 4A/5A: sing back a melody from memory. The melody is played twice, then
  // the singer reproduces it with no printed score. Octave range, major or minor
  // up to 3 sharps/flats, sung register kept within roughly A3-E5.
  const MODE_LABEL = { major: "major", minor: "minor" };
  function memorySingQuestion(rng, gradeLabel) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS.memory);
    const beatSec = 0.5;
    const onePlayMs = m.durations.reduce(function (s, d) { return s + d; }, 0) * beatSec * 1000;
    const gapMs = 900;
    // The mic opens after BOTH playings finish.
    const autoPlayAndRespondMs = Math.round(onePlayMs + gapMs + onePlayMs + 350);
    const useFlats = melodyUsesFlats(m);
    const spelled = spellMelody(m);
    return {
      prompt: `Listen to this ${MODE_LABEL[m.mode]}-key melody, played <strong>twice</strong>. Then <strong>sing it back from memory</strong> - there is no score to read.`,
      audio: function () {
        const a = audio();
        a.sequenceRhythm(m.notes, m.durations, beatSec);
        later(function () { a.sequenceRhythm(m.notes, m.durations, beatSec); }, onePlayMs + gapMs);
      },
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(m.notes, useFlats, spelled),
        durations: m.durations,
        autoPlayAndRespondMs: autoPlayAndRespondMs,
        revealStaffHtml: sequenceStaff(spelled),
      },
      choices: ["I sang it back", "I couldn't manage it"],
      answer: "I sang it back",
      explanation: `${gradeLabel} memory singing: a melody spanning up to an octave, major or minor (up to 3 sharps or flats), played twice. Hold the overall shape and the tonic in your head during the gap, then reproduce it - the two hearings are your only reference.`,
    };
  }
  function g4MemorySingQuestion(rng) { return memorySingQuestion(rng, "Grade 4"); }
  function g5MemorySingQuestion(rng) { return memorySingQuestion(rng, "Grade 5"); }

  // Test 4B: Sight-sing a 5-note phrase from a printed score.
  // Only tonic is played (for pitch reference). Student reads and sings in sequence.
  function g4SightSingQuestion(rng) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS.g4SightSing);
    const useFlats = melodyUsesFlats(m);
    const spelled = spellMelody(m);
    return {
      prompt: `Listen to the tonic of <b>${m.key} major</b>, then <strong>sing each note</strong> shown in order. Start when you\'re ready.${sequenceStaff(spelled)}`,
      audio: function () { audio().note(m.tonicMidi, 1.2); },
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(m.notes, useFlats, spelled),
      },
      choices: ["I sang the phrase", "I couldn't manage it"],
      answer: "I sang the phrase",
      explanation: `Grade 4 sight-singing: 5 notes in C, F, or G major, starting and ending on the tonic and staying within a 3rd of it. Steps and small skips only — work out each note\'s position relative to the tonic you heard.`,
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

  // =========================================================================
  // Grade 5 generators
  // =========================================================================

  // Test 5C in the exam asks for style and period, but a handful of notes can't
  // honestly pin down a historical period. Rather than fabricate excerpts of
  // named works, this drill asks which *description* matches the audible texture
  // and devices. Each option plays a genuine textbook device and the answer
  // describes what that device sounds like - no period label is claimed over an
  // invented tune. The explanation names the associated era as context, always
  // caveated that a few notes cannot identify a period on their own.
  function styleDescriptionQuestion(rng) {
    const devices = [
      {
        desc: "A melody decorated with a <b>turn</b> ornament, each little figure a step lower than the last (a descending <b>sequence</b>), at a strict, even tempo",
        audio: function () { audio().sequence([76, 77, 76, 74, 76, 74, 76, 74, 72, 74, 72, 74, 72, 71, 72], 0.22, 0.2); },
        era: "the ornamented, sequential writing common in Baroque music",
      },
      {
        desc: "A tune over a broken-chord <b>Alberti bass</b> (a low-high-middle-high accompaniment figure) moving through a clear cadence",
        audio: function () { audio().sequence([60, 67, 64, 67, 65, 72, 69, 72, 67, 74, 71, 74, 60, 67, 64, 67], 0.22, 0.2); },
        era: "the Alberti-bass accompaniment common in Classical-era music",
      },
      {
        desc: "A flowing melody with a <b>chromatic</b> passing note, stretching and relaxing the tempo (<b>rubato</b>) under a broad dynamic swell",
        audio: function () {
          audio().sequenceRhythm(
            [60, 64, 67, 72, 71, 69, 66, 67, 64, 62, 60],
            [1.5, 0.5, 1, 2, 0.5, 1.5, 0.5, 1, 1, 1, 2],
            0.5,
            [0.3, 0.45, 0.65, 1.0, 0.85, 0.6, 0.5, 0.45, 0.5, 0.6, 0.35]
          );
        },
        era: "the chromatic, rubato-driven melody common in Romantic music",
      },
      {
        desc: "A scale of equal <b>whole-tone</b> steps (no semitones at all), played with deliberately irregular note-lengths and accents",
        audio: function () {
          audio().sequenceRhythm(
            [60, 62, 64, 66, 68, 70, 72, 70, 66, 62, 60],
            [0.5, 0.5, 0.5, 0.75, 0.25, 1, 0.75, 0.25, 0.5, 1, 1.5],
            0.45,
            [0.5, 0.4, 0.5, 0.4, 0.9, 0.5, 0.6, 0.9, 0.5, 0.4, 0.6]
          );
        },
        era: "the whole-tone colour explored by early-twentieth-century composers",
      },
    ];
    const d = pick(rng, devices);
    return {
      prompt: `Listen to this short passage. Which <strong>description</strong> best matches what you hear?`,
      audio: d.audio,
      choices: choices(rng, d.desc, devices.map((x) => x.desc), 4),
      answer: d.desc,
      explanation: `You heard ${d.desc.charAt(0).toLowerCase() + d.desc.slice(1)}. That kind of writing is associated with ${d.era}, but describing the texture is what trains your ear - a few notes can't identify a period on their own, so listen to full repertoire to hear how the eras really sound.`,
    };
  }

  // Grade 5 sight-singing: 6-note phrase, wider range (5th above, 4th below),
  // begins/ends on the tonic; the only leap it may contain is the rising
  // dominant-to-tonic 4th.
  function g5SightSingQuestion(rng) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS.g5SightSing);
    const useFlats = melodyUsesFlats(m);
    const spelled = spellMelody(m);
    return {
      prompt: `Listen to the tonic of <b>${m.key} major</b>, then <strong>sing each note</strong> shown in order. Take a moment to look before starting.${sequenceStaff(spelled)}`,
      audio: function () { audio().note(m.tonicMidi, 1.2); },
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(m.notes, useFlats, spelled),
      },
      choices: ["I sang the phrase", "I couldn't manage it"],
      answer: "I sang the phrase",
      explanation: `Grade 5 sight-singing: 6 notes in C, F, G, D, or B♭ major, starting and ending on the tonic, range up to a 5th above and a 4th below it. The only leap allowed is the rising 4th from the dominant below up to the tonic — everything else moves by step.`,
    };
  }

  // =========================================================================
  // Grade 6-8 shared harmony helpers
  // =========================================================================
  // Grades 6-8 add cadences, chord progressions, modulation and two/three-part
  // textures. The two/three-part echo tasks stay in C major (a diatonic-scale
  // lookup below finds "a third below" for harmonizing a given line). Cadences,
  // chord progressions and modulation are transposed to a different major key
  // per question, so students don't only ever hear C major.

  function music() { return global.MTT.music; }

  // Semitone offset from C for each key the harmony tasks can appear in.
  const CHORD_KEYS = { C: 0, G: 7, F: 5, D: 2 };

  // Semitone offset from A3 (=57) for each supported minor key.  These are the
  // relative minors of the CHORD_KEYS major keys, so they share key signatures.
  const MINOR_CHORD_KEYS = { Am: 0, Em: 7, Dm: 5, Bm: 2 };
  // Human-readable names for display in prompts.
  const MINOR_KEY_NAMES = { Am: "A minor", Em: "E minor", Dm: "D minor", Bm: "B minor" };

  // Diatonic triads (root position) transposed to any of CHORD_KEYS by shifting
  // the C-major voicing wholesale — the voicing (spacing/register) stays fixed,
  // only the absolute pitch moves, which is all that matters for audio-only
  // (no notation) listening questions.
  function chordsForKey(key) {
    const shift = CHORD_KEYS[key];
    const t = (notes) => notes.map((m) => m + shift);
    return {
      I: t([MIDI.C4, MIDI.E4, MIDI.G4]),
      ii: t([MIDI.D4, MIDI.F4, MIDI.A4]),
      IV: t([65, MIDI.A4, 72]),
      V: t([MIDI.G4, MIDI.B4, MIDI.D5]),
      V7: t([MIDI.G4, MIDI.B4, MIDI.D5, MIDI.F5]),
      vi: t([MIDI.A4, MIDI.C5, MIDI.E5]),
    };
  }

  // exam-board chord-answer vocabulary: every naming (Roman numeral, technical name)
  // is accepted in the exam, so labels carry both.
  const CHORD_TECHNICAL = { I: "tonic", ii: "supertonic", IV: "subdominant", V: "dominant", V7: "dominant 7th", vi: "submediant" };
  function chordNameLabel(roman) {
    return `${roman} (${CHORD_TECHNICAL[roman]})`;
  }

  // The Grade 8 chord vocabulary adds inversions, labelled a (root
  // position), b (first inversion, 3rd in the bass) and c (second inversion,
  // 5th in the bass). Only I and V are tested in all three positions; ii adds
  // first inversion; IV, V7 and vi stay root position only.
  const G8_CHORD_POSITIONS = { I: ["a", "b", "c"], ii: ["a", "b"], IV: ["a"], V: ["a", "b", "c"], V7: ["a"], vi: ["a"] };
  const POSITION_NAME = { a: "root position", b: "first inversion", c: "second inversion" };

  // Build a chord inversion by rotating a root-position voicing: each
  // rotation moves the lowest note up an octave, so the bass becomes the
  // 3rd (b), then the 5th (c), then the 7th for a 7th chord.
  function chordAtPosition(chordsBase, roman, position) {
    const idx = ["a", "b", "c", "d"].indexOf(position);
    let notes = chordsBase[roman].slice();
    for (let i = 0; i < idx; i++) notes = notes.slice(1).concat([notes[0] + 12]);
    return notes;
  }

  function positionedChordLabel(roman, position) {
    return `${roman}${position} (${CHORD_TECHNICAL[roman]}, ${POSITION_NAME[position]})`;
  }

  function cadencesForKey(chords) {
    return [
      { type: "perfect", label: "Perfect cadence (V-I)", romans: ["V", "I"], chords: [chords.V, chords.I],
        explanation: `A <b>perfect cadence</b> (V-I) — the dominant resolving to the tonic. It's the strongest, most final-sounding close in tonal music.` },
      { type: "imperfect", label: "Imperfect cadence (ending on V)", romans: ["I", "V"], chords: [chords.I, chords.V],
        explanation: `An <b>imperfect cadence</b> (ending on V) — it sounds unfinished, like a question rather than an answer.` },
      { type: "interrupted", label: "Interrupted cadence (V-vi)", romans: ["V", "vi"], chords: [chords.V, chords.vi],
        explanation: `An <b>interrupted cadence</b> (V-vi) — the ear expects the tonic after V, but gets vi instead. A "surprise" resolution.` },
      { type: "plagal", label: "Plagal cadence (IV-I)", romans: ["IV", "I"], chords: [chords.IV, chords.I],
        explanation: `A <b>plagal cadence</b> (IV-I) — sometimes called the "Amen" cadence from its use at the end of hymns.` },
    ];
  }

  // Minor-key voicings transposed from an A-minor base (A3=57). The V chord
  // uses the raised leading note from harmonic minor, making it a major
  // dominant (E-G♯-B in A minor). VI is the major submediant used in the
  // minor-key interrupted cadence (V→VI rather than V→vi).
  function chordsForKeyMinor(key) {
    const shift = MINOR_CHORD_KEYS[key];
    const t = (notes) => notes.map((m) => m + shift);
    return {
      i:  t([MIDI.A3, MIDI.C4, MIDI.E4]),   // minor tonic
      iv: t([MIDI.D4, MIDI.F4, MIDI.A4]),   // minor subdominant
      V:  t([MIDI.E4, 68,      MIDI.B4]),   // major dominant (G♯ = harmonic minor)
      VI: t([MIDI.F4, MIDI.A4, MIDI.C5]),   // major submediant (for interrupted)
    };
  }

  function cadencesForKeyMinor(chords) {
    return [
      { type: "perfect", label: "Perfect cadence (V-i)",
        chords: [chords.V, chords.i],
        explanation: `A <b>perfect cadence</b> (V-i) — the major dominant (raised 7th from harmonic minor) resolving to the minor tonic. The strongest, most final close in a minor key.` },
      { type: "imperfect", label: "Imperfect cadence (ending on V)",
        chords: [chords.i, chords.V],
        explanation: `An <b>imperfect cadence</b> (ending on V) — it sounds unfinished, like a question, in minor as in major.` },
      { type: "interrupted", label: "Interrupted cadence (V-VI)",
        chords: [chords.V, chords.VI],
        explanation: `An <b>interrupted cadence</b> (V-VI) — in a minor key V moves to the major submediant (VI) instead of the expected tonic: a sudden bright, surprising sound.` },
      { type: "plagal", label: "Plagal cadence (iv-i)",
        chords: [chords.iv, chords.i],
        explanation: `A <b>plagal cadence</b> (iv-i) — the minor subdominant resolving to the minor tonic; the "Amen" cadence in its minor form.` },
    ];
  }

  // Play a cadence the way exam-board presents it: sound the key chord (the tonic)
  // first to establish the tonality, a short gap, then the cadence chords. Pass
  // keyChord to prepend it; omit for a bare cadence.
  function playCadence(chordPair, keyChord) {
    return function () {
      const a = audio();
      let t = 0;
      if (keyChord) { a.chord(keyChord, 0.85); t = 1250; }
      later(function () { a.chord(chordPair[0], 0.9); }, t);
      later(function () { a.chord(chordPair[1], 1.1); }, t + 950);
    };
  }

  // Shared cadence-ID generator: pick from the first `count` cadence types
  // (perfect/imperfect at Grade 6, +interrupted at 7, +plagal at 8), in a
  // randomly-chosen key — major or minor — so students hear cadences in both
  // modes, as required by the exam-board Grade 6–7 syllabus. At Grade 8 (count 4)
  // the major-key cadence chords may appear in inversion, per the official
  // chord vocabulary — the cadence label to identify doesn't change, but
  // recognising it now has to survive an inverted bass.
  function auralCadenceQuestion(rng, count) {
    const minor = rng.bool();
    let tonicChord, keyLabel, pool, majorChords;
    if (minor) {
      const key = pick(rng, Object.keys(MINOR_CHORD_KEYS));
      const chords = chordsForKeyMinor(key);
      tonicChord = chords.i;
      keyLabel = MINOR_KEY_NAMES[key];
      pool = cadencesForKeyMinor(chords).slice(0, count);
    } else {
      const key = pick(rng, Object.keys(CHORD_KEYS));
      majorChords = chordsForKey(key);
      tonicChord = majorChords.I;
      keyLabel = `${key} major`;
      pool = cadencesForKey(majorChords).slice(0, count);
    }
    let c = pick(rng, pool);
    if (!minor && count === 4) {
      c = Object.assign({}, c, {
        chords: c.romans.map((r) => chordAtPosition(majorChords, r, pick(rng, G8_CHORD_POSITIONS[r]))),
      });
    }
    return {
      prompt: `Listen: the key chord of <b>${keyLabel}</b> sounds first, then a two-chord cadence. Which cadence is it?`,
      audio: playCadence(c.chords, tonicChord),
      choices: choices(rng, c.label, pool.map((x) => x.label), count),
      answer: c.label,
      explanation: c.explanation,
    };
  }

  function playChordSequence(chordSeq, keyChord) {
    return function () {
      const a = audio();
      let t0 = 0;
      if (keyChord) { a.chord(keyChord, 0.85); t0 = 1250; }
      chordSeq.forEach(function (ch, i) { later(function () { a.chord(ch, 1.0); }, t0 + i * 950); });
    };
  }

  // exam-board 7C(ii): a cadence is played, then the candidate names the TWO chords
  // that formed it. The chord pool is the official Grade 7 set (tonic,
  // subdominant, dominant, dominant 7th, submediant), all root position; the
  // two-chord pairs are genuine cadential progressions rather than the generic
  // I-IV-V strings the old chord-progression question used.
  const G7_CADENCE_PAIRS = [
    { pair: ["V", "I"], gloss: "a perfect cadence" },
    { pair: ["V7", "I"], gloss: "a perfect cadence with a dominant 7th" },
    { pair: ["I", "V"], gloss: "an imperfect cadence" },
    { pair: ["IV", "V"], gloss: "an imperfect cadence approached from the subdominant" },
    { pair: ["V", "vi"], gloss: "an interrupted cadence" },
  ];
  function pairLabel(pair) {
    return `${chordNameLabel(pair[0])} - ${chordNameLabel(pair[1])}`;
  }
  function g7ChordCadenceQuestion(rng) {
    const key = pick(rng, Object.keys(CHORD_KEYS));
    const chords = chordsForKey(key);
    const chosen = pick(rng, G7_CADENCE_PAIRS);
    const distractors = G7_CADENCE_PAIRS.filter((p) => p !== chosen).map((p) => pairLabel(p.pair));
    const ans = pairLabel(chosen.pair);
    return {
      prompt: `Listen: the key chord of <b>${key} major</b> sounds first, then a cadence. Which two chords formed the cadence, in order?`,
      audio: playCadence([chords[chosen.pair[0]], chords[chosen.pair[1]]], chords.I),
      choices: choices(rng, ans, distractors, 4),
      answer: ans,
      explanation: `That was <b>${ans}</b> - ${chosen.gloss}. In the exam you may answer with the Roman numerals (${chosen.pair[0]}-${chosen.pair[1]}), the technical names (${CHORD_TECHNICAL[chosen.pair[0]]}, ${CHORD_TECHNICAL[chosen.pair[1]]}), or the letter-name chords - all three are accepted.`,
    };
  }

  // The note that signals each modulation is always the same *scale-degree*
  // relative to the starting key: a raised 4th announces the dominant's
  // leading note, a lowered 7th (the flat 7th of the home key, which is the 4th
  // of the new key) announces the subdominant, and a raised 5th announces the
  // relative minor's leading note — true in any key.
  //
  // Each stimulus establishes the home key with a tonic arpeggio, then pivots
  // into a genuine cadence in the destination key (not just a scale run that
  // happens to contain the accidental), so the signal note is heard as a
  // chord tone resolving home, the way it would in real modulating music.
  const majorTriad = (root) => [root, root + 4, root + 7];
  const minorTriad = (root) => [root, root + 3, root + 7];
  const dominantSeventh = (root) => [root, root + 4, root + 7, root + 10];

  function modulationsForKey(key) {
    const shift = CHORD_KEYS[key];
    const t = (notes) => notes.map((m) => m + shift);
    const M = music();
    const sc = M.scale(key, "major");
    const alter = (n, delta) => M.spelled(n.letter, n.accidental + delta, n.octave);
    const dominantNote = M.spelledName(alter(sc[3], 1));
    const subdominantNote = M.spelledName(alter(sc[6], -1));
    const relativeMinorNote = M.spelledName(alter(sc[4], 1));
    const relativeMinorName = M.relativeMinorOf(key);
    const home = MIDI.C4 + shift;
    const establish = t([MIDI.C4, MIDI.E4, MIDI.G4, MIDI.C5]);
    const dominantRoot = home + 7;
    const subdominantRoot = home + 5;
    const relativeMinorRoot = home - 3;
    return [
      { label: "Modulates to the dominant", accidentalNote: dominantNote, play: function () {
        const a = audio();
        a.sequence(establish, 0.42, 0.4);
        later(function () { a.chord(majorTriad(dominantRoot + 7), 0.9); }, 1900);
        later(function () { a.chord(majorTriad(dominantRoot), 1.1); }, 2850);
      } },
      { label: "Modulates to the subdominant", accidentalNote: subdominantNote, play: function () {
        const a = audio();
        a.sequence(establish, 0.42, 0.4);
        later(function () { a.chord(dominantSeventh(home), 0.9); }, 1900);
        later(function () { a.chord(majorTriad(subdominantRoot), 1.1); }, 2850);
      } },
      { label: "Modulates to the relative minor", accidentalNote: `${relativeMinorNote} (leading note of ${relativeMinorName} minor)`, play: function () {
        const a = audio();
        a.sequence(establish, 0.42, 0.4);
        later(function () { a.chord(majorTriad(relativeMinorRoot + 7), 0.9); }, 1900);
        later(function () { a.chord(minorTriad(relativeMinorRoot), 1.1); }, 2850);
      } },
    ];
  }

  function modulationQuestion(rng) {
    const key = pick(rng, Object.keys(CHORD_KEYS));
    const pool = modulationsForKey(key);
    const m = pick(rng, pool);
    return {
      prompt: `Listen — this passage starts in <b>${key} major</b>, then <strong>modulates</strong> (changes key). Where does it move to?`,
      audio: m.play,
      choices: choices(rng, m.label, pool.map((x) => x.label), 3),
      answer: m.label,
      explanation: `${m.label} — listen for <b>${m.accidentalNote}</b>, the note that signals the new key has arrived. Modulation to the dominant, subdominant, or relative minor are the three most common moves from a major key.`,
    };
  }

  // exam-board 8C: a passage that *starts in a minor key* and modulates to the
  // relative major, the dominant (minor) or the subdominant (minor). Each move
  // is a perfect cadence in the new key, so the cadence's leading note is the
  // tell: none for the relative major (it shares the key signature), the raised
  // 4th of the home key for the dominant, and the raised 3rd of the home tonic
  // (which turns into a dominant 7th) for the subdominant. Signals are spelled
  // per key because MIDI alone cannot tell E♯ from F.
  const MINOR_START_KEYS = [
    { minor: "A minor", tonic: 57, relative: "C major", dominant: "E minor", subdominant: "D minor", dominantSignal: "D♯", subdominantSignal: "C♯" },
    { minor: "E minor", tonic: 64, relative: "G major", dominant: "B minor", subdominant: "A minor", dominantSignal: "A♯", subdominantSignal: "G♯" },
    { minor: "B minor", tonic: 59, relative: "D major", dominant: "F♯ minor", subdominant: "E minor", dominantSignal: "E♯", subdominantSignal: "D♯" },
    { minor: "D minor", tonic: 62, relative: "F major", dominant: "A minor", subdominant: "G minor", dominantSignal: "G♯", subdominantSignal: "F♯" },
    { minor: "G minor", tonic: 55, relative: "B♭ major", dominant: "D minor", subdominant: "C minor", dominantSignal: "C♯", subdominantSignal: "B♮" },
  ];
  function minorModulationQuestion(rng) {
    const k = pick(rng, MINOR_START_KEYS);
    const t = k.tonic;
    const moves = [
      { label: "Modulates to the relative major", chords: [majorTriad(t + 10), majorTriad(t + 3)],
        explanation: `Modulates to the <b>relative major</b> (${k.relative}), the minor's brighter partner a minor 3rd above. It shares the key signature, so no new accidental appears: the music just turns from dark to bright as it settles onto the major chord.` },
      { label: "Modulates to the dominant", chords: [majorTriad(t + 2), minorTriad(t + 7)],
        explanation: `Modulates to the <b>dominant</b> (${k.dominant}). Listen for <b>${k.dominantSignal}</b>, the leading note of the new key and a sharpened 4th of ${k.minor}.` },
      { label: "Modulates to the subdominant", chords: [dominantSeventh(t), minorTriad(t + 5)],
        explanation: `Modulates to the <b>subdominant</b> (${k.subdominant}). The home tonic chord turns major with an added 7th: its <b>${k.subdominantSignal}</b> becomes the leading note of the new key, and the chord resolves like a dominant 7th onto ${k.subdominant}.` },
    ];
    const m = pick(rng, moves);
    const establish = [t, t + 3, t + 7, t + 12];
    const play = function () {
      const a = audio();
      a.sequence(establish, 0.32, 0.3);
      later(function () { a.chord(m.chords[0], 0.9); }, 1500);
      later(function () { a.chord(m.chords[1], 1.2); }, 2450);
    };
    return {
      prompt: `Listen — this passage starts in <b>${k.minor}</b>, then <strong>modulates</strong>. Where does it move to?`,
      audio: play,
      choices: rng.shuffle(moves.map((x) => x.label)),
      answer: m.label,
      explanation: m.explanation,
    };
  }

  // Spec for the generated multi-part material (Grade 6-8 two/three-part echo and
  // the texture question): a singable melodic line to which a real, independent
  // companion line is added by the counterpoint generator.
  const MULTI_PART_SPEC = { keys: ["C", "G", "D"], mode: "either", range: { above: 4, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: "tonic", endsOn: "free" };
  const MULTI_BEAT = 0.55;

  // Play several note-against-note lines together with a shared rhythm.
  function playParts(lines, durations) {
    return function () {
      const a = audio();
      lines.forEach(function (line) { a.sequenceRhythm(line, durations, MULTI_BEAT); });
    };
  }

  // Shared two-part echo generator: `voice` selects which line the student sings
  // back; the other plays as harmonic context. The two lines are generated as
  // real first-species counterpoint (consonant, independent contour, no parallel
  // perfect 5ths/octaves) rather than locked parallel thirds.
  function twoPartEchoQuestion(rng, voice, gradeLabel) {
    const m = auralGen().generateMelody(rng, MULTI_PART_SPEC);
    const bottom = auralGen().generateCompanion(rng, m, { direction: "below", maxRange: 12 });
    const target = voice === "top" ? m.notes : bottom;
    const which = voice === "top" ? "upper" : "lower";
    const useFlats = melodyUsesFlats(m);
    return {
      prompt: `Listen to this two-part phrase, then sing back <strong>just the ${which} line</strong>. Your line stays hidden until afterwards - isolate it by ear.`,
      audio: playParts([m.notes, bottom], m.durations),
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(target, useFlats),
        durations: m.durations,
        autoPlayAndRespondMs: echoRespondMs(m.durations, MULTI_BEAT),
        toleranceSemitones: gradeLabel === "Grade 7" ? SING_TOLERANCE_ADVANCED : undefined,
        revealStaffHtml: midiStaff(target, useFlats),
      },
      choices: ["I sang the " + which + " line", "I couldn't match it"],
      answer: "I sang the " + which + " line",
      explanation: `${gradeLabel} echo singing: two lines play together and you sing back only the <b>${which}</b> one, ignoring the other. Listen once through for the whole texture, then lock onto your line before it starts.`,
    };
  }

  function threePartEchoQuestion(rng) {
    const m = auralGen().generateMelody(rng, MULTI_PART_SPEC);
    const mid = auralGen().generateCompanion(rng, m, { direction: "below" });
    const bottom = auralGen().generateCompanion(rng, { notes: mid, key: m.key, mode: m.mode }, { direction: "below", maxRange: 12 });
    const useFlats = melodyUsesFlats(m);
    return {
      prompt: `Listen to this three-part phrase, then sing back <strong>just the lowest line</strong>. It stays hidden until afterwards - track it by ear.`,
      audio: playParts([m.notes, mid, bottom], m.durations),
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(bottom, useFlats),
        durations: m.durations,
        autoPlayAndRespondMs: echoRespondMs(m.durations, MULTI_BEAT),
        toleranceSemitones: SING_TOLERANCE_ADVANCED,
        revealStaffHtml: midiStaff(bottom, useFlats),
      },
      choices: ["I sang the lowest line", "I couldn't match it"],
      answer: "I sang the lowest line",
      explanation: `Grade 8 echo singing: three lines play together and you sing back only the <b>lowest</b> one. This is the hardest line to isolate — the ear naturally follows the top, so deliberately listen "underneath" the texture.`,
    };
  }

  // Texture question (Grade 6+): single line, melody+accompaniment, or two
  // independent moving lines. The "two independent lines" option now plays a
  // genuine counterpoint (independent contour), not parallel thirds.
  function textureQuestion(rng) {
    const m = auralGen().generateMelody(rng, MULTI_PART_SPEC);
    const companion = auralGen().generateCompanion(rng, m, { direction: "below" });
    const totalSec = m.durations.reduce(function (s, d) { return s + d; }, 0) * MULTI_BEAT;
    const drone = m.tonicMidi - 12;
    const options = [
      { type: "single", label: "A single melodic line", play: function () { audio().sequenceRhythm(m.notes, m.durations, MULTI_BEAT); } },
      { type: "accompanied", label: "A melody with a sustained accompaniment", play: function () {
        const a = audio();
        a.sequenceRhythm(m.notes, m.durations, MULTI_BEAT);
        a.note(drone, totalSec + 0.3);
      } },
      { type: "twoLines", label: "Two independent moving lines", play: playParts([m.notes, companion], m.durations) },
    ];
    const opt = pick(rng, options);
    return {
      prompt: `Listen to the <strong>texture</strong> — is it a single line, a melody with accompaniment, or two independent moving lines?`,
      audio: opt.play,
      choices: choices(rng, opt.label, options.map((x) => x.label), 3),
      answer: opt.label,
      explanation: `That was <b>${opt.label.toLowerCase()}</b>. Texture questions ask how many independent things are happening at once — a bare tune, a tune over a held accompaniment, or two lines moving independently against each other.`,
    };
  }

  // =========================================================================
  // Grade 6 generators
  // =========================================================================

  function g6CadenceQuestion(rng) { return auralCadenceQuestion(rng, 2); }

  function g6EchoTwoPartQuestion(rng) { return twoPartEchoQuestion(rng, "top", "Grade 6"); }

  const SOLO_TAKE_NOTE = "The other part stops when you start singing, so the mic hears only you; in the exam it plays along.";

  function g6SightSingQuestion(rng) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS.g6SightSing);
    const companion = auralGen().generateCompanion(rng, m, { direction: "below" });
    const beatSec = 0.6;
    const tonicDurSec = 1.2;
    const accompDelayMs = tonicDurSec * 1000 + 100;
    const notation = sightSingNotation(m);
    const useFlats = melodyUsesFlats(m);
    const keyLabel = keyModeLabel(m);
    return {
      prompt: `Choose treble or bass clef. Listen to the tonic of <b>${keyLabel}</b> and the accompaniment, then <strong>sing each note</strong> shown. ${SOLO_TAKE_NOTE}`,
      audio: function () {
        const a = audio();
        a.note(m.tonicMidi, tonicDurSec);
        later(function () { a.sequenceRhythm(companion, m.durations, beatSec); }, accompDelayMs);
      },
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(m.notes, useFlats, notation.notes),
        notation: notation,
      },
      choices: ["I sang the phrase", "I couldn't manage it"],
      answer: "I sang the phrase",
      explanation: `Grade 6 sight-singing: a phrase within an octave in a major or minor key with up to 3 sharps or flats. Unlike Grade 5, it does not have to begin or end on the tonic and is not limited to the dominant-to-tonic leap. The accompaniment supplies harmonic context while you hold the printed line.`,
    };
  }

  // =========================================================================
  // Grade 7 generators
  // =========================================================================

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
  function g7CadenceQuestion(rng) { return auralCadenceQuestion(rng, 3); }
  function g7ModulationQuestion(rng) { return modulationQuestion(rng); }
  function g7EchoTwoPartQuestion(rng) { return twoPartEchoQuestion(rng, "bottom", "Grade 7"); }

  // Grade 7 sight-singing: the learner sings the generated upper line while the
  // first-species companion below plays as the second part.
  function g7SightSingQuestion(rng) {
    const m = auralGen().generateMelody(rng, MELODY_SPECS.g7SightSing);
    const lower = auralGen().generateCompanion(rng, m, { direction: "below" });
    const beatSec = 0.6;
    const tonicDurSec = 1.2;
    const accompDelayMs = tonicDurSec * 1000 + 100;
    const notation = sightSingNotation(m);
    const useFlats = melodyUsesFlats(m);
    const keyLabel = keyModeLabel(m);
    return {
      prompt: `Choose treble or bass clef. Listen to the tonic of <b>${keyLabel}</b> and the lower part, then <strong>sing the upper part</strong> shown. ${SOLO_TAKE_NOTE}`,
      audio: function () {
        const a = audio();
        a.note(m.tonicMidi, tonicDurSec);
        later(function () { a.sequenceRhythm(lower, m.durations, beatSec); }, accompDelayMs);
      },
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(m.notes, useFlats, notation.notes),
        notation: notation,
        toleranceSemitones: SING_TOLERANCE_ADVANCED,
      },
      choices: ["I sang the phrase", "I couldn't manage it"],
      answer: "I sang the phrase",
      explanation: `Grade 7 sight-singing: you sing the upper part of a two-part phrase in a major or minor key with up to 4 sharps or flats while the lower part plays underneath. Hold your line steady even as the other part moves against it.`,
    };
  }

  // =========================================================================
  // Grade 8 generators
  // =========================================================================

  function g8CadenceQuestion(rng) { return auralCadenceQuestion(rng, 4); }

  // exam-board 8A(iii): name all three chords of a cadential progression (approach
  // chord + the two cadence chords), drawn from the Grade 8 vocabulary.
  const G8_CADENTIAL_PROGRESSIONS = [
    { seq: ["ii", "V", "I"], gloss: "a perfect cadence approached through the supertonic" },
    { seq: ["IV", "V", "I"], gloss: "a perfect cadence approached through the subdominant" },
    { seq: ["I", "IV", "V"], gloss: "ending on an imperfect cadence" },
    { seq: ["I", "ii", "V"], gloss: "ending on an imperfect cadence" },
    { seq: ["I", "V", "vi"], gloss: "ending on an interrupted cadence" },
  ];
  // Assign each chord in a progression a position from the Grade 8 vocabulary
  // (IV, V7 and vi only ever offer "a", so they stay in root position).
  function positionsFor(rng, seq) {
    return seq.map((r) => pick(rng, G8_CHORD_POSITIONS[r]));
  }
  function positionedProgressionLabel(seq, positions) {
    return seq.map((r, i) => positionedChordLabel(r, positions[i])).join(" - ");
  }
  function g8ChordProgressionQuestion(rng) {
    const key = pick(rng, Object.keys(CHORD_KEYS));
    const chords = chordsForKey(key);
    const chosen = pick(rng, G8_CADENTIAL_PROGRESSIONS);
    const positions = positionsFor(rng, chosen.seq);
    const ans = positionedProgressionLabel(chosen.seq, positions);
    const distractors = G8_CADENTIAL_PROGRESSIONS.filter((p) => p !== chosen)
      .map((p) => positionedProgressionLabel(p.seq, positionsFor(rng, p.seq)));
    const audioChords = chosen.seq.map((r, i) => chordAtPosition(chords, r, positions[i]));
    return {
      prompt: `Listen: the key chord of <b>${key} major</b> sounds first, then a three-chord progression ending with a cadence. Name the three chords in order, including each chord's position (root position, or first/second inversion).`,
      audio: playChordSequence(audioChords, chords.I),
      choices: choices(rng, ans, distractors, 4),
      answer: ans,
      explanation: `That was <b>${ans}</b> - ${chosen.gloss}. Follow the bass note of each chord: if it's the chord's root that's root position (a); the 3rd above the root is first inversion (b); the 5th above is second inversion (c). You may answer with Roman numeral + position letter (e.g. "Vb"), technical name + position (e.g. "dominant, first inversion"), or the letter-name chord + position - all are accepted.`,
    };
  }
  // exam-board 8C presents two passages, one starting major and one starting minor,
  // so Grade 8 mixes the major-start and minor-start modulation stimuli.
  function g8ModulationQuestion(rng) { return rng.bool() ? minorModulationQuestion(rng) : modulationQuestion(rng); }
  function g8EchoThreePartQuestion(rng) { return threePartEchoQuestion(rng); }

  // Grade 8 sight-singing: the learner sings the lower part while the upper
  // plays above. The sung (lower) line is the well-formed sight-singing melody
  // so it is stepwise and singable; the played upper line is a consonant
  // companion generated above it.
  function g8SightSingQuestion(rng) {
    const lower = auralGen().generateMelody(rng, MELODY_SPECS.g8SightSing);
    const upper = auralGen().generateCompanion(rng, lower, { direction: "above" });
    const beatSec = 0.6;
    const tonicDurSec = 1.2;
    const accompDelayMs = tonicDurSec * 1000 + 100;
    const notation = sightSingNotation(lower);
    const useFlats = melodyUsesFlats(lower);
    const keyLabel = keyModeLabel(lower);
    return {
      prompt: `Choose treble or bass clef. Listen to the tonic of <b>${keyLabel}</b> and the upper part, then <strong>sing the lower part</strong> shown. ${SOLO_TAKE_NOTE}`,
      audio: function () {
        const a = audio();
        a.note(lower.tonicMidi, tonicDurSec);
        later(function () { a.sequenceRhythm(upper, lower.durations, beatSec); }, accompDelayMs);
      },
      micTask: {
        type: "sequence",
        useFlats: useFlats,
        targets: makeSequenceTargets(lower.notes, useFlats, notation.notes),
        notation: notation,
        toleranceSemitones: SING_TOLERANCE_ADVANCED,
      },
      choices: ["I sang the phrase", "I couldn't manage it"],
      answer: "I sang the phrase",
      explanation: `Grade 8 sight-singing: you sing the lower part of a two-part phrase in a major or minor key with up to 4 sharps or flats while the upper part plays above. Trust your own line rather than following the part above it.`,
    };
  }

  // =========================================================================
  // Character, structure and describe-the-features (issue #6)
  // =========================================================================
  // These families are driven by controllable stimulus parameters, so what is
  // heard genuinely supports the answer: tempo maps to playback speed,
  // articulation to note length, mode to the generated scale, register to an
  // octave shift. The learner decodes the description from the sound rather
  // than from a label asserted over an arbitrary tune.

  const TEMPO_STEP = { slow: 0.62, moderate: 0.44, fast: 0.26 };
  const ARTIC_DUR = { legato: 1.05, detached: 0.55, staccato: 0.26 };
  const ARTIC_WORD = { legato: "smoothly connected (legato)", detached: "lightly detached", staccato: "crisply separated (staccato)" };
  const REGISTER_SHIFT = { low: -12, mid: 0, high: 12 };

  const CHARACTER_SPEC = { keys: ["C", "G", "F"], mode: "major", range: { above: 4, below: 2 }, bars: 2, beatsPerBar: 4, rhythmPalette: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" };

  // Each character is a point in {tempo, articulation, mode, register} space,
  // chosen so the four are mutually distinguishable by ear.
  const CHARACTERS = [
    { name: "march-like", tempo: "moderate", articulation: "detached", mode: "major", register: "mid",
      why: "a steady moderate tempo with firm, detached notes in a major key - the even tread of a march" },
    { name: "playful", tempo: "fast", articulation: "staccato", mode: "major", register: "high",
      why: "a quick tempo, light staccato notes and a high, bright register - skipping and impish" },
    { name: "songful", tempo: "moderate", articulation: "legato", mode: "major", register: "mid",
      why: "a flowing moderate tempo with smooth, connected notes in a warm major key - like a sung melody" },
    { name: "solemn", tempo: "slow", articulation: "legato", mode: "minor", register: "low",
      why: "a slow tempo, smoothly connected notes, a low register and a minor key - grave and weighty" },
  ];

  // Play a generated phrase at a named tempo/articulation/register so the
  // stimulus embodies the feature vector being asked about.
  function playFeatures(notes, tempo, articulation, register) {
    const step = TEMPO_STEP[tempo];
    const dur = step * ARTIC_DUR[articulation];
    const shift = REGISTER_SHIFT[register] || 0;
    const shifted = shift ? notes.map((n) => n + shift) : notes;
    return function () { audio().sequence(shifted, step, dur); };
  }

  // Grade 4+: "describe the character". The phrase is generated, then played
  // back with the tempo, articulation, register and mode of the chosen
  // character, so the word is earned by what is heard.
  function characterQuestion(rng) {
    const ch = pick(rng, CHARACTERS);
    const m = auralGen().generateMelody(rng, Object.assign({}, CHARACTER_SPEC, { mode: ch.mode }));
    return {
      prompt: `Listen to this short passage. Which word best describes its <strong>character</strong>?`,
      audio: playFeatures(m.notes, ch.tempo, ch.articulation, ch.register),
      choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4),
      answer: ch.name,
      explanation: `That was <b>${ch.name}</b>: ${ch.why}. Character comes from the combination of tempo, articulation, register and mode - describe the whole effect, not just one feature.`,
    };
  }

  // Grade 6+: micro-form structure. Two contrasting phrases (A in mid register,
  // B an octave lower) are assembled into AB, ABA or AABA and the learner names
  // the form - i.e. hears whether and how the opening returns.
  const STRUCTURE_A_SPEC = { keys: ["C", "G", "F"], mode: "major", range: { above: 4, below: 0 }, bars: 1, beatsPerBar: 4, rhythmPalette: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" };
  const STRUCTURE_B_SPEC = { range: { above: 4, below: 0 }, bars: 1, beatsPerBar: 4, rhythmPalette: [[1, 1, 1, 1], [1, 2, 1], [0.5, 0.5, 1, 1, 1]], maxLeap: 2, startsOn: "dominant", endsOn: "free" };
  const STRUCTURE_FORMS = [
    { name: "AB (binary)", seq: ["A", "B"], gloss: "two different phrases one after the other, with no return - <b>binary</b> form", returned: false },
    { name: "ABA (ternary)", seq: ["A", "B", "A"], gloss: "the opening phrase, a contrasting middle, then the opening again - <b>ternary</b> form", returned: true },
    { name: "AABA (song form)", seq: ["A", "A", "B", "A"], gloss: "the opening stated twice, a contrasting bridge, then the opening once more - the 32-bar <b>song form</b>", returned: true },
  ];

  // Concatenate phrases into one note/duration stream with a one-beat rest
  // between them, so a single sequenceRhythm call plays the whole form.
  function assembleForm(parts, gapBeats) {
    const notes = [];
    const durations = [];
    parts.forEach(function (p, i) {
      if (i > 0) { notes.push(null); durations.push(gapBeats); }
      p.notes.forEach(function (n, k) { notes.push(n); durations.push(p.durations[k]); });
    });
    return { notes: notes, durations: durations };
  }

  function structureQuestion(rng) {
    const a = auralGen().generateMelody(rng, STRUCTURE_A_SPEC);
    const bRaw = auralGen().generateMelody(rng, Object.assign({}, STRUCTURE_B_SPEC, { keys: [a.key], mode: a.mode }));
    const b = { notes: bRaw.notes.map((n) => n - 12), durations: bRaw.durations };
    const form = pick(rng, STRUCTURE_FORMS);
    const asm = assembleForm(form.seq.map((s) => (s === "A" ? a : b)), 1);
    return {
      prompt: `Listen to this passage, built from short phrases with a brief gap between them. What is its <strong>structure</strong>?`,
      audio: function () { audio().sequenceRhythm(asm.notes, asm.durations, 0.5); },
      choices: choices(rng, form.name, STRUCTURE_FORMS.map((f) => f.name), 3),
      answer: form.name,
      explanation: `That was <b>${form.name}</b>: ${form.gloss}. Label each phrase as you hear it and ask whether the opening comes back - here the opening ${form.returned ? "did return" : "did not return"}.`,
    };
  }

  // Grade 8: one richer stimulus, then a single combined description covering
  // three features at once - the drillable approximation of the open-ended
  // "describe the piece". Every distractor is itself a valid full description,
  // so the learner must decode key, tempo and articulation together.
  function featureDescription(v) {
    return `${v.mode === "minor" ? "Minor" : "Major"} key, ${v.tempo} tempo, ${ARTIC_WORD[v.articulation]}`;
  }
  function describeFeaturesQuestion(rng) {
    const mode = pick(rng, ["major", "minor"]);
    const tempo = pick(rng, ["slow", "moderate", "fast"]);
    const articulation = pick(rng, ["legato", "detached", "staccato"]);
    const m = auralGen().generateMelody(rng, Object.assign({}, CHARACTER_SPEC, { mode: mode }));
    const correct = featureDescription({ mode: mode, tempo: tempo, articulation: articulation });
    const all = [];
    ["major", "minor"].forEach(function (mo) {
      ["slow", "moderate", "fast"].forEach(function (te) {
        ["legato", "detached", "staccato"].forEach(function (ar) {
          all.push(featureDescription({ mode: mo, tempo: te, articulation: ar }));
        });
      });
    });
    return {
      prompt: `Listen to this passage, then pick the description that matches <strong>all three</strong> of its features - key, tempo and articulation.`,
      audio: playFeatures(m.notes, tempo, articulation, "mid"),
      choices: choices(rng, correct, all, 4),
      answer: correct,
      explanation: `It was in a ${correct.charAt(0).toLowerCase() + correct.slice(1)}. Check each feature in turn - major or minor, how fast, and whether the notes are joined or separated - and find the option that gets all three right.`,
    };
  }

  // =========================================================================
  // Initial Grade generators (specs are subsets of Grade 1)
  // =========================================================================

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

  // Initial Test C: sing back two one-bar tonic-mediant echoes.
  function g0EchoSingQuestion(rng) {
    return multiEchoMelodyQuestion(rng, "initEcho", {
      phraseCount: 2,
      prompt: `Listen to each short phrase, then <strong>sing it back immediately</strong>. Two one-bar phrases in turn; the notes stay hidden until you're done.`,
      choices: ["I sang both phrases", "I couldn't match one or both"],
      explanation: `Initial Grade echo singing: the examiner plays two short one-bar phrases (moving between the first and third notes of C major) and you sing each one straight back. Match the shape: up, down, or the same.`,
    });
  }

  // Initial Test D: one feature question (loud/quiet or smooth/detached).
  function g0FeatureQuestion(rng) {
    return rng.bool() ? loudQuietQuestion(rng) : g1ArticulationQuestion(rng);
  }

  // =========================================================================
  // Inject topics into MTT.content.auralGrades
  // =========================================================================

  const auralTopics = [
    {
      grade: 0,
      title: "Initial Grade",
      topics: [
        {
          id: "g0-aural-pulse",
          title: "Aural: clap the pulse",
          why: "A steady pulse is the grid every rhythm is measured against, and musicians stay together by sharing it. Clapping it shows you feel the beat, not just hear the notes.",
          exam: "You clap the steady pulse of a piece the examiner plays.",
          what: "<p>Find the <b>steady beat</b> you could march or walk to, join in as soon as you can, and keep every tap evenly spaced.</p>",
          questions: Q("aural-rhythm.pulse.perform.g0", "Clap a steady pulse", "aural-rhythm", "perform", 0, g0PulseClapQuestion),
          tags: ["aural"],
        },
        {
          id: "g0-aural-clap",
          title: "Aural: echo-clap rhythms",
          why: "Hearing a rhythm as a pattern of longer and shorter notes against the pulse, rather than as separate taps, is what makes it possible to remember and later to read.",
          exam: "The examiner plays two short two-bar rhythms in turn and you clap each one straight back.",
          what: "<p>This drill practises one phrase at a time. Listen to the pattern of <b>long and short</b> claps, then copy it exactly. Keep the same speed, and put a little weight on the first clap of the bar.</p>",
          questions: Q("aural-rhythm.echo.perform.g0", "Clap back a two-bar rhythm", "aural-rhythm", "perform", 0, g0EchoClapQuestion),
          tags: ["aural"],
        },
        {
          id: "g0-aural-sing",
          title: "Aural: echo singing",
          why: "Singing a phrase back is the most direct check that you heard and remembered its actual pitches, not just its general shape.",
          exam: "The examiner sings or plays two very short phrases in turn and you sing each one back. The phrases move between the first and third notes of the scale.",
          what: "<p>Listen for whether the second note is <b>higher, lower, or the same</b> as the first, then sing it back on 'lah'. The phrases are one bar long and stay close to the starting note.</p>",
          questions: Q("aural-pitch.echo.perform.g0", "Sing back tonic-mediant phrases", "aural-pitch", "perform", 0, g0EchoSingQuestion),
          tags: ["aural"],
        },
        {
          id: "g0-aural-feature",
          title: "Aural: one feature",
          why: "Loud or quiet, smooth or detached: these are choices a performer makes about the same notes, so hearing them is hearing the performance, not just the tune.",
          exam: "The examiner asks one simple question about the music, usually whether it was loud or quiet, or smooth or detached.",
          what: "<p><b>Dynamics:</b> loud (forte) or quiet (piano). <b>Articulation:</b> smooth and joined (legato) or short and separated (staccato). Listen for the one feature that stands out.</p>",
          questions: Q("aural-features.identify.g0", "Identify one musical feature", "aural-features", "recognise", 0, g0FeatureQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 1,
      topics: [
        {
          id: "g1-aural-time",
          title: "Aural: pulse & time signature",
          why: "Listeners group beats by hearing which ones are stressed: a strong beat every two makes 2-time, every three makes 3-time. Clapping the pulse first gives you the beats to group.",
          exam: "The examiner plays a short piece and you clap the pulse, then say whether it is in 2 or 3 beats per bar.",
          what: "<p>Listen for the <b>strong beat</b> — the beat that sounds slightly heavier or more accented. Count how many beats pass before the next strong beat arrives. That count is the time signature's top number.</p><p class=\"muted\" style=\"font-size:.9em\">In 2/4 the pattern feels like a <em>march</em> (ONE two, ONE two). In 3/4 it feels like a <em>waltz</em> (ONE two three, ONE two three).</p>",
          questions: QM([
            Q("aural-rhythm.pulse.perform.g1", "Tap a steady pulse with downbeats", "aural-rhythm", "perform", 1, g1PulseTapQuestion),
            Q("aural-rhythm.metre.identify.g1", "Identify two and three time", "aural-rhythm", "recognise", 1, g1TimeSigQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
          tags: ["aural"],
        },
        {
          id: "g1-aural-change",
          title: "Aural: spot the change",
          why: "Spotting a change means comparing what you hear with what you remember, which builds the melodic memory every later aural task relies on.",
          exam: "The examiner plays a two-bar phrase twice; the second time one note is different. You say whether the change was at the beginning or the end.",
          what: "<p>Listen to the whole phrase the first time, then compare the <b>opening</b> and <b>closing</b> groups of notes on the second playing. The change is always a single step (up or down).</p><p class=\"muted\" style=\"font-size:.9em\">Tip: hum along with the first phrase to lock it in memory, then compare as you listen to the repeat.</p>",
          questions: Q("aural-pitch.change-location.g1", "Locate a changed pitch", "aural-pitch", "recognise", 1, g1SpotChangeQuestion),
          tags: ["aural"],
        },
        {
          id: "g1-aural-features",
          title: "Aural: dynamics & articulation",
          why: "Dynamics and articulation are how a performer shapes the same notes, so listening for them trains you to hear how music is played, not only which notes are played.",
          exam: "The examiner asks two questions about a short piece, drawn from dynamics (loud/quiet) and articulation (smooth/detached).",
          what: "<p><b>Dynamics:</b> forte (f) = loud; piano (p) = quiet; crescendo = getting louder; diminuendo = getting quieter.<br><b>Articulation:</b> legato = smooth and connected; staccato = short and detached.</p>",
          questions: QM([
            Q("aural-features.dynamics.g1", "Identify dynamics and dynamic change", "aural-features", "recognise", 1, g1DynamicsQuestion),
            Q("aural-features.articulation.g1", "Identify articulation", "aural-features", "recognise", 1, g1ArticulationQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
          tags: ["aural"],
        },
        {
          id: "g1-aural-sing",
          title: "Aural: echo singing",
          why: "Short stepwise phrases are the easiest to hold in memory and to pitch, so they build the link between hearing a note and singing it.",
          exam: "The examiner plays three different short phrases in turn and you sing each one back straight after hearing it. The melodies are simple: 3 to 4 notes moving by step in C major.",
          what: "<p>Listen for each phrase's <b>shape</b> (going up? going down? a step or a skip?) and sing it back on a comfortable vowel like 'lah'. You can sing in any octave that suits your voice. There are three different phrases — sing each one straight back after you hear it.</p><p class=\"muted\" style=\"font-size:.9em\">Sing the whole phrase, then pause — the mic records your attempt and scores all the notes together once you stop.</p>",
          questions: Q("aural-pitch.echo.perform.g1", "Sing back Grade 1 phrases", "aural-pitch", "perform", 1, g1EchoMelodyQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 2,
      topics: [
        {
          id: "g2-aural-time",
          title: "Aural: pulse & time signature",
          why: "Telling 2-time from 3-time needs to be instant before more metres are added, because the same skill sits under every later rhythm question.",
          exam: "The same two-beat or three-beat recognition as Grade 1.",
          what: "<p>Keep listening for the <b>strong beat</b> and counting how many beats pass before it repeats. This should now feel quick and confident, since new tasks this grade — tempo changes and pitch/rhythm change spotting — need that spare attention.</p>",
          questions: QM([
            Q("aural-rhythm.pulse.perform.g2", "Tap a steady pulse with downbeats", "aural-rhythm", "perform", 2, g1PulseTapQuestion),
            Q("aural-rhythm.metre.identify.g2", "Identify two and three time", "aural-rhythm", "recognise", 2, g1TimeSigQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
          tags: ["aural"],
        },
        {
          id: "g2-aural-change",
          title: "Aural: pitch or rhythm change?",
          why: "A melody is made of pitches and durations, so asking whether a change was to a note or to its length splits listening into those two separate questions.",
          exam: "Test C asks not just <em>where</em> the change was, but <em>what kind</em>: pitch (which note) or rhythm (how long).",
          what: "<p>Pitch change: a note moves higher or lower. Rhythm change: a note becomes shorter or longer. Listen twice before deciding — on the first listening just absorb the phrase; on the second, listen for <em>what specifically</em> is different.</p>",
          questions: Q("aural-pitch.change-type.g2", "Distinguish pitch and rhythm changes", "aural-pitch", "recognise", 2, g2ChangeTypeQuestion),
          tags: ["aural"],
        },
        {
          id: "g2-aural-tempo",
          title: "Aural: dynamics, articulation & tempo",
          why: "Tempo changes, such as slowing at the end of a phrase, are one of the ways performers mark the shape of a piece, so noticing them helps you follow where it is going.",
          exam: "Test D asks about two features: dynamics or articulation, then tempo. You should be able to hear loudness, smooth or detached playing, and whether the speed changes.",
          what: "<p><b>Dynamics:</b> loud, quiet, or changing gradually. <b>Articulation:</b> smooth and joined, or short and detached. <b>Tempo:</b> steady, speeding up (accelerando), or slowing down (ritardando).</p>",
          questions: QM([
            Q("aural-features.dynamics.g2", "Identify dynamics and dynamic change", "aural-features", "recognise", 2, g1DynamicsQuestion),
            Q("aural-features.articulation.g2", "Identify articulation", "aural-features", "recognise", 2, g1ArticulationQuestion),
            Q("aural-features.tempo.g2", "Identify tempo and tempo change", "aural-features", "recognise", 2, g2TempoQuestion),
          ], (rng) => rng.int(0, 2)),
          tags: ["aural"],
        },
        {
          id: "g2-aural-sing",
          title: "Aural: echo singing (to the dominant)",
          why: "Wider phrases ask you to hold more pitches against the tonic; the 5th of the scale is the next landmark above it after the 3rd.",
          exam: "Test B: the examiner plays three different phrases in turn, each in a major key and spanning up to the dominant (the 5th of the scale). Minor-key phrases wait until Grade 3.",
          what: "<p>Phrases now reach up to the 5th, so listen for how high each one climbs above its starting note. Sing back on any syllable ('lah', 'dah') in any comfortable octave, holding each note briefly before moving to the next.</p>",
          questions: Q("aural-pitch.echo.perform.g2", "Sing back Grade 2 phrases", "aural-pitch", "perform", 2, g2EchoMelodyQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 3,
      topics: [
        {
          id: "g3-aural-time",
          title: "Aural: 2, 3, or 4 beats per bar",
          why: "4-time is easy to mistake for 2-time because it is two groups of two: the difference is a weaker stress on beat 3 against the strong beat 1. 3-time has no such halfway point.",
          exam: "Grade 3 adds 4-time to the 2-time and 3-time from Grades 1-2.",
          what: "<p>In 4/4, there are two 'groups' of two within each bar: a strong-weak-strong-weak pattern. Compare: 2/4 = march (ONE two), 3/4 = waltz (ONE two three), 4/4 = strong stride (ONE two THREE four). Compound time (6/8) doesn't appear until much later.</p>",
          questions: QM([
            Q("aural-rhythm.pulse.perform.g3", "Tap a steady pulse with downbeats", "aural-rhythm", "perform", 3, g3PulseTapQuestion),
            Q("aural-rhythm.metre.identify.g3", "Identify two, three and four time", "aural-rhythm", "recognise", 3, g3TimeSigQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
          tags: ["aural"],
        },
        {
          id: "g3-aural-tonality",
          title: "Aural: major or minor?",
          why: "Major and minor tonic chords differ in one note, the 3rd above the tonic: four semitones in major, three in minor. Hearing that difference is the skill. Calling major bright and minor dark describes associations most listeners to Western music learn; the interval itself doesn't guarantee them.",
          exam: "Test D introduces tonality: you say whether a piece is in a major or a minor key.",
          what: "<p>The <b>3rd of the scale</b> is the giveaway: a major 3rd (4 semitones) sounds open and settled; a minor 3rd (3 semitones) sounds darker. Listen also for the 6th and 7th degrees — minor keys have lowered versions of these too.</p>",
          questions: Q("aural-features.tonality.g3", "Distinguish major and minor tonality", "aural-features", "recognise", 3, g3TonalityQuestion),
          tags: ["aural"],
        },
        {
          id: "g3-aural-change",
          title: "Aural: spot the change in a longer phrase",
          why: "A longer phrase, possibly in minor, means holding more in memory before you compare, which is how memory for whole melodies rather than fragments is built.",
          exam: "Test C extends the change task to a phrase of up to four bars in a major or minor key. You identify and describe a changed pitch or rhythm.",
          what: "<p>Hold the first playing's shape and rhythm in memory, then compare the second playing in sections. Decide whether a note moved higher or lower, or whether a note became longer or shorter. In the practical task you may describe, sing, or clap the change.</p>",
          questions: Q("aural-pitch.change-type.g3", "Identify a change in a longer phrase", "aural-pitch", "recognise", 3, g3ChangeTypeQuestion),
          tags: ["aural"],
        },
        {
          id: "g3-aural-features",
          title: "Aural: musical features",
          why: "Each feature is a separate decision by the performer or composer; hearing them quickly lets you describe a piece in specific terms rather than general impressions.",
          exam: "Test D asks about dynamics, tempo and articulation, now with tonality added.",
          what: "<p>Focus on one element at a time as you listen. On a first hearing you might catch dynamics and articulation; a second play can confirm tonality and tempo.</p>",
          questions: QM([
            Q("aural-features.tonality.g3", "Distinguish major and minor tonality", "aural-features", "recognise", 3, g3TonalityQuestion),
            Q("aural-features.dynamics.g3", "Identify dynamics", "aural-features", "recognise", 3, g1DynamicsQuestion),
            Q("aural-features.articulation.g3", "Identify articulation", "aural-features", "recognise", 3, g1ArticulationQuestion),
            Q("aural-features.tempo.g3", "Identify tempo and tempo change", "aural-features", "recognise", 3, g2TempoQuestion),
          ], (rng) => rng.int(0, 3)),
          tags: ["aural"],
        },
        {
          id: "g3-aural-sing",
          title: "Aural: echo singing (within octave)",
          why: "A phrase spanning an octave, in major or minor, asks you to keep the key in your ear while the melody moves around it.",
          exam: "Test B: three different phrases in turn, each within one octave, in major or minor, mostly by step with occasional leaps no larger than a 3rd.",
          what: "<p>Before singing, hum the first note internally. Stepwise phrases are easiest to echo — start on the first note and think through each step. If you miss a note, keep going rather than stopping.</p>",
          questions: Q("aural-pitch.echo.perform.g3", "Sing back Grade 3 phrases", "aural-pitch", "perform", 3, g3EchoMelodyQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 4,
      topics: [
        {
          id: "g4-aural-time",
          title: "Aural: time signature & rhythm",
          why: "You can only name a metre from a rhythm by noticing where the strong beats fall underneath it, so clapping the rhythm back and then naming the time keeps rhythm and beat separate in your ear.",
          exam: "Test C (part 2) asks you to clap back the rhythm, not just the pulse, and then identify the time. This drill grades your clap when a microphone is available, offers a notation match otherwise, and asks the metre as a separate question.",
          what: "<p>The <b>pulse</b> is the steady beat underlying the music. The <b>rhythm</b> is the actual pattern of long and short notes as written — a mix of note values, not just an even beat. Clap the rhythm, then count the beats between accented downbeats to name the metre.</p>",
          questions: simpleMetreQuestions(4),
          tags: ["aural"],
        },
        {
          id: "g4-aural-character",
          title: "Aural: describe the character",
          why: "A piece's character is not a mood pulled from nowhere: it comes from features you can hear, such as tempo, metre, articulation and dynamics. Naming those features is how you justify a word like 'march-like'.",
          exam: "Test C (part 1) asks you to describe a piece's character: march-like, playful, songful, solemn.",
          what: "<p>Listen for four things at once: <b>tempo</b> (fast or slow), <b>articulation</b> (smooth or detached), <b>register</b> (high or low) and <b>mode</b> (major or minor). A march is moderate, firm and major; something playful is fast, light and high; a songful passage flows smoothly; a solemn one is slow, low and minor. Describe the whole effect, not just one feature.</p>",
          questions: Q("aural-features.character.g4", "Describe musical character", "aural-features", "describe", 4, characterQuestion),
          tags: ["aural"],
        },
        {
          id: "g4-aural-features",
          title: "Aural: musical features",
          why: "Single features such as tonality, dynamics, tempo and articulation are the evidence a character description is built from.",
          exam: "Test C (part 1) also asks single-feature questions on tonality, dynamics, tempo and articulation.",
          what: "<p>Practise naming each feature quickly and on its own: major or minor, loud or quiet, getting faster or slower, smooth or detached. Reliable recognition of each one is what lets you describe the combined character with confidence.</p>",
          questions: QM([
            Q("aural-features.articulation.g4", "Identify articulation", "aural-features", "recognise", 4, g1ArticulationQuestion),
            Q("aural-features.dynamics.g4", "Identify dynamics", "aural-features", "recognise", 4, g1DynamicsQuestion),
            Q("aural-features.tempo.g4", "Identify tempo and tempo change", "aural-features", "recognise", 4, g2TempoQuestion),
            Q("aural-features.tonality.g4", "Identify tonality", "aural-features", "recognise", 4, g3TonalityQuestion),
          ], (rng) => rng.int(0, 3)),
          tags: ["aural"],
        },
        {
          id: "g4-aural-sight-sing",
          title: "Aural: sight-sing a phrase",
          why: "Sight-singing links notation to sound: you hold the tonic in your ear and judge each written note by its step or skip from the last, the same skill as hearing music in your head as you read it.",
          exam: "Test B is the first sight-singing task: you sing a 5-note phrase from a printed score in C, F or G major. The range is within a 3rd of the tonic, with steps and small skips only.",
          what: "<p>Only the tonic is played for you. Look at each note's position on the staff relative to the tonic line, plan the direction (up or down) and size (step or skip) of each move, then sing all 5 notes in sequence.</p>",
          questions: Q("aural-pitch.sight-sing.perform.g4", "Sight-sing a five-note phrase", "aural-pitch", "perform", 4, g4SightSingQuestion),
          tags: ["aural"],
        },
        {
          id: "g4-aural-memory",
          title: "Aural: sing from memory",
          why: "A melody is easier to remember as patterns, such as scale runs, chord outlines and repeated rhythms, than note by note; singing one back after two hearings practises exactly that.",
          exam: "Test A: a melody spanning up to an octave (major or minor, up to 3 sharps or flats) is played twice, and you sing it back with no printed score.",
          what: "<p>Nothing is written down - the two hearings are all you get. During the gap, keep the tonic and the melody's overall shape (where it rose and fell) fixed in your head, then reproduce it.</p>",
          questions: Q("aural-pitch.memory.perform.g4", "Sing a melody from memory", "aural-pitch", "perform", 4, g4MemorySingQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 5,
      topics: [
        {
          id: "g5-aural-time",
          title: "Aural: time signature & rhythm",
          why: "Hearing where the strong beats fall under a rhythm is the basis of all metre recognition, so the task repeats until it is automatic.",
          exam: "Grade 5 repeats the Grade 4 clap-the-rhythm and time-signature task.",
          what: "<p>Same task as Grade 4: identify whether an extract is in 2, 3, or 4 time by ear. Aim for near-instant recognition so it doesn't cost you thinking time elsewhere in the test.</p>",
          questions: simpleMetreQuestions(5),
          tags: ["aural"],
        },
        {
          id: "g5-aural-style",
          title: "Aural: style & texture (describe what you hear)",
          why: "A period cannot honestly be identified from a few notes, but the features behind a style judgement can be heard: an ornamented sequence, an Alberti bass, a chromatic melody with rubato, a whole-tone scale. Describing those is the evidence for any claim about period.",
          history: "The Alberti bass, a broken-chord accompaniment pattern, is named after the Italian composer Domenico Alberti, who used it often in his keyboard sonatas.",
          exam: "Test C asks about style and period. This drill trains the underlying skill of describing the audible texture and devices instead.",
          what: "<p>Each option plays a genuine textbook device and you choose the <b>description</b> that matches what you hear, rather than guessing a period from an invented snippet. Learn the sound of these devices — the ornamentation and sequences common in <b>Baroque</b> writing, the Alberti-bass accompaniment of the <b>Classical</b> era, the chromatic rubato of the <b>Romantic</b> period, the whole-tone colour of the early <b>twentieth century</b> — then listen to full recordings of real repertoire to hear how the eras actually sound.</p>",
          questions: Q("aural-features.style-devices.g5", "Describe style-related musical devices", "aural-features", "describe", 5, styleDescriptionQuestion),
          tags: ["aural"],
        },
        {
          id: "g5-aural-features",
          title: "Aural: features & tonality",
          why: "Each feature is heard on its own terms, so practising them together builds the habit of listening for several things at once.",
          exam: "All the listening-feature questions from earlier grades continue: dynamics, articulation, tempo and tonality. The examiner chooses two.",
          what: "<p>By Grade 5 you should be able to answer feature questions quickly and confidently, leaving more mental energy for the new style/period question and the sight-singing task.</p>",
          questions: QM([
            Q("aural-features.character.g5", "Describe musical character", "aural-features", "describe", 5, characterQuestion),
            Q("aural-features.tonality.g5", "Identify tonality", "aural-features", "recognise", 5, g3TonalityQuestion),
            Q("aural-features.dynamics.g5", "Identify dynamics", "aural-features", "recognise", 5, g1DynamicsQuestion),
            Q("aural-features.articulation.g5", "Identify articulation", "aural-features", "recognise", 5, g1ArticulationQuestion),
            Q("aural-features.tempo.g5", "Identify tempo and tempo change", "aural-features", "recognise", 5, g2TempoQuestion),
          ], (rng) => rng.int(0, 4)),
          tags: ["aural"],
        },
        {
          id: "g5-aural-sight-sing",
          title: "Aural: sight-sing (wider range)",
          why: "A leap up from the dominant below to the tonic practises finding the key note from beneath, the move a melody makes when it begins on the dominant under the tonic.",
          exam: "Test B extends sight-singing to 6 notes, within a 5th above and a 4th below the tonic. The only leap is a rising 4th from the dominant below up to the tonic.",
          what: "<p>Scan the staff for a leap before you start — if there is one, it's a rising 4th from the dominant below to the tonic (same interval as the start of 'Here Comes the Bride'), the hardest interval to hit accurately. Everything else moves by step.</p>",
          questions: Q("aural-pitch.sight-sing.perform.g5", "Sight-sing a wider phrase", "aural-pitch", "perform", 5, g5SightSingQuestion),
          tags: ["aural"],
        },
        {
          id: "g5-aural-memory",
          title: "Aural: sing from memory",
          why: "Remembering a melody as patterns (scale steps, arpeggios, repeated rhythms) rather than note by note is what makes longer melodies possible to sing back.",
          exam: "Test A repeats the memory-singing task: a melody up to an octave (major or minor, up to 3 sharps or flats) played twice, sung back from memory.",
          what: "<p>Same skill as Grade 4, and worth drilling until it is automatic - fix the tonic and shape in your head during the gap between the two hearings, then sing it straight back.</p>",
          questions: Q("aural-pitch.memory.perform.g5", "Sing a Grade 5 melody from memory", "aural-pitch", "perform", 5, g5MemorySingQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 6,
      topics: [
        {
          id: "g6-aural-time",
          title: "Aural: time signature & rhythm",
          why: "The rhythm is what is played; the metre is the pattern of stresses underneath it. Clapping one and naming the other keeps the two apart in your ear.",
          exam: "Grade 6 repeats the clap-the-rhythm and time-signature task from Grades 4-5: still 2, 3 or 4 time, with compound time (6/8) still a grade away.",
          what: "<p>Same task as before: identify 2, 3, or 4 time by ear. This should now be close to instant.</p>",
          questions: simpleMetreQuestions(6),
          tags: ["aural"],
        },
        {
          id: "g6-aural-cadence",
          title: "Aural: cadences (perfect or imperfect)",
          why: "In tonal music a perfect cadence (V-I) sounds closed largely because of two movements: the leading note in V rises a semitone to the tonic, and the bass moves from the dominant to the key note. An imperfect cadence stops on V with the leading note unresolved, so it sounds open, like a comma rather than a full stop.",
          history: "<i>Cadence</i> comes from Latin <i>cadere</i>, 'to fall'.",
          exam: "From Grade 6 you identify cadences at the end of a phrase. Grade 6 covers perfect and imperfect.",
          what: "<p>A <b>perfect cadence</b> (V-I) sounds final and settled — a full stop. An <b>imperfect cadence</b> (ending on V) sounds unfinished — a comma, not a full stop. Play both several times in a row until the difference in finality is obvious.</p>",
          questions: Q("aural-harmony.cadence.identify.g6", "Identify perfect and imperfect cadences", "aural-harmony", "recognise", 6, g6CadenceQuestion),
          tags: ["aural"],
        },
        {
          id: "g6-aural-features",
          title: "Aural: texture & musical features",
          why: "Texture describes how many independent things are happening at once, separately from which notes they are: a single line, a melody with accompaniment, or independent lines.",
          history: "The textbook terms are Greek: <i>monophony</i> means 'one sound', <i>homophony</i> 'same sound' (parts moving together) and <i>polyphony</i> 'many sounds'.",
          exam: "Grade 6 adds a texture question alongside the dynamics, articulation, tempo, tonality and style questions from earlier grades.",
          what: "<p><b>Texture</b> is about how many independent musical things are happening at once, not which notes are played. Listen for whether you can follow more than one moving line, or whether there's a tune sitting over a static accompaniment.</p>",
          questions: QM([
            Q("aural-features.texture.g6", "Identify musical texture", "aural-features", "recognise", 6, textureQuestion),
            Q("aural-features.character.g6", "Describe musical character", "aural-features", "describe", 6, characterQuestion),
            Q("aural-features.tonality.g6", "Identify tonality", "aural-features", "recognise", 6, g3TonalityQuestion),
            Q("aural-features.dynamics.g6", "Identify dynamics", "aural-features", "recognise", 6, g1DynamicsQuestion),
            Q("aural-features.articulation.g6", "Identify articulation", "aural-features", "recognise", 6, g1ArticulationQuestion),
            Q("aural-features.tempo.g6", "Identify tempo", "aural-features", "recognise", 6, g2TempoQuestion),
            Q("aural-features.style-devices.g6", "Describe style-related devices", "aural-features", "describe", 6, styleDescriptionQuestion),
          ], (rng) => rng.int(0, 6)),
          tags: ["aural"],
        },
        {
          id: "g6-aural-structure",
          title: "Aural: musical structure",
          why: "Music has no words to tell you where you are, so it uses repetition and contrast: when the opening comes back you know a section has returned. Recognising returns is how you hear form.",
          exam: "From Grade 6 the features question can ask about structure: how a piece is built from repeated and contrasting phrases.",
          what: "<p>Label each phrase as you hear it: call the first one A, and a clearly different one B. Then track the order. <b>AB</b> (binary) is two different phrases with no return; <b>ABA</b> (ternary) brings the opening back after a contrasting middle; <b>AABA</b> (song form) states the opening twice, then a contrasting bridge, then the opening once more. The key question is always: did the opening come back?</p>",
          questions: Q("aural-features.structure.g6", "Identify musical structure", "aural-features", "recognise", 6, structureQuestion),
          tags: ["aural"],
        },
        {
          id: "g6-aural-sing-echo-two-part",
          title: "Aural: echo the upper line",
          why: "Picking one line out of two trains you to separate simultaneous sounds into streams, which is how you follow a part in any ensemble. The upper line is the easier start: studies of brain responses find that listeners encode the higher of two simultaneous voices more strongly.",
          exam: "From Grade 6 the echo-singing task uses two parts: two lines play together and you sing back one of them. Grade 6 asks for the upper line.",
          what: "<p>Two lines will sound at once. Focus your ear on the <b>top</b> line as it plays — it's usually easier to track since it's the highest, most prominent sound — then sing back just that line, ignoring the other.</p>",
          questions: Q("aural-pitch.echo-upper.perform.g6", "Sing back the upper line", "aural-pitch", "perform", 6, g6EchoTwoPartQuestion),
          tags: ["aural"],
        },
        {
          id: "g6-aural-sight-sing",
          title: "Aural: sight-sing (octave range)",
          why: "Singing over an accompaniment means holding your pitch against other sounds and using the harmony as a reference, which is how most singing actually happens.",
          exam: "Grade 6 sight-singing spans no more than an octave in a major or minor key with up to 3 sharps or flats, with an accompaniment underneath. You may choose treble or bass clef.",
          what: "<p>Choose the clef you read most confidently. Look through the whole phrase before you start, find its highest and lowest notes, and notice its larger intervals. The line does not have to begin or end on the tonic. In the exam, keep it steady against the accompaniment.</p>",
          questions: Q("aural-pitch.sight-sing.perform.g6", "Sight-sing with accompaniment", "aural-pitch", "perform", 6, g6SightSingQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 7,
      topics: [
        {
          id: "g7-aural-time",
          title: "Aural: time signature (inc. 6/8)",
          why: "6/8 has two beats in a bar, like 2/4, but each beat divides into three. Hearing that triple division under the beat is what tells compound time from simple.",
          exam: "Grade 7 adds compound time (6/8) to the time-signature options for the first time.",
          what: "<p>6/8 has two main beats, each divided into three quavers — a lilting, swinging feel, quite different from the even subdivision of 2/4 or 4/4. Count two slow beats, not six fast ones.</p>",
          questions: QM([
            Q("aural-rhythm.clap-metre.perform.g7", "Clap back rhythm in simple or compound metre", "aural-rhythm", "perform", 7, g7ClapBackQuestion),
            Q("aural-rhythm.metre-six-eight.g7", "Distinguish simple metre and 6/8", "aural-rhythm", "recognise", 7, g7TimeSigQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
          tags: ["aural"],
        },
        {
          id: "g7-aural-cadence",
          title: "Aural: cadences (+ interrupted)",
          why: "In an interrupted cadence V leads the ear to expect I, but vi follows. vi shares two notes with I, the tonic and the 3rd, so it sounds related but not final.",
          history: "The same cadence is also called a deceptive cadence.",
          exam: "Grade 7 adds the interrupted cadence (V-vi) to perfect and imperfect.",
          what: "<p>An <b>interrupted cadence</b> sets up the same expectation as a perfect cadence (a V chord about to resolve) but then resolves to <b>vi</b> instead of I — a swerve rather than the expected landing.</p>",
          questions: Q("aural-harmony.cadence.identify.g7", "Identify Grade 7 cadences", "aural-harmony", "recognise", 7, g7CadenceQuestion),
          tags: ["aural"],
        },
        {
          id: "g7-aural-chords",
          title: "Aural: name the cadence chords",
          why: "The bass line is the most reliable way in: with root-position chords it gives you each chord's root, and its movement shows the progression.",
          exam: "Grade 7 plays a cadence and asks you to name its two chords, chosen from tonic, subdominant, dominant, dominant 7th and submediant, all in root position.",
          what: "<p>Answer with Roman numerals (V-I), technical names (dominant to tonic), or letter-name chords — the exam accepts all three. Hear the bass move first (it carries the root of each chord), then check the quality above it.</p>",
          questions: Q("aural-harmony.cadence-chords.g7", "Name the two cadence chords", "aural-harmony", "recognise", 7, g7ChordCadenceQuestion),
          tags: ["aural"],
        },
        {
          id: "g7-aural-modulation",
          title: "Aural: spot the modulation",
          why: "A modulation is heard through the note that changes: moving to the dominant raises the old key's 4th, to the subdominant lowers its 7th, and to the relative minor brings in a raised 5th (the new leading note). Each of those keys differs from home by a single note, which is why they are the usual destinations.",
          exam: "Grade 7 introduces modulation: you say whether a passage moves to the dominant, the subdominant or the relative minor.",
          what: "<p>Listen for the note that doesn't belong to the original key — that accidental is the signpost that a new key has arrived. Moving to the dominant sharpens a note; moving to the subdominant flattens one; moving to the relative minor keeps the same key signature but shifts the tonal centre.</p>",
          questions: Q("aural-harmony.modulation.g7", "Identify a modulation destination", "aural-harmony", "recognise", 7, g7ModulationQuestion),
          tags: ["aural"],
        },
        {
          id: "g7-aural-sing-echo-two-part",
          title: "Aural: echo the lower line",
          why: "The lower of two lines is harder to pick out: studies of brain responses find that listeners, infants and trained musicians included, encode the higher of two simultaneous voices more strongly. Singing the lower line trains your attention against that bias.",
          exam: "Grade 7 mirrors Grade 6: two lines play together and you sing back the lower one.",
          what: "<p>Deliberately shift your attention to the <b>bottom</b> line as the two parts play. It helps to hum the bass line's shape internally the moment you hear it, before it fades from memory.</p>",
          questions: Q("aural-pitch.echo-lower.perform.g7", "Sing back the lower line", "aural-pitch", "perform", 7, g7EchoTwoPartQuestion),
          tags: ["aural"],
        },
        {
          id: "g7-aural-features",
          title: "Aural: texture, structure & style",
          why: "Texture and structure are different questions: how many lines sound at once, and how the sections are arranged over time.",
          exam: "Grade 7 keeps the full pool of feature questions (texture, tonality, dynamics, articulation, tempo and style/period), with texture and structure asked as separate options.",
          what: "<p>By this grade you should recognise all these features quickly enough to spend your remaining attention on the harder cadence, chord, and modulation tasks above.</p>",
          questions: QM([
            Q("aural-features.texture.g7", "Identify musical texture", "aural-features", "recognise", 7, textureQuestion),
            Q("aural-features.structure.g7", "Identify musical structure", "aural-features", "recognise", 7, structureQuestion),
            Q("aural-features.character.g7", "Describe musical character", "aural-features", "describe", 7, characterQuestion),
            Q("aural-features.tonality.g7", "Identify tonality", "aural-features", "recognise", 7, g3TonalityQuestion),
            Q("aural-features.dynamics.g7", "Identify dynamics", "aural-features", "recognise", 7, g1DynamicsQuestion),
            Q("aural-features.articulation.g7", "Identify articulation", "aural-features", "recognise", 7, g1ArticulationQuestion),
            Q("aural-features.tempo.g7", "Identify tempo", "aural-features", "recognise", 7, g2TempoQuestion),
            Q("aural-features.style-devices.g7", "Describe style-related devices", "aural-features", "describe", 7, styleDescriptionQuestion),
          ], (rng) => rng.int(0, 7)),
          tags: ["aural"],
        },
        {
          id: "g7-aural-sight-sing",
          title: "Aural: sight-sing the upper part",
          why: "Singing one line while another plays means holding your own pitch against a different part, which is what singing in any ensemble requires.",
          exam: "Grade 7 sight-singing is two-part: you sing the upper line from a printed score while the lower line plays, in a major or minor key with up to 4 sharps or flats. You may choose treble or bass clef.",
          what: "<p>Choose the clef you read most confidently. The lower part moving independently underneath is the real challenge. Commit to your own line mentally before the lower part starts.</p>",
          questions: Q("aural-pitch.sight-sing-upper.perform.g7", "Sight-sing the upper part", "aural-pitch", "perform", 7, g7SightSingQuestion),
          tags: ["aural"],
        },
      ],
    },
    {
      grade: 8,
      topics: [
        {
          id: "g8-aural-features",
          title: "Aural: describe the features",
          why: "Real listening takes in several features at once; describing key, tempo and articulation together trains you to combine them into one account of a piece.",
          exam: "Grade 8's feature question is open-ended: describe several characteristic features of a piece at once. This drill plays one richer stimulus and asks for the description that gets key, tempo and articulation all correct together.",
          what: "<p>Run a mental checklist on the single passage: is it <b>major or minor</b>, is the tempo <b>slow, moderate or fast</b>, are the notes <b>smoothly connected or separated</b>? Every option is a full, plausible description — only one matches all three features, so you cannot get there by spotting a single feature alone.</p>",
          questions: Q("aural-features.describe-multiple.g8", "Describe several musical features", "aural-features", "describe", 8, describeFeaturesQuestion),
          tags: ["aural"],
        },
        {
          id: "g8-aural-cadence",
          title: "Aural: cadences (+ plagal, with inversions)",
          why: "A plagal cadence (IV-I) reaches the tonic without a leading note, so it closes more gently than a perfect cadence. Inverted chords soften any cadence, because the bass no longer moves from root to root.",
          history: "It is nicknamed the 'Amen' cadence from its use for the Amen at the end of hymns.",
          exam: "Grade 8 adds the plagal cadence (IV-I) to perfect, imperfect and interrupted. The cadence chords may now be inverted.",
          what: "<p>A <b>plagal cadence</b> also lands on the tonic like a perfect cadence, but arrives from IV rather than V, giving a softer, more devotional close (think of the 'Amen' at the end of a hymn) rather than the strong pull of V-I. A cadence keeps its identity — perfect, imperfect, interrupted or plagal — however its chords are voiced: what matters is which chord roots move, not which note sits in the bass.</p>",
          questions: Q("aural-harmony.cadence.identify.g8", "Identify Grade 8 cadences and inversions", "aural-harmony", "recognise", 8, g8CadenceQuestion),
          tags: ["aural"],
        },
        {
          id: "g8-aural-chords",
          title: "Aural: name the cadential chords & positions",
          why: "Adding the chord before the cadence trains you to hear harmony as a progression, and naming inversions means hearing which note is in the bass, not just which chord it is.",
          exam: "Grade 8 plays a three-chord cadential progression (an approach chord plus the two cadence chords) and asks you to name all three, including whether each is in root position or an inversion.",
          what: "<p>The chord vocabulary is I (root position, first or second inversion), ii (root position or first inversion), IV, V7 and vi (root position only), and V (root position, first or second inversion). Answer with Roman numerals plus a position letter (e.g. Vb), technical names plus position (e.g. dominant, first inversion), or letter-name chords plus position - all are accepted. Hear the bass note of each chord: root position when it's the chord's root, first inversion when it's the 3rd, second inversion when it's the 5th.</p>",
          questions: Q("aural-harmony.cadential-progression.g8", "Name cadential chords and positions", "aural-harmony", "recognise", 8, g8ChordProgressionQuestion),
          tags: ["aural"],
        },
        {
          id: "g8-aural-modulation",
          title: "Aural: spot the modulation",
          why: "From a minor key the relative major is the closest move: it uses the same notes as the natural minor. The minor dominant and subdominant keys each differ from it by one note.",
          exam: "Grade 8 presents two passages, one starting in a major key and one in a minor key. From minor, expect the relative major, the dominant or the subdominant.",
          what: "<p>For a major-key start, find the accidental that doesn't belong and let it name the new key. For a minor-key start, listen for the brightening onto the relative major, the sharpened 4th that leads to the dominant, or the tonic chord turning major to lead into the subdominant.</p>",
          questions: Q("aural-harmony.modulation.g8", "Identify major- and minor-key modulations", "aural-harmony", "recognise", 8, g8ModulationQuestion),
          tags: ["aural"],
        },
        {
          id: "g8-aural-sing-echo-three-part",
          title: "Aural: echo the lowest line",
          why: "With three parts the lowest line competes with two higher voices, which listeners encode more strongly, so singing it back trains attention where it is hardest to direct.",
          exam: "Grade 8 adds a third line: three parts play together and you sing back only the lowest.",
          what: "<p>With three lines sounding at once, deliberately listen \"underneath\" the texture rather than following the top line, which will otherwise dominate your attention. Anchor on the bass line's rhythm as much as its pitch.</p>",
          questions: Q("aural-pitch.echo-lowest.perform.g8", "Sing back the lowest of three lines", "aural-pitch", "perform", 8, g8EchoThreePartQuestion),
          tags: ["aural"],
        },
        {
          id: "g8-aural-sight-sing",
          title: "Aural: sight-sing the lower part",
          why: "Singing the lower part under a moving upper part means holding your line against the voice listeners hear most easily.",
          exam: "Grade 8 mirrors Grade 7 but you sing the lower part while the upper part plays above, in a major or minor key with up to 4 sharps or flats. You may choose treble or bass clef.",
          what: "<p>Choose the clef you read most confidently. Trust the printed lower line rather than drifting towards the higher part, which naturally draws attention while it plays above you.</p>",
          questions: Q("aural-pitch.sight-sing-lower.perform.g8", "Sight-sing the lower part", "aural-pitch", "perform", 8, g8SightSingQuestion),
          tags: ["aural"],
        },
      ],
    },
  ];

  auralTopics.forEach(function (grade) { O.attach(grade.topics); });

  // Store aural topics separately so they don't appear in regular theory quiz
  // sessions. The dedicated Aural view accesses MTT.content.auralGrades directly.
  global.MTT.content.auralGrades = auralTopics.map(function (ag) {
    return { grade: ag.grade, title: ag.title || ("Grade " + ag.grade), topics: ag.topics };
  });

})(typeof globalThis !== "undefined" ? globalThis : this);
