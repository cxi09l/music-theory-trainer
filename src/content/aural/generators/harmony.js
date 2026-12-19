/* content/aural/generators/harmony.js - question generators for the
 * aural-harmony strand: cadences, cadential chords and progressions, and
 * modulation.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const P = global.MTT.contentParts;
  const { pick, stack, placeFrom, auralAudio: audio, later, auralChoices: choices } = P.helpers;
  const { CADENCES } = P.data;

  // Cadences, chord progressions and modulation are transposed to a different
  // key per question, so students don't only ever hear C major. The minor
  // keys are the relative minors of the major ones.
  const MAJOR_KEYS = ["C", "G", "F", "D"];
  const MINOR_KEYS = MAJOR_KEYS.map(M.relativeMinorOf);

  // A key's chords sound in close position above its tonic, which sits at or
  // above C4 in a major key and A3 in a minor key.
  const TONIC_FLOOR = { major: M.spelled("C", 0, 4), minor: M.spelled("A", 0, 3) };

  const midis = (notes) => notes.map(M.spelledToMidi);
  const placeTonic = (key, floor) => placeFrom([M.parseSpelled(key)], floor)[0];

  // The Grade 8 chord vocabulary adds inversions, labelled a (root
  // position), b (first inversion, 3rd in the bass) and c (second inversion,
  // 5th in the bass). Only I and V are tested in all three positions; ii adds
  // first inversion; IV, V7 and vi stay root position only.
  const G8_CHORD_POSITIONS = { I: ["a", "b", "c"], ii: ["a", "b"], IV: ["a"], V: ["a", "b", "c"], V7: ["a"], vi: ["a"] };
  const POSITIONS = ["a", "b", "c", "d"];
  const POSITION_NAME = { a: "root position", b: "first inversion", c: "second inversion" };

  // MIDI notes of the diatonic chord a Roman numeral ("ii", "V7") names in a
  // key, in a position (root position when omitted).
  function keyChord(key, mode, roman, position) {
    const build = /7$/.test(roman) ? M.seventh : M.triad;
    const inversion = POSITIONS.indexOf(position || "a");
    return midis(build(key, mode, M.romanDegree(roman), inversion, placeTonic(key, TONIC_FLOOR[mode]).octave));
  }

  // exam-board chord-answer vocabulary: every naming (Roman numeral, technical name)
  // is accepted in the exam, so labels carry both.
  function technicalName(roman) {
    return M.degreeName(M.romanDegree(roman)) + (/7$/.test(roman) ? " 7th" : "");
  }
  function chordNameLabel(roman) {
    return `${roman} (${technicalName(roman)})`;
  }

  function positionedChordLabel(roman, position) {
    return `${roman}${position} (${technicalName(roman)}, ${POSITION_NAME[position]})`;
  }

  // How each cadence is named and explained in a major and a minor key, in the
  // order the grades add them. Its chords are the CADENCES progression
  // (content/data/chords.js) in the key; a minor key takes them from the
  // harmonic minor, so V is a major dominant (E-G♯-B in A minor) and the
  // interrupted cadence moves to the major submediant (V→VI rather than V→vi).
  const AURAL_CADENCES = [
    { type: "perfect",
      major: { label: "Perfect cadence (V-I)",
        explanation: `A <b>perfect cadence</b> (V-I) — the dominant resolving to the tonic. It's the strongest, most final-sounding close in tonal music.` },
      minor: { label: "Perfect cadence (V-i)",
        explanation: `A <b>perfect cadence</b> (V-i) — the major dominant (raised 7th from harmonic minor) resolving to the minor tonic. The strongest, most final close in a minor key.` } },
    { type: "imperfect",
      major: { label: "Imperfect cadence (ending on V)",
        explanation: `An <b>imperfect cadence</b> (ending on V) — it sounds unfinished, like a question rather than an answer.` },
      minor: { label: "Imperfect cadence (ending on V)",
        explanation: `An <b>imperfect cadence</b> (ending on V) — it sounds unfinished, like a question, in minor as in major.` } },
    { type: "interrupted",
      major: { label: "Interrupted cadence (V-vi)",
        explanation: `An <b>interrupted cadence</b> (V-vi) — the ear expects the tonic after V, but gets vi instead. A "surprise" resolution.` },
      minor: { label: "Interrupted cadence (V-VI)",
        explanation: `An <b>interrupted cadence</b> (V-VI) — in a minor key V moves to the major submediant (VI) instead of the expected tonic: a sudden bright, surprising sound.` } },
    { type: "plagal",
      major: { label: "Plagal cadence (IV-I)",
        explanation: `A <b>plagal cadence</b> (IV-I) — sometimes called the "Amen" cadence from its use at the end of hymns.` },
      minor: { label: "Plagal cadence (iv-i)",
        explanation: `A <b>plagal cadence</b> (iv-i) — the minor subdominant resolving to the minor tonic; the "Amen" cadence in its minor form.` } },
  ];

  function cadencesIn(key, mode) {
    return AURAL_CADENCES.map((c) => {
      const romans = CADENCES.find((x) => x.name === c.type).prog.map((d) => M.romanNumeral(key, mode, d));
      return Object.assign({ type: c.type, romans, chords: romans.map((r) => keyChord(key, mode, r)) }, c[mode]);
    });
  }

  // Play a cadence the way exam-board presents it: sound the key chord (the tonic)
  // first to establish the tonality, a short gap, then the cadence chords. Pass
  // tonicChord to prepend it; omit for a bare cadence.
  function playCadence(chordPair, tonicChord) {
    return function () {
      const a = audio();
      let t = 0;
      if (tonicChord) { a.chord(tonicChord, 0.85); t = 1250; }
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
    const mode = minor ? "minor" : "major";
    const key = pick(rng, minor ? MINOR_KEYS : MAJOR_KEYS);
    const pool = cadencesIn(key, mode).slice(0, count);
    let c = pick(rng, pool);
    if (!minor && count === 4) {
      c = Object.assign({}, c, {
        chords: c.romans.map((r) => keyChord(key, mode, r, pick(rng, G8_CHORD_POSITIONS[r]))),
      });
    }
    return {
      prompt: `Listen: the key chord of <b>${key} ${mode}</b> sounds first, then a two-chord cadence. Which cadence is it?`,
      audio: playCadence(c.chords, keyChord(key, mode, M.romanNumeral(key, mode, 1))),
      choices: choices(rng, c.label, pool.map((x) => x.label), count),
      answer: c.label,
      explanation: c.explanation,
    };
  }

  function playChordSequence(chordSeq, tonicChord) {
    return function () {
      const a = audio();
      let t0 = 0;
      if (tonicChord) { a.chord(tonicChord, 0.85); t0 = 1250; }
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
    const key = pick(rng, MAJOR_KEYS);
    const chosen = pick(rng, G7_CADENCE_PAIRS);
    const distractors = G7_CADENCE_PAIRS.filter((p) => p !== chosen).map((p) => pairLabel(p.pair));
    const ans = pairLabel(chosen.pair);
    return {
      prompt: `Listen: the key chord of <b>${key} major</b> sounds first, then a cadence. Which two chords formed the cadence, in order?`,
      audio: playCadence(chosen.pair.map((r) => keyChord(key, "major", r)), keyChord(key, "major", "I")),
      choices: choices(rng, ans, distractors, 4),
      answer: ans,
      explanation: `That was <b>${ans}</b> - ${chosen.gloss}. In the exam you may answer with the Roman numerals (${chosen.pair[0]}-${chosen.pair[1]}), the technical names (${technicalName(chosen.pair[0])}, ${technicalName(chosen.pair[1])}), or the letter-name chords - all three are accepted.`,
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
  const DOMINANT_SEVENTH = [[3, "major"], [5, "perfect"], [7, "minor"]];
  const fifthAbove = (n) => M.transpose(n, 5, "perfect");
  const chordOn = (root, quality) => midis(M.chordTriad(root, quality));

  function modulationsForKey(key) {
    const sc = M.scale(key, "major");
    const alter = (n, delta) => M.spelled(n.letter, n.accidental + delta, n.octave);
    const dominantNote = M.spelledName(alter(sc[3], 1));
    const subdominantNote = M.spelledName(alter(sc[6], -1));
    const relativeMinorNote = M.spelledName(alter(sc[4], 1));
    const relativeMinorName = M.relativeMinorOf(key);
    const home = placeTonic(key, TONIC_FLOOR.major);
    const establish = midis(M.triad(key, "major", 1, 0, home.octave).concat([M.transpose(home, 8, "perfect")]));
    const dominant = fifthAbove(home);
    const subdominant = M.transpose(home, 4, "perfect");
    const relativeMinor = M.transpose(home, 3, "minor", -1);
    const move = (label, accidentalNote, chords) => ({ label, accidentalNote, play: function () {
      const a = audio();
      a.sequence(establish, 0.42, 0.4);
      later(function () { a.chord(chords[0], 0.9); }, 1900);
      later(function () { a.chord(chords[1], 1.1); }, 2850);
    } });
    return [
      move("Modulates to the dominant", dominantNote,
        [chordOn(fifthAbove(dominant), "major"), chordOn(dominant, "major")]),
      move("Modulates to the subdominant", subdominantNote,
        [midis(stack(home, DOMINANT_SEVENTH)), chordOn(subdominant, "major")]),
      move("Modulates to the relative minor", `${relativeMinorNote} (leading note of ${relativeMinorName} minor)`,
        [chordOn(fifthAbove(relativeMinor), "major"), chordOn(relativeMinor, "minor")]),
    ];
  }

  function modulationQuestion(rng) {
    const key = pick(rng, MAJOR_KEYS);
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
  const MINOR_START_KEYS = ["A", "E", "B", "D", "G"];
  const MINOR_START_FLOOR = M.spelled("G", 0, 3);

  // Names of a minor starting key and the keys and signal notes it modulates
  // through. A signal the key signature would flatten carries a natural sign.
  function minorStart(key) {
    const tonic = placeTonic(key, MINOR_START_FLOOR);
    const sig = M.keySignature(key, "minor");
    const signal = (n) => M.spelledName(n) + (n.accidental === 0 && M.keyAccidental(sig, n.letter) ? "♮" : "");
    const keyName = (n, mode) => `${M.spelledName(n)} ${mode}`;
    return {
      tonic,
      minor: keyName(tonic, "minor"),
      relative: keyName(M.transpose(tonic, 3, "minor"), "major"),
      dominant: keyName(fifthAbove(tonic), "minor"),
      subdominant: keyName(M.transpose(tonic, 4, "perfect"), "minor"),
      dominantSignal: signal(M.transpose(tonic, 4, "augmented")),
      subdominantSignal: signal(M.transpose(tonic, 3, "major")),
    };
  }
  function minorModulationQuestion(rng) {
    const k = minorStart(pick(rng, MINOR_START_KEYS));
    const t = k.tonic;
    const relative = M.transpose(t, 3, "minor");
    const dominant = fifthAbove(t);
    const subdominant = M.transpose(t, 4, "perfect");
    const moves = [
      { label: "Modulates to the relative major", chords: [chordOn(fifthAbove(relative), "major"), chordOn(relative, "major")],
        explanation: `Modulates to the <b>relative major</b> (${k.relative}), the minor's brighter partner a minor 3rd above. It shares the key signature, so no new accidental appears: the music just turns from dark to bright as it settles onto the major chord.` },
      { label: "Modulates to the dominant", chords: [chordOn(M.transpose(dominant, 4, "perfect", -1), "major"), chordOn(dominant, "minor")],
        explanation: `Modulates to the <b>dominant</b> (${k.dominant}). Listen for <b>${k.dominantSignal}</b>, the leading note of the new key and a sharpened 4th of ${k.minor}.` },
      { label: "Modulates to the subdominant", chords: [midis(stack(t, DOMINANT_SEVENTH)), chordOn(subdominant, "minor")],
        explanation: `Modulates to the <b>subdominant</b> (${k.subdominant}). The home tonic chord turns major with an added 7th: its <b>${k.subdominantSignal}</b> becomes the leading note of the new key, and the chord resolves like a dominant 7th onto ${k.subdominant}.` },
    ];
    const m = pick(rng, moves);
    const establish = midis(M.chordTriad(t, "minor").concat([M.transpose(t, 8, "perfect")]));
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
    const key = pick(rng, MAJOR_KEYS);
    const chosen = pick(rng, G8_CADENTIAL_PROGRESSIONS);
    const positions = positionsFor(rng, chosen.seq);
    const ans = positionedProgressionLabel(chosen.seq, positions);
    const distractors = G8_CADENTIAL_PROGRESSIONS.filter((p) => p !== chosen)
      .map((p) => positionedProgressionLabel(p.seq, positionsFor(rng, p.seq)));
    const audioChords = chosen.seq.map((r, i) => keyChord(key, "major", r, positions[i]));
    return {
      prompt: `Listen: the key chord of <b>${key} major</b> sounds first, then a three-chord progression ending with a cadence. Name the three chords in order, including each chord's position (root position, or first/second inversion).`,
      audio: playChordSequence(audioChords, keyChord(key, "major", "I")),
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
