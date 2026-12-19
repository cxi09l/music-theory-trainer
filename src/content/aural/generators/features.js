/* content/aural/generators/features.js - question generators for the
 * aural-features strand: dynamics, articulation, tempo, tonality, texture,
 * structure, character and style.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const P = global.MTT.contentParts;
  const { pick, auralAudio: audio, later, auralGen, auralChoices: choices, playParts } = P.helpers;
  const { MIDI, MULTI_PART_SPEC, MULTI_BEAT } = P.data;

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

  // Texture question (Grade 6+): single line, melody+accompaniment, or two
  // independent moving lines. The "two independent lines" option plays a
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

  // Initial Test D: one feature question (loud/quiet or smooth/detached).
  function g0FeatureQuestion(rng) {
    return rng.bool() ? loudQuietQuestion(rng) : g1ArticulationQuestion(rng);
  }

  const api = { g1DynamicsQuestion, g1ArticulationQuestion, g2TempoQuestion, g3TonalityQuestion,
    styleDescriptionQuestion, textureQuestion, characterQuestion, structureQuestion,
    describeFeaturesQuestion, g0FeatureQuestion };

  Object.assign(P.generators, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
