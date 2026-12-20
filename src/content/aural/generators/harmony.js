/* content/aural/generators/harmony.js - question generators for the
 * aural-harmony strand: cadences, cadential chords and progressions, and
 * modulation.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
import M from "../../../music.js";
import helpers from "../../helpers.js";
import chordsData from "../../data/chords.js";
import auralHelpers from "../helpers.js";
import stimulus from "../stimulus.js";
import performance from "../performance.js";
import curriculum from "../../../core/curriculum-manifest.js";

const { pick, placeFrom, tieredChoices } = helpers;
const { auralAudio: audio, auralChoices: choices } = auralHelpers;
const { CADENCES } = chordsData;
const S = stimulus;

const { meta } = S;

// The key chord, a pause, then the passage: the order in which a cadence
// question is presented, so the key is set before the phrase begins.
function withKeyChord(tonicChord, stim, perf) {
  const rendered = performance.render(stim.score, perf);
  const lead = [{ at: 0, beats: 1.1, notes: tonicChord, vel: 0.6, sound: 1 }];
  const all = lead.concat(rendered.map((e) => Object.assign({}, e, { at: e.at + 1.8 })));
  return function () { audio().events(all, 1); };
}

const PHRASE_PERF = { tempo: { bpm: 88 }, articulation: "legato", dynamics: { level: "mf" } };
const CADENCE_DEGREES = { perfect: [5, 1], imperfect: [null, 5], interrupted: [5, 6], plagal: [4, 1] };
const POSITION_INVERSION = { a: 0, b: 1, c: 2 };

// A phrase-engine chord from a Roman numeral ("V7") and a position letter.
function chordFromRoman(roman, position) {
  return { degree: M.romanDegree(roman), seventh: /7$/.test(roman), inversion: POSITION_INVERSION[position || "a"] };
}

// A four-bar plan ending with the chords named by `romans`.
function planEnding(rng, romans) {
  const chords = romans.map((r) => chordFromRoman(r));
  const fillers = [1, 4, 6, 2].filter((d) => d !== chords[0].degree);
  const lead = [{ degree: 1 }];
  while (lead.length + chords.length < 4) lead.push({ degree: pick(rng, fillers) });
  return lead.concat(chords);
}

function cadenceOf(romans) {
  const last = M.romanDegree(romans[romans.length - 1]);
  if (last === 5) return "imperfect";
  if (last === 6) return "interrupted";
  return M.romanDegree(romans[romans.length - 2]) === 4 ? "plagal" : "perfect";
}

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

// Chord positions: a (root position), b (first inversion, 3rd in the bass)
// and c (second inversion, 5th in the bass).
const POSITIONS = ["a", "b", "c", "d"];
const POSITION_NAME = { a: "root position", b: "first inversion", c: "second inversion" };

// MIDI notes of the diatonic chord a Roman numeral ("ii", "V7") names in a
// key, in a position (root position when omitted).
function keyChord(key, mode, roman, position) {
  const build = /7$/.test(roman) ? M.seventh : M.triad;
  const inversion = POSITIONS.indexOf(position || "a");
  return midis(build(key, mode, M.romanDegree(roman), inversion, placeTonic(key, TONIC_FLOOR[mode]).octave));
}

const tonicOf = (key, mode) => keyChord(key, mode, M.romanNumeral(key, mode, 1));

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

// Whether a real cadence keeps to the chords the exam allows: root position
// at Grades 6 and 7; at Grade 8, the chord tokens of the listening manifest
// ("IIb", "V7a"). Positions come from each chord's sounding bass.
const G8_PARAMS = /** @type {{ chords: string[] }} */ (curriculum.LISTENING.find((t) => t.id === "aural-harmony.cadential-progression.g8").params);
const G8_CHORDS = new Set(G8_PARAMS.chords);
const DEGREE_NUMERAL = ["I", "II", "III", "IV", "V", "VI", "VII"];
// A real cadence from `pool`, each cadence type equally likely.
function realCadence(rng, pool) {
  const ex = S.pickByAnswer(rng, pool, (e) => e.facts.cadence.type);
  return { stim: S.excerptStimulus(ex), cadence: ex.facts.cadence };
}

function cadenceInSyllabus(cadence, grade) {
  return cadence.chords.every((c, i) => {
    if (grade < 8) return c.inversion === 0;
    const numeral = DEGREE_NUMERAL[M.romanDegree(cadence.romans[i]) - 1] + (c.pcs.length === 4 ? "7" : "");
    return c.pcs.length <= 4 && G8_CHORDS.has(numeral + "abc"[c.inversion]);
  });
}

// Shared cadence-ID generator: pick from the first `count` cadence types
// (perfect/imperfect at Grade 6, +interrupted at 7, +plagal at 8), in a
// major or minor key, as a phrase that ends on the cadence. At Grade 8 the
// chord before the cadence may stand in inversion, so recognising the
// cadence has to survive a moving bass. From the transfer stage the phrase is
// a real excerpt whose cadence a human analysis labels.
function auralCadenceQuestion(rng, count, grade) {
  const types = AURAL_CADENCES.slice(0, count).map((c) => c.type);
  const excerpts = S.excerpts.matching("cadence",
    (ex) => types.includes(ex.facts.cadence.type) && cadenceInSyllabus(ex.facts.cadence, grade));
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts));
  if (stage === "transfer") {
    const { stim, cadence } = realCadence(rng, excerpts);
    return cadenceAsked(rng, stim, cadence.key, cadence.mode, cadence.type, count);
  }
  const mode = rng.bool() ? "minor" : "major";
  const key = pick(rng, mode === "minor" ? MINOR_KEYS : MAJOR_KEYS);
  const type = pick(rng, types);
  const degrees = CADENCE_DEGREES[type];
  const approach = degrees[0] == null ? pick(rng, [1, 4, 2]) : degrees[0];
  const romans = [approach, degrees[1]].map((d) => (mode === "minor" && d === 2 ? 4 : d)).map((d) => (d === 5 ? "V" : M.romanNumeral(key, mode, d)));
  const plan = planEnding(rng, romans);
  if (count === 4 && rng.bool(0.5)) plan[1] = Object.assign({}, plan[1], { inversion: 1 });
  const stim = S.phrase(rng, { key, mode, plan, cadence: type, metre: pick(rng, ["3/4", "4/4"]), accompaniment: "block" });
  return cadenceAsked(rng, stim, key, mode, type, count);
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
// The Roman numerals of a pair or progression written for a major key, in
// `mode`. V and V7 stand in both modes, since a minor key takes its dominant
// from the harmonic minor.
function romansIn(key, mode, romans) {
  return romans.map((r) => (/^V7?$/.test(r) ? r : M.romanNumeral(key, mode, M.romanDegree(r))));
}

// The key chord, a pause, then `chords` one after another as a group; with
// `singly`, each chord again on its own with a pause after it, for naming.
function chordsAfterKeyChord(tonicChord, chords, singly) {
  const ev = (at, notes) => ({ at, beats: 1.1, notes, vel: 0.6, sound: 1 });
  const list = [ev(0, tonicChord)];
  let at = 2;
  chords.forEach((c) => { list.push(ev(at, c)); at += 1.3; });
  if (singly) chords.forEach((c) => { at += 2.5; list.push(ev(at, c)); });
  return function () { audio().events(list, 1); };
}

// The practice form of 7C(ii): the key chord, then a phrase whose closing two
// chords are named.
function g7ChordCadenceQuestion(rng) {
  const { stage, key, mode, chosen, stim } = g7Cadence(rng, ["major"]);
  const romans = romansIn(key, mode, chosen.pair);
  const ans = pairLabel(romans);
  const distractors = G7_CADENCE_PAIRS.filter((p) => p !== chosen).map((p) => pairLabel(romansIn(key, mode, p.pair)));
  const perf = stage === "transfer" ? { tempo: S.excerptTempo(stim.score) } : PHRASE_PERF;
  return {
    prompt: `Listen: the key chord of <b>${key} ${mode}</b> sounds first, then a phrase. Which two chords form the cadence at its end, in order?`,
    audio: withKeyChord(tonicOf(key, mode), stim, perf),
    meta: meta(stage, stim),
    choices: choices(rng, ans, distractors, 4),
    answer: ans,
    explanation: `That was <b>${ans}</b> - ${chosen.gloss}. In the exam you may answer with the Roman numerals (${romans[0]}-${romans[1]}), the technical names (${technicalName(romans[0])}, ${technicalName(romans[1])}), or the letter-name chords - all three are accepted.${S.credit(stim)}`,
  };
}

// A phrase closing on one of the Grade 7 cadence pairs: from the transfer
// stage a real excerpt in either mode, otherwise a generated phrase in one
// of `modes`.
function g7Cadence(rng, modes) {
  const real = S.excerpts.matching("cadence", (ex) => cadenceInSyllabus(ex.facts.cadence, 7) && g7PairOf(ex.facts.cadence));
  const stage = S.chooseStage(rng, 7, S.withTransfer(["generalise"], real));
  if (stage === "transfer") {
    const { stim, cadence } = realCadence(rng, real);
    return { stage, key: cadence.key, mode: cadence.mode, chosen: g7PairOf(cadence), stim };
  }
  const mode = pick(rng, modes);
  const key = pick(rng, mode === "minor" ? MINOR_KEYS : MAJOR_KEYS);
  const chosen = pick(rng, G7_CADENCE_PAIRS);
  const romans = romansIn(key, mode, chosen.pair);
  const stim = S.phrase(rng, { key, mode, plan: planEnding(rng, romans), cadence: cadenceOf(romans), metre: pick(rng, ["3/4", "4/4"]), accompaniment: "block" });
  return { stage, key, mode, chosen, stim };
}

// The Grade 7 pair a real cadence's two chords form, if any.
function g7PairOf({ key, mode, romans }) {
  return G7_CADENCE_PAIRS.find((p) => romansIn(key, mode, p.pair).join() === romans.join());
}

// exam-board 7C(i)-(ii): one phrase in a major or minor key whose cadence is
// named, then the two chords that formed it, played as a pair after the key
// chord. The cadence and the chords are the same.
function g7CadenceAndChords(rng) {
  const { stage, key, mode, chosen, stim } = g7Cadence(rng, ["major", "minor"]);
  const romans = romansIn(key, mode, chosen.pair);
  const type = cadenceOf(romans);
  const ans = pairLabel(romans);
  return {
    cadence: cadenceAsked(rng, stim, key, mode, type, 3),
    chords: {
      prompt: `The key chord of <b>${key} ${mode}</b> sounds, then the two chords that formed that cadence, as a pair. Name both chords, in order.`,
      audio: chordsAfterKeyChord(tonicOf(key, mode), romans.map((r) => keyChord(key, mode, r)), false),
      choices: choices(rng, ans, G7_CADENCE_PAIRS.filter((p) => p !== chosen).map((p) => pairLabel(romansIn(key, mode, p.pair))), 4),
      answer: ans,
      explanation: `That was <b>${ans}</b> - ${chosen.gloss}, the same two chords that closed the phrase.`,
      meta: meta(stage, stim),
    },
  };
}

// A cadence question on a phrase in `key` and `mode`, from the first
// `count` cadence types, with the key chord played first. A real excerpt
// plays at its own tempo and is credited.
function cadenceAsked(rng, stim, key, mode, type, count) {
  const pool = cadencesIn(key, mode).slice(0, count);
  const c = pool.find((x) => x.type === type);
  const real = stim.source.kind === "excerpt";
  const stage = real ? "transfer" : "generalise";
  return {
    prompt: `Listen: the key chord of <b>${key} ${mode}</b> sounds first, then a phrase. Which <strong>cadence</strong> ends it?`,
    audio: withKeyChord(tonicOf(key, mode), stim, real ? { tempo: S.excerptTempo(stim.score) } : PHRASE_PERF),
    choices: choices(rng, c.label, pool.map((x) => x.label), count),
    answer: c.label,
    explanation: c.explanation + S.credit(stim),
    meta: meta(stage, stim),
  };
}

// The note that signals each modulation is always the same scale degree
// relative to the starting key: a raised 4th announces the dominant's
// leading note, a lowered 7th (the 4th of the new key) announces the
// subdominant, and a raised 5th announces the relative minor's leading note.
//
// Each passage is two phrases: four bars that settle in the home key with a
// perfect cadence, then four that start on a chord the two keys share and
// close with a perfect cadence in the new key, so the signal note arrives as
// part of the harmony, the way it does in real modulating music.
const fifthAbove = (n) => M.transpose(n, 5, "perfect");
const asciiKey = (n) => M.spelledName(n, { unicode: false });

// The home phrase, then a phrase in `to` that opens on `pivot` (a chord of
// both keys, as a chord in the new key) and ends with a perfect cadence.
function modulatingPassage(rng, home, to, pivot) {
  const metre = pick(rng, ["3/4", "4/4"]);
  const a = S.phrase(rng, { key: home.key, mode: home.mode, metre, bars: 4, cadence: "perfect", accompaniment: "block" }).score;
  const middle = to.mode === "minor" ? 4 : pick(rng, [2, 4]);
  const plan = [pivot, { degree: middle }, { degree: 5 }, { degree: 1 }];
  const b = S.phrase(rng, { key: to.key, mode: to.mode, metre, plan, cadence: "perfect", accompaniment: "block",
    startNear: a.melody.notes[a.melody.notes.length - 1] }).score;
  return S.generated(S.joinScores([a, b]));
}

function modulationsForKey(key) {
  const sc = M.scale(key, "major");
  const alter = (n, delta) => M.spelled(n.letter, n.accidental + delta, n.octave);
  const home = M.parseSpelled(key, 4);
  return [
    { label: "Modulates to the dominant", relation: "dominant", accidentalNote: M.spelledName(alter(sc[3], 1)),
      to: { key: asciiKey(fifthAbove(home)), mode: "major" }, pivot: { degree: 4 } },
    { label: "Modulates to the subdominant", relation: "subdominant", accidentalNote: M.spelledName(alter(sc[6], -1)),
      to: { key: asciiKey(M.transpose(home, 4, "perfect")), mode: "major" }, pivot: { degree: 5, seventh: true } },
    { label: "Modulates to the relative minor", relation: "relative minor", accidentalNote: `${M.spelledName(alter(sc[4], 1))} (leading note of ${M.relativeMinorOf(key)} minor)`,
      to: { key: M.relativeMinorOf(key), mode: "minor" }, pivot: { degree: 1 } },
  ];
}

// The passage for a modulation question: from the transfer stage, a real
// excerpt whose modulation a human analysis labels and that starts in
// `mode`; otherwise a generated passage from one of `homeKeys`. `movesFor`
// lists the possible moves from a key, each with its `relation` and its
// `to` key and `pivot` for a generated passage; its second argument is the
// mode of the key a real passage moves to, since a minor key's dominant may
// be major or minor.
function modulationStimulus(rng, grade, mode, homeKeys, movesFor) {
  const excerpts = S.excerpts.matching("modulation", (ex) => ex.facts.modulation.from.mode === mode);
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts));
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.modulation.relation);
    const mod = ex.facts.modulation;
    const moves = movesFor(mod.from.key, mod.to.mode);
    const stim = S.excerptStimulus(ex);
    return { stage, stim, key: mod.from.key, moves, move: moves.find((x) => x.relation === mod.relation),
      perf: { tempo: S.excerptTempo(ex) } };
  }
  const key = pick(rng, homeKeys);
  const moves = movesFor(key);
  const move = pick(rng, moves);
  return { stage, stim: modulatingPassage(rng, { key, mode }, move.to, move.pivot), key, moves, move, perf: PHRASE_PERF };
}

const keyLabel = (key) => M.spelledName(M.parseSpelled(key, 4));

function modulationQuestion(rng, grade) {
  const { stage, stim, key, moves, move, perf } = modulationStimulus(rng, grade, "major", MAJOR_KEYS, modulationsForKey);
  const where = stage === "transfer" ? "after it changes key" : "in the second phrase";
  return {
    prompt: `Listen: this passage starts in <b>${keyLabel(key)} major</b>, then <strong>modulates</strong> (changes key). Where does it move to?`,
    audio: S.playable(stim, perf),
    choices: choices(rng, move.label, moves.map((x) => x.label), 3),
    answer: move.label,
    explanation: `${move.label}: listen for <b>${move.accidentalNote}</b> ${where}, the note that tells you the new key has arrived, confirmed by the perfect cadence that ends there. The dominant, the subdominant and the relative minor are the three most common moves from a major key.${S.credit(stim)}`,
    meta: meta(stage, stim),
    lead: { chord: keyChord(key, "major", "I") },
  };
}

// A passage that starts in a minor key and modulates to the relative major,
// the dominant (minor) or the subdominant (minor). The cadence's leading
// note is the tell: none for the relative major (it shares the key
// signature), the raised 4th of the home key for the dominant, and the raised
// 3rd of the home tonic (which turns into a dominant 7th) for the
// subdominant. Signals are spelled per key because MIDI alone cannot tell E♯
// from F.
const MINOR_START_KEYS = ["A", "E", "B", "D", "G"];

// Names of a minor starting key and the keys and signal notes it modulates
// through. A signal the key signature would flatten carries a natural sign.
function minorStart(key, dominantMode = "minor") {
  const tonic = M.parseSpelled(key, 4);
  const sig = M.keySignature(key, "minor");
  const signal = (n) => M.spelledName(n) + (n.accidental === 0 && M.keyAccidental(sig, n.letter) ? "♮" : "");
  const keyName = (n, mode) => `${M.spelledName(n)} ${mode}`;
  return {
    minor: keyName(tonic, "minor"),
    relative: keyName(M.transpose(tonic, 3, "minor"), "major"),
    relativeKey: asciiKey(M.transpose(tonic, 3, "minor")),
    dominant: keyName(fifthAbove(tonic), dominantMode),
    dominantKey: asciiKey(fifthAbove(tonic)),
    subdominant: keyName(M.transpose(tonic, 4, "perfect"), "minor"),
    subdominantKey: asciiKey(M.transpose(tonic, 4, "perfect")),
    dominantSignal: signal(M.transpose(tonic, 4, "augmented")),
    subdominantSignal: signal(M.transpose(tonic, 3, "major")),
  };
}
function minorMoves(key, dominantMode = "minor") {
  const k = minorStart(key, dominantMode);
  return [
    { label: "Modulates to the relative major", relation: "relative major", to: { key: k.relativeKey, mode: "major" }, pivot: { degree: 6 },
      explanation: `Modulates to the <b>relative major</b> (${k.relative}), the minor's brighter partner a minor 3rd above. It shares the key signature, so no new accidental appears: the music turns from dark to bright as it settles on its major tonic.` },
    { label: "Modulates to the dominant", relation: "dominant", to: { key: k.dominantKey, mode: dominantMode }, pivot: { degree: 4 },
      explanation: `Modulates to the <b>dominant</b> (${k.dominant}). Listen for <b>${k.dominantSignal}</b>, the leading note of the new key and a sharpened 4th of ${k.minor}.` },
    { label: "Modulates to the subdominant", relation: "subdominant", to: { key: k.subdominantKey, mode: "minor" }, pivot: { degree: 5, seventh: true },
      explanation: `Modulates to the <b>subdominant</b> (${k.subdominant}). Listen for <b>${k.subdominantSignal}</b>, the leading note of the new key: it raises the 3rd of the home tonic chord, which then leads onto ${k.subdominant} like a dominant 7th.` },
  ];
}

function minorModulationQuestion(rng, grade) {
  const { stage, stim, key, moves, move, perf } = modulationStimulus(rng, grade, "minor", MINOR_START_KEYS, minorMoves);
  return {
    prompt: `Listen: this passage starts in <b>${minorStart(key).minor}</b>, then <strong>modulates</strong>. Where does it move to?`,
    audio: S.playable(stim, perf),
    choices: rng.shuffle(moves.map((x) => x.label)),
    answer: move.label,
    explanation: move.explanation + S.credit(stim),
    meta: meta(stage, stim),
    lead: { chord: keyChord(key, "minor", "i") },
  };
}

function g6CadenceQuestion(rng) { return auralCadenceQuestion(rng, 2, 6); }
function g7CadenceQuestion(rng) { return auralCadenceQuestion(rng, 3, 7); }
function g7ModulationQuestion(rng) { return modulationQuestion(rng, 7); }

function g8CadenceQuestion(rng) { return auralCadenceQuestion(rng, 4, 8); }

// exam-board 8A(iii): name all three chords of a cadential progression (approach
// chord + the two cadence chords), drawn from the Grade 8 vocabulary. Each
// progression is written for a major key with its positions fixed, so its
// voice leading is idiomatic and its gloss names the cadence it forms.
const G8_CADENTIAL_PROGRESSIONS = [
  { seq: ["ii", "V", "I"], positions: "aaa", gloss: "a perfect cadence approached from the supertonic" },
  { seq: ["ii", "V", "I"], positions: "baa", gloss: "a perfect cadence approached from the supertonic in first inversion" },
  { seq: ["ii", "V7", "I"], positions: "baa", gloss: "a perfect cadence with a dominant 7th, approached from the supertonic in first inversion" },
  { seq: ["IV", "V", "I"], positions: "aaa", gloss: "a perfect cadence approached from the subdominant" },
  { seq: ["IV", "V7", "I"], positions: "aaa", gloss: "a perfect cadence with a dominant 7th, approached from the subdominant" },
  { seq: ["I", "V", "I"], positions: "baa", gloss: "a perfect cadence approached from the tonic in first inversion" },
  { seq: ["I", "V", "I"], positions: "caa", gloss: "a perfect cadence prepared by a cadential 6-4: the tonic in second inversion moves to the dominant over the same bass note" },
  { seq: ["I", "V7", "I"], positions: "caa", gloss: "a perfect cadence with a dominant 7th, prepared by a cadential 6-4 over the same bass note" },
  { seq: ["I", "IV", "V"], positions: "aaa", gloss: "an imperfect cadence approached from the tonic" },
  { seq: ["I", "IV", "V"], positions: "baa", gloss: "an imperfect cadence approached from the tonic in first inversion, the bass rising by step" },
  { seq: ["I", "ii", "V"], positions: "aaa", gloss: "an imperfect cadence approached from the tonic" },
  { seq: ["I", "ii", "V"], positions: "aba", gloss: "an imperfect cadence from the supertonic in first inversion" },
  { seq: ["vi", "ii", "V"], positions: "aba", gloss: "an imperfect cadence from the supertonic in first inversion, approached from the submediant" },
  { seq: ["IV", "I", "V"], positions: "aca", gloss: "an imperfect cadence through a cadential 6-4: the tonic in second inversion moves to the dominant over the same bass note" },
  { seq: ["ii", "I", "V"], positions: "bca", gloss: "an imperfect cadence through a cadential 6-4, approached from the supertonic in first inversion" },
  { seq: ["V", "I", "V"], positions: "baa", gloss: "an imperfect cadence approached from the dominant in first inversion, whose leading note in the bass rises to the tonic" },
  { seq: ["V", "I", "V"], positions: "cba", gloss: "an imperfect cadence approached from the dominant in second inversion, a passing chord whose bass rises by step to the tonic in first inversion" },
  { seq: ["IV", "V", "vi"], positions: "aaa", gloss: "an interrupted cadence approached from the subdominant" },
  { seq: ["ii", "V", "vi"], positions: "baa", gloss: "an interrupted cadence approached from the supertonic in first inversion" },
  { seq: ["I", "V", "vi"], positions: "caa", gloss: "an interrupted cadence prepared by a cadential 6-4 over the same bass note" },
  { seq: ["IV", "V7", "vi"], positions: "aaa", gloss: "an interrupted cadence with a dominant 7th, approached from the subdominant" },
  { seq: ["I", "IV", "I"], positions: "aaa", gloss: "a plagal cadence approached from the tonic" },
  { seq: ["I", "IV", "I"], positions: "baa", gloss: "a plagal cadence approached from the tonic in first inversion" },
  { seq: ["vi", "IV", "I"], positions: "aaa", gloss: "a plagal cadence approached from the submediant" },
];

// A minor key's supertonic is diminished, so there it stands only in first
// inversion.
const G8_PROGRESSIONS_IN = {
  major: G8_CADENTIAL_PROGRESSIONS,
  minor: G8_CADENTIAL_PROGRESSIONS.filter((p) => p.seq.every((r, i) => r !== "ii" || p.positions[i] === "b")),
};

function positionedProgressionLabel(seq, positions) {
  return seq.map((r, i) => positionedChordLabel(r, positions[i])).join(" - ");
}

// The Grade 8 progression a real cadence and the chord before it form, if
// any: each chord's pitch classes and position, and the cadence, match.
function g8ProgressionOf({ key, mode, type, approach, chords }) {
  if (!approach) return undefined;
  const heard = [approach, ...chords];
  const pcs = (notes) => [...new Set(notes.map((n) => n % 12))].sort((a, b) => a - b).join();
  return G8_PROGRESSIONS_IN[mode].find((p) => {
    const romans = romansIn(key, mode, p.seq);
    return cadenceOf(romans) === type && heard.every((c, i) =>
      "abc"[c.inversion] === p.positions[i] && pcs(keyChord(key, mode, romans[i], p.positions[i])) === pcs(c.pcs));
  });
}

// A cadential progression in a major or minor key, and the phrase it closes:
// from the transfer stage a real excerpt whose last three chords form one.
function g8Progression(rng) {
  const real = S.excerpts.matching("cadence", (ex) => g8ProgressionOf(ex.facts.cadence));
  const stage = S.chooseStage(rng, 8, S.withTransfer(["generalise"], real));
  if (stage === "transfer") {
    const { stim, cadence } = realCadence(rng, real);
    const { key, mode } = cadence;
    const chosen = g8ProgressionOf(cadence);
    const romans = romansIn(key, mode, chosen.seq);
    return { stage, key, mode, chosen, romans, type: cadence.type, stim, tonicChord: tonicOf(key, mode) };
  }
  const mode = rng.bool() ? "minor" : "major";
  const key = pick(rng, mode === "minor" ? MINOR_KEYS : MAJOR_KEYS);
  const chosen = pick(rng, G8_PROGRESSIONS_IN[mode]);
  const romans = romansIn(key, mode, chosen.seq);
  const type = cadenceOf(romans);
  const plan = [{ degree: 1 }].concat(romans.map((r, i) => chordFromRoman(r, chosen.positions[i])));
  const stim = S.phrase(rng, { key, mode, plan, cadence: type, metre: pick(rng, ["3/4", "4/4"]), accompaniment: "block" });
  return { stage, key, mode, chosen, romans, type, stim, tonicChord: tonicOf(key, mode) };
}

// Naming a progression's three chords with their positions: the answer,
// choices and explanation. Distractors ending with the same cadence come
// first, so the question turns on the chords and their positions.
function progressionNamed(rng, { key, mode, chosen, romans, type, stim }) {
  const ans = positionedProgressionLabel(romans, chosen.positions);
  const same = [], other = [];
  G8_PROGRESSIONS_IN[mode].forEach((p) => {
    const rs = romansIn(key, mode, p.seq);
    (cadenceOf(rs) === type ? same : other).push(positionedProgressionLabel(rs, p.positions));
  });
  return {
    choices: tieredChoices(rng, ans, [same, other]),
    answer: ans,
    explanation: `That was <b>${ans}</b> - ${chosen.gloss}. Follow the bass note of each chord: if it's the chord's root that's root position (a); the 3rd above the root is first inversion (b); the 5th above is second inversion (c). You may answer with Roman numeral + position letter (e.g. "Vb"), technical name + position (e.g. "dominant, first inversion"), or the letter-name chord + position - all are accepted.${S.credit(stim)}`,
  };
}

function g8ChordProgressionQuestion(rng) {
  const prog = g8Progression(rng);
  return Object.assign({
    prompt: `Listen: the key chord of <b>${prog.key} ${prog.mode}</b> sounds first, then a phrase. Name the <strong>last three chords</strong> in order, including each chord's position (root position, or first/second inversion).`,
    audio: withKeyChord(prog.tonicChord, prog.stim, prog.stage === "transfer" ? { tempo: S.excerptTempo(prog.stim.score) } : PHRASE_PERF),
    meta: meta(prog.stage, prog.stim),
  }, progressionNamed(rng, prog));
}

// exam-board 8A(ii)-(iii): the cadence ending a phrase, then the three chords
// of that cadential progression, played after the key chord in sequence and
// then one at a time.
function g8CadenceAndChords(rng) {
  const prog = g8Progression(rng);
  const { key, mode, tonicChord } = prog;
  const chords = prog.romans.map((r, i) => keyChord(key, mode, r, prog.chosen.positions[i]));
  return {
    cadence: cadenceAsked(rng, prog.stim, key, mode, prog.type, 4),
    chords: Object.assign({
      prompt: `The key chord of <b>${key} ${mode}</b> sounds, then the three chords that closed that phrase, in sequence and then one at a time. Name all three, with their positions.`,
      audio: chordsAfterKeyChord(tonicChord, chords, true),
      meta: meta(prog.stage, prog.stim),
    }, progressionNamed(rng, prog)),
  };
}
// exam-board 8C presents two passages, one starting major and one starting minor,
// so Grade 8 mixes the major-start and minor-start modulation stimuli.
function g8ModulationQuestion(rng) { return rng.bool() ? minorModulationQuestion(rng, 8) : modulationQuestion(rng, 8); }

const api = { g7ChordCadenceQuestion, g6CadenceQuestion, g7CadenceQuestion,
  g7ModulationQuestion, g8CadenceQuestion, g8ChordProgressionQuestion, g8ModulationQuestion,
  g7CadenceAndChords, g8CadenceAndChords, modulationQuestion, minorModulationQuestion };

export default api;
