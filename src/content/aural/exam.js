/* content/aural/exam.js - each grade's aural tests as a practical exam gives
 * them, for the exam simulation (core/aural-test.js).
 *
 * TESTS lists a grade's tests in order, transcribed from the Piano Practical
 * Grades qualification specification for 2025 and 2026 (aural requirements,
 * pp. 45-52), whose aural tests carry over unchanged from the syllabus before.
 * Each test is one or more parts. A part says:
 *
 *   task      what the candidate does, in a few words
 *   category  "listening", "performing" or "describing", the kind of task,
 *             kept with each answer in a result
 *   plays     how many times its music is played: the specification's
 *             count where it gives one, one where it does not, and none for a
 *             question asked about music already heard; for a set of echoes,
 *             how many times each phrase is played
 *   together  its playings run straight on from each other in one hearing,
 *             as the question's audio sounds them (a melody played twice
 *             over, or a phrase and then its changed version)
 *   again     the further chance the specification allows if needed:
 *             "replay" (hear it again before answering) or "attempt" (hear it
 *             again and answer again); either may lower the mark
 *   lead      the key chord, starting note and count-in come before its
 *             first playing
 *   prepare   time to look the music over, and sing it aloud, before singing
 *             it for the examiner
 *   features  for feature questions, what the examiner says the questions
 *             will be about before playing
 *
 * build(grade, seed) makes the parts' questions. A part holds one or more
 * `items`, each a Question tagged with the practice objective it exercises.
 * Items that the specification asks about one piece share it: the feature
 * questions, and the rhythm clapped back from that piece; a pulse and its
 * time; a cadence and the chords that form it. A part's `audio` plays its
 * music for choice items; a sung, clapped or tapped item plays its own.
 *
 * Default export: the module's API object.
 */
import O from "../../core/objectives.js";
import auralTest from "../../core/aural-test.js";
import rngApi from "../../core/rng.js";
import auralCurriculum from "./curriculum.js";
import rhythmGen from "./generators/rhythm.js";
import pitchGen from "./generators/pitch.js";
import harmonyGen from "./generators/harmony.js";
import featuresGen from "./generators/features.js";
import stimulus from "./stimulus.js";

const { CATEGORIES, AGAIN } = auralTest;
const [LISTENING, PERFORMING, DESCRIBING] = CATEGORIES;

const SIMPLE = ["2/4", "3/4", "4/4"];
const DESCRIBED_FROM = 4;
const WITH_COMPOUND = SIMPLE.concat(["6/8"]);

const FEATURE_NAMES = featuresGen.FEATURE_LABEL;

// Practice objectives by item kind; a feature's objective is its name at the
// grade, and Grade 5-7 style and period practise "style-devices".
const featureObjective = (feature, grade) => `aural-features.${feature === "style" ? "style-devices" : feature}.g${grade}`;

const specs = new Map();
auralCurriculum.auralGrades.forEach((g) => g.topics.forEach((topic) => {
  (topic.questions && topic.questions.objectives || []).forEach((spec) => specs.set(spec.id, { spec, topicId: topic.id, mayPlay: !!topic.mayPlay }));
}));

function tagged(objectiveId, q) {
  const found = specs.get(objectiveId);
  if (!found) throw new Error(`No aural objective ${objectiveId}`);
  const out = O.tag(O.present(q), found.spec);
  out.meta.topicId = found.topicId;
  return found.mayPlay ? auralCurriculum.allowPlaying(out) : out;
}

function part(fields) {
  return Object.assign({ plays: 1, together: false, again: null, lead: false, prepare: false, features: null, audio: null }, fields);
}

// --- Parts that stand alone ----------------------------------------------------

const performed = (task, objectiveId, generator, opts) => (rng) => [part(Object.assign({
  task, category: PERFORMING, items: [tagged(objectiveId, generator(rng))],
}, opts))];

const listened = (task, objectiveId, generator, opts) => (rng) => {
  const q = tagged(objectiveId, generator(rng));
  return [part(Object.assign({ task, category: LISTENING, items: [q], audio: q.audio }, opts))];
};

// --- Parts about one piece -----------------------------------------------------

// A pulse to join in with (clapped in the exam, tapped here), then, given the
// `metres` to choose from, the time it was in.
const pulseAndTime = (grade, generator, metres) => (rng) => {
  const pulse = generator(rng);
  const pulsePart = part({ task: metres ? "Tap the pulse, stressing the strong beats" : "Tap the pulse", category: PERFORMING,
    items: [tagged(`aural-rhythm.pulse.perform.g${grade}`, pulse)] });
  if (!metres) return [pulsePart];
  return [pulsePart, part({ task: "Say the time", category: LISTENING, plays: 0,
    items: [tagged(`aural-rhythm.metre.identify.g${grade}`, rhythmGen.metreAskedQuestion(rng, `${pulse.micTask.beatsPerBar}/4`, metres))] })];
};

// Two features: the first from `firsts`, the second from `seconds`, never the
// same feature twice and never a pair one piece cannot carry.
function chooseFeatures(rng, firsts, seconds) {
  const first = rng.pick(firsts);
  return [first, rng.pick(seconds.filter((f) => f !== first && !featuresGen.clash(first, f)))];
}

// Excerpts with a clap-back extract, by the score they come from.
function clapsByFile(metres) {
  const byFile = new Map();
  stimulus.excerpts.matching("clap", (ex) => metres.includes(ex.facts.clap.metre) && rhythmGen.clappable(ex.facts.clap.bars))
    .forEach((ex) => {
      const file = ex.provenance.file;
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push(ex);
    });
  return byFile;
}

// The piece for a features test, as { piece, features, clap }. With
// `clapMetres` the rhythm of an extract from the same piece is clapped back
// afterwards, so a real excerpt needs a clap-back extract from its score.
// Feature pairs that no piece can carry (style and period with no excerpt
// to hand) are redrawn.
function featurePiece(rng, grade, pickFeatures, metres, clapMetres) {
  const claps = clapMetres ? clapsByFile(clapMetres) : null;
  const accept = claps ? (ex) => claps.has(ex.provenance.file) : null;
  for (let tries = 0; tries < 40; tries++) {
    const features = pickFeatures(rng);
    const p = featuresGen.piece(rng, grade, features, metres, { accept, pickBy: features.includes("style") ? "style" : features[0] });
    if (!p) continue;
    if (!clapMetres) return { piece: p, features, clap: null };
    const clapEx = p.stim.source.kind === "excerpt" ? rng.pick(claps.get(p.stim.source.excerpt.provenance.file)) : null;
    const clap = rhythmGen.pieceClapQuestion(rng, p, clapEx);
    if (clap) return { piece: p, features, clap };
  }
  throw new Error(`No piece for the Grade ${grade} feature questions`);
}

// Questions about two features of one piece (one at the Initial Grade), named
// before it plays; with `clapMetres`, then clapping the rhythm of an extract
// from it and saying its time.
const featureTest = (grade, pickFeatures, opts) => (rng) => {
  const o = opts || {};
  const metres = o.metres || SIMPLE;
  const { piece, features, clap } = featurePiece(rng, grade, pickFeatures, metres, o.clapMetres);
  const objective = (f) => (grade === 0 ? "aural-features.identify.g0" : featureObjective(f, grade));
  // From Grade 4 the candidate describes the features in their own words,
  // so they are answered together as one description.
  const items = grade >= DESCRIBED_FROM
    ? [tagged(objective(features[features.length - 1]), featuresGen.describeAsked(rng, piece, features))]
    : features.map((f) => tagged(objective(f), featuresGen.ask(rng, piece, f)));
  const parts = [part({
    task: features.length > 1 ? "Answer questions on two features" : "Answer a question on one feature",
    category: DESCRIBING, features, audio: featuresGen.pieceAudio(piece), items,
  })];
  if (clap) {
    const clapMetre = clap.micTask.metre;
    parts.push(
      part({ task: "Clap the rhythm of an extract", category: PERFORMING, plays: 2,
        items: [tagged(`aural-rhythm.clap-metre.perform.g${grade}`, clap)] }),
      part({ task: "Say the time", category: LISTENING, plays: 0,
        items: [tagged(grade >= 7 ? "aural-rhythm.metre-six-eight.g7" : `aural-rhythm.metre.identify.g${grade}`,
          rhythmGen.metreAskedQuestion(rng, clapMetre, o.clapMetres))] }));
  }
  return parts;
};

// A cadence, then the chords that formed it.
const cadenceAndChords = (grade, generator, chordsTask) => (rng) => {
  const { cadence, chords } = generator(rng);
  const cadenceId = `aural-harmony.cadence.identify.g${grade}`;
  const chordsId = grade === 7 ? "aural-harmony.cadence-chords.g7" : "aural-harmony.cadential-progression.g8";
  return [
    part({ task: "Name the cadence", category: LISTENING, plays: 2, items: [tagged(cadenceId, cadence)], audio: cadence.audio }),
    part({ task: chordsTask, category: LISTENING, items: [tagged(chordsId, chords)], audio: chords.audio }),
  ];
};

// Two clap-back echoes in one time, counted in once.
function echoClaps(rng) {
  const beats = rng.pick([3, 4]);
  return [1, 2].map((n) => part({ task: `Clap back rhythm ${n} of 2`, category: PERFORMING, lead: n === 1,
    items: [tagged("aural-rhythm.echo.perform.g0", rhythmGen.g0EchoClapQuestion(rng, beats))] }));
}

// Two modulating passages, one starting in a major key and one in a minor
// key, each after its own key chord.
function modulations(rng) {
  return [harmonyGen.modulationQuestion, harmonyGen.minorModulationQuestion].map((generator, i) => {
    const q = tagged("aural-harmony.modulation.g8", generator(rng, 8));
    return part({ task: `Name the modulation in passage ${i + 1} of 2`, category: LISTENING, lead: true, items: [q], audio: q.audio });
  });
}

// --- Each grade's tests ---------------------------------------------------------

const test = (id, title, build) => Object.freeze({ id, title, build });

const ALL_FEATURES = featuresGen.FEATURES;
const fixed = (list) => () => list.slice();

const TESTS = Object.freeze({
  0: [
    test("A", "Join in with the pulse", pulseAndTime(0, rhythmGen.g0PulseClapQuestion, null)),
    test("B", "Clap back two rhythms", echoClaps),
    test("C", "Sing back two phrases", performed("Sing back two phrases", "aural-pitch.echo.perform.g0", pitchGen.g0EchoSingQuestion, { lead: true })),
    test("D", "One feature", featureTest(0, (rng) => [rng.pick(["dynamics", "articulation"])])),
  ],
  1: [
    test("A", "Pulse and time", pulseAndTime(1, rhythmGen.g1PulseTapQuestion, ["2/4", "3/4"])),
    test("B", "Sing back three phrases", performed("Sing back three phrases", "aural-pitch.echo.perform.g1", pitchGen.g1EchoMelodyQuestion, { lead: true })),
    test("C", "Spot where a note changes", listened("Say where the note changed", "aural-pitch.change-location.g1", pitchGen.g1SpotChangeQuestion, { plays: 2, together: true, again: AGAIN.REPLAY, lead: true })),
    test("D", "Two features", featureTest(1, fixed(["dynamics", "articulation"]))),
  ],
  2: [
    test("A", "Pulse and time", pulseAndTime(2, rhythmGen.g1PulseTapQuestion, ["2/4", "3/4"])),
    test("B", "Sing back three phrases", performed("Sing back three phrases", "aural-pitch.echo.perform.g2", pitchGen.g2EchoMelodyQuestion, { lead: true })),
    test("C", "Spot a pitch or rhythm change", listened("Say what changed", "aural-pitch.change-type.g2", pitchGen.g2ChangeTypeQuestion, { plays: 2, together: true, again: AGAIN.REPLAY, lead: true })),
    test("D", "Two features", featureTest(2, (rng) => [rng.pick(["dynamics", "articulation"]), "tempo"])),
  ],
  3: [
    test("A", "Pulse and time", pulseAndTime(3, rhythmGen.g3PulseTapQuestion, SIMPLE)),
    test("B", "Sing back three phrases", performed("Sing back three phrases", "aural-pitch.echo.perform.g3", pitchGen.g3EchoMelodyQuestion, { lead: true })),
    test("C", "Spot a pitch or rhythm change", listened("Say what changed", "aural-pitch.change-type.g3", pitchGen.g3ChangeTypeQuestion, { plays: 2, together: true, again: AGAIN.REPLAY, lead: true })),
    test("D", "Two features", featureTest(3, (rng) => [rng.pick(["dynamics", "articulation", "tempo"]), "tonality"])),
  ],
  4: [
    test("A", "Sing or play a melody from memory", performed("Sing or play the melody back", "aural-pitch.memory.perform.g4", pitchGen.g4MemorySingQuestion, { plays: 2, together: true, again: AGAIN.ATTEMPT, lead: true })),
    test("B", "Sight-sing five notes", performed("Sing the notes", "aural-pitch.sight-sing.perform.g4", pitchGen.g4SightSingQuestion, { lead: true })),
    test("C", "Features, then clap the rhythm", featureTest(4, (rng) => [rng.pick(["dynamics", "articulation", "tempo", "tonality"]), "character"], { clapMetres: SIMPLE })),
  ],
  5: [
    test("A", "Sing or play a melody from memory", performed("Sing or play the melody back", "aural-pitch.memory.perform.g5", pitchGen.g5MemorySingQuestion, { plays: 2, together: true, again: AGAIN.ATTEMPT, lead: true })),
    test("B", "Sight-sing six notes", performed("Sing the notes", "aural-pitch.sight-sing.perform.g5", pitchGen.g5SightSingQuestion, { lead: true })),
    test("C", "Features, then clap the rhythm", featureTest(5, (rng) => [rng.pick(["dynamics", "articulation", "tempo", "tonality", "character"]), "style"], { clapMetres: SIMPLE })),
  ],
  6: [
    test("A", "Sing or play back the upper part", performed("Sing or play the upper part back", "aural-pitch.echo-upper.perform.g6", pitchGen.g6EchoTwoPartQuestion, { plays: 2, again: AGAIN.ATTEMPT, lead: true })),
    test("B", "Sight-sing with an accompaniment", performed("Sing the melody", "aural-pitch.sight-sing.perform.g6", pitchGen.g6SightSingQuestion, { again: AGAIN.ATTEMPT, lead: true, prepare: true })),
    test("C", "Name the cadence", listened("Name the cadence", "aural-harmony.cadence.identify.g6", harmonyGen.g6CadenceQuestion, { plays: 2 })),
    test("D", "Features, then clap the rhythm", featureTest(6, (rng) => chooseFeatures(rng, ["texture", "structure"], ALL_FEATURES),
      { clapMetres: SIMPLE })),
  ],
  7: [
    test("A", "Sing or play back the lower part", performed("Sing or play the lower part back", "aural-pitch.echo-lower.perform.g7", pitchGen.g7EchoTwoPartQuestion, { plays: 2, again: AGAIN.ATTEMPT, lead: true })),
    test("B", "Sight-sing the upper part", performed("Sing the upper part", "aural-pitch.sight-sing-upper.perform.g7", pitchGen.g7SightSingQuestion, { again: AGAIN.ATTEMPT, lead: true, prepare: true })),
    test("C", "Cadence, chords and modulation", (rng) => cadenceAndChords(7, harmonyGen.g7CadenceAndChords, "Name the two chords")(rng)
      .concat(listened("Name the modulation", "aural-harmony.modulation.g7", harmonyGen.g7ModulationQuestion, { lead: true })(rng))),
    test("D", "Features, then clap the rhythm", featureTest(7, (rng) => chooseFeatures(rng, ALL_FEATURES, ALL_FEATURES),
      { metres: WITH_COMPOUND, clapMetres: WITH_COMPOUND })),
  ],
  8: [
    test("A", "Lowest part, cadence and chords", (rng) => performed("Sing or play the lowest part back", "aural-pitch.echo-lowest.perform.g8", pitchGen.g8EchoThreePartQuestion, { plays: 2, again: AGAIN.ATTEMPT, lead: true })(rng)
      .concat(cadenceAndChords(8, harmonyGen.g8CadenceAndChords, "Name the three chords")(rng))),
    test("B", "Sight-sing the lower part", performed("Sing the lower part", "aural-pitch.sight-sing-lower.perform.g8", pitchGen.g8SightSingQuestion, { again: AGAIN.ATTEMPT, lead: true, prepare: true })),
    test("C", "Two modulations", modulations),
    test("D", "Describe the piece", (rng) => {
      const q = tagged("aural-features.describe-multiple.g8", featuresGen.describeFeaturesQuestion(8)(rng));
      return [part({ task: "Describe its features", category: DESCRIBING, items: [q], audio: q.audio })];
    }),
  ],
});

const grades = () => Object.keys(TESTS).map(Number);

// A grade's tests with their parts and questions, the same for the same seed
// and excerpt data, and the seed they were built from.
function build(grade, seed) {
  const tests = TESTS[grade];
  if (!tests) throw new Error(`No aural tests for grade ${grade}`);
  const rng = rngApi.create(seed);
  return { seed: rng.seed, tests: tests.map((t) => ({ id: t.id, title: t.title, parts: t.build(rng) })) };
}

const api = { TESTS, CATEGORIES, AGAIN, LISTENING, PERFORMING, DESCRIBING, FEATURE_NAMES, grades, build };

export default api;
