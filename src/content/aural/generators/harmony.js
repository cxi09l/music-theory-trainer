/* content/aural/generators/harmony.js - question generators for the
 * aural-harmony strand: cadences, cadential chords and progressions, and
 * modulation.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const P = global.MTT.contentParts;
  const { pick, auralAudio: audio, later, auralChoices: choices } = P.helpers;
  const { MIDI } = P.data;

  // Cadences, chord progressions and modulation are transposed to a different
  // key per question, so students don't only ever hear C major.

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
  // two-chord pairs are genuine cadential progressions rather than generic
  // I-IV-V strings.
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

  function g6CadenceQuestion(rng) { return auralCadenceQuestion(rng, 2); }
  function g7CadenceQuestion(rng) { return auralCadenceQuestion(rng, 3); }
  function g7ModulationQuestion(rng) { return modulationQuestion(rng); }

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

  const api = { g7ChordCadenceQuestion, g6CadenceQuestion, g7CadenceQuestion,
    g7ModulationQuestion, g8CadenceQuestion, g8ChordProgressionQuestion, g8ModulationQuestion };

  Object.assign(P.generators, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
