/* content/aural/generators/features.js - question generators for the
 * aural-features strand: dynamics, articulation, tempo, tonality, texture,
 * structure, character and style.
 *
 * Every question here is about music in context, so each plays a harmonised
 * phrase or a public-domain excerpt (content/aural/stimulus.js), never a bare
 * scale. The feature asked about is set by the performance or is a fact of the
 * excerpt; every other parameter is drawn independently of the answer, so
 * tempo, register or loudness cannot give it away.
 *
 * Generators are built per grade, since the mix of generated and real music
 * shifts with the grade. Each takes the seeded rng and returns a Question
 * (see core/validate.js) whose meta.stimulus records its class and stage.
 */
import M from "../../../music.js";
import helpers from "../../helpers.js";
import auralHelpers from "../helpers.js";
import stimulus from "../stimulus.js";
import auralData from "../data.js";

const { pick } = helpers;
const { auralAudio: audio, auralGen, auralChoices: choices } = auralHelpers;
const S = stimulus;
const { MULTI_PART_SPEC } = auralData;

const TEMPO_BPM = { slow: 60, moderate: 92, fast: 132 };

const { meta } = S;

// Performance settings unrelated to the question, drawn from the rng so
// they vary freely and never track the answer.
function freeTempo(rng) { return { bpm: rng.int(80, 116) }; }
function freeArticulation(rng) { return pick(rng, ["legato", "detached"]); }
function freeLevel(rng) { return pick(rng, ["mp", "mf"]); }

// A short credit naming the excerpt, for the explanation (never the prompt,
// where a composer's name could give away a style or period answer).
function creditLine(stim) {
  const c = S.credit(stim);
  return c ? ` ${c}` : "";
}

// --- Dynamics ----------------------------------------------------------------

const LOUD = "Loud (forte)";
const QUIET = "Quiet (piano)";
const CRESC = "Getting louder (crescendo)";
const DIM = "Getting quieter (diminuendo)";
const SUDDEN_LOUDER = "Suddenly louder (subito forte)";
const SUDDEN_QUIETER = "Suddenly quieter (subito piano)";
const SUDDEN = "Sudden";
const GRADUAL = "Gradual";

// What a dynamics question may ask at each grade: loud or quiet ("level"),
// whether a change was sudden or gradual ("manner"), and which way a gradual
// change went ("direction"). The specification limits the Initial Grade to
// loud or quiet and Grades 1-3 to loud or quiet or a sudden or gradual
// change; from Grade 4 it names dynamics without limits.
const DYNAMICS_ASKS = Object.freeze({
  0: ["level"],
  1: ["level", "manner"],
  2: ["level", "manner"],
  3: ["level", "manner"],
  4: ["level", "direction", "manner"],
  5: ["level", "direction", "manner"],
  6: ["level", "direction", "manner"],
  7: ["level", "direction", "manner"],
  8: ["level", "direction", "manner"],
});

// Whether a grade's dynamics questions ask about changes, sudden or gradual.
const asksChange = (grade) => DYNAMICS_ASKS[grade].includes("manner");

// Whether `d` ({ level, change }) answers a dynamics question at `grade`
// surely: a clear loud or quiet throughout, or a change the grade asks about.
function dynamicsKnown(d, grade) {
  if (!d) return false;
  return d.change ? asksChange(grade) : d.level === "p" || d.level === "f";
}

const isLoudLevel = (level) => level === "f" || level === "ff";

function levelExplanation(isLoud) {
  return isLoud
    ? `That was <b>forte</b> (<em>f</em>): loud throughout. The marking appears where a loud passage begins.`
    : `That was <b>piano</b> (<em>p</em>): quiet throughout. The marking appears where a quiet passage begins.`;
}

function changeExplanation(grow) {
  return `That was a <b>${grow ? "crescendo" : "diminuendo"}</b>: the music grew ${grow ? "louder" : "quieter"} <em>gradually</em> as the phrase went on (marked ${grow ? "<em>cresc.</em> or a widening hairpin &lt;" : "<em>dim.</em>/<em>decresc.</em> or a narrowing hairpin &gt;"}), not in one sudden step.`;
}

function suddenExplanation(up) {
  return `That was a <b>sudden</b> change: partway through, at a bar line, the music jumped straight to ${up ? "loud" : "quiet"} with no build-up in between. A composer can ask for this with <em>${up ? "subito forte" : "subito piano"}</em> (<em>subito</em> is Italian for suddenly) or simply by writing the new marking.`;
}

// A change of loudness `d` ({ level, change, to }) described as sudden or
// gradual.
function mannerExplanation(d) {
  return d.change === "sudden" ? suddenExplanation(isLoudLevel(d.to)) : changeExplanation(d.change === "cresc");
}

// A change from `level` to `to`, sudden or gradual. A sudden change comes at
// the bar line nearest halfway.
function dynamicChange(rng, level, to, up, sudden) {
  return sudden
    ? { level, change: "sudden", to, from: 0.5 }
    : { level, change: up ? "cresc" : "dim", to, from: rng.pick([0, 0.25]) };
}

// The loudness a change starting at `level` rises (`up`) or falls to.
function changeTarget(level, up) {
  if (up) return level === "f" ? "ff" : "f";
  return level === "p" ? "pp" : "p";
}

// How to play an excerpt's dynamics fact: a sudden change jumps to its
// marked level, a gradual one moves a step past where it started.
function excerptDynamics(d) {
  if (!d) return { level: "mf" };
  if (!d.change) return { level: d.level };
  const to = d.change === "sudden" ? d.to : changeTarget(d.level, d.change === "cresc");
  return { level: d.level, change: d.change, to, from: d.from || 0 };
}

function levelQuestion(rng, grade) {
  const excerpts = S.excerpts.matching("dynamics", (ex) => ["p", "f"].indexOf(ex.facts.dynamics.level) !== -1 && !ex.facts.dynamics.change);
  const allowed = S.withTransfer(["discriminate", "generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
  const stage = S.chooseStage(rng, grade, allowed);
  if (stage === "discriminate") {
    const [a, b] = S.twins(rng, {}, {}, {});
    const refLoud = rng.bool();
    const loud = rng.bool();
    const shared = { tempo: freeTempo(rng), articulation: freeArticulation(rng) };
    const ans = loud ? LOUD : QUIET;
    return {
      prompt: `Listen: first the tune is played <strong>${refLoud ? "loud (forte)" : "quiet (piano)"}</strong>. Then it is played again. Is the <strong>second</strong> playing loud or quiet?`,
      audio: S.playableSequence([
        { stimulus: a, perf: Object.assign({ dynamics: { level: refLoud ? "f" : "p" } }, shared) },
        { stimulus: b, perf: Object.assign({ dynamics: { level: loud ? "f" : "p" } }, shared) },
      ]),
      choices: choices(rng, ans, [LOUD, QUIET], 2),
      answer: ans,
      explanation: `The second playing was <b>${loud ? "forte" : "piano"}</b>, ${loud ? "loud" : "quiet"}${loud === refLoud ? ", the same as the first" : ", the opposite of the first"}. Nothing else changed: same notes, same speed, same touch. Loudness on its own is the feature called <em>dynamics</em>.`,
      meta: meta(stage, a),
    };
  }
  const loud = rng.bool();
  let stim, level;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.dynamics.level);
    stim = S.excerptStimulus(ex);
    level = ex.facts.dynamics.level;
  } else {
    stim = S.phrase(rng, {});
    level = stage === "introduce" ? (loud ? "ff" : "pp") : (loud ? "f" : "p");
  }
  const isLoud = isLoudLevel(level);
  const ans = isLoud ? LOUD : QUIET;
  return {
    prompt: `Listen: is this music <strong>loud</strong> or <strong>quiet</strong>?`,
    audio: S.playable(stim, { dynamics: { level }, tempo: stage === "transfer" ? S.excerptTempo(stim.score) : freeTempo(rng), articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [LOUD, QUIET], 2),
    answer: ans,
    explanation: levelExplanation(isLoud)
      + (stage === "transfer" ? ` The composer marked this passage <em>${level}</em>.` : "") + creditLine(stim),
    meta: meta(stage, stim),
  };
}

function changeQuestion(rng, grade) {
  const excerpts = S.excerpts.matching("dynamics", (ex) => ex.facts.dynamics.change === "cresc" || ex.facts.dynamics.change === "dim");
  const allowed = S.withTransfer(["generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
  const stage = S.chooseStage(rng, grade, allowed);
  let stim, d, tempo;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.dynamics.change);
    stim = S.excerptStimulus(ex);
    d = excerptDynamics(ex.facts.dynamics);
    tempo = S.excerptTempo(ex);
  } else {
    stim = S.phrase(rng, {});
    const up = rng.bool();
    const [quiet, loud] = stage === "introduce" ? ["pp", "ff"] : ["p", "f"];
    d = { level: up ? quiet : loud, change: up ? "cresc" : "dim", to: up ? loud : quiet, from: stage === "introduce" ? 0 : rng.pick([0, 0.25]) };
    tempo = freeTempo(rng);
  }
  const grow = d.change === "cresc";
  const ans = grow ? CRESC : DIM;
  return {
    prompt: `Listen: does this music get <strong>louder</strong> or <strong>quieter</strong>?`,
    audio: S.playable(stim, { dynamics: d, tempo, articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [CRESC, DIM], 2),
    answer: ans,
    explanation: changeExplanation(grow) + creditLine(stim),
    meta: meta(stage, stim),
  };
}

// A change of loudness, sudden or gradual and either way: from the transfer
// stage a real excerpt whose marks change its level.
function mannerQuestion(rng, grade) {
  const excerpts = S.excerpts.matching("dynamics", (ex) => ["cresc", "dim", "sudden"].includes(ex.facts.dynamics.change));
  const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts));
  let stim, d, tempo;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, (e) => mannerValue(e.facts.dynamics));
    stim = S.excerptStimulus(ex);
    d = excerptDynamics(ex.facts.dynamics);
    tempo = S.excerptTempo(ex);
  } else {
    stim = S.phrase(rng, {});
    const up = rng.bool();
    const [quiet, loud] = stage === "introduce" ? ["pp", "ff"] : ["p", "f"];
    d = dynamicChange(rng, up ? quiet : loud, up ? loud : quiet, up, rng.bool());
    if (stage === "introduce") d.from = 0;
    tempo = freeTempo(rng);
  }
  const ans = mannerValue(d);
  return {
    prompt: `Listen: the loudness of this music changes. Is the change <strong>sudden</strong> or <strong>gradual</strong>?`,
    audio: S.playable(stim, { dynamics: d, tempo, articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [SUDDEN, GRADUAL], 2),
    answer: ans,
    explanation: mannerExplanation(d) + creditLine(stim),
    meta: meta(stage, stim),
  };
}

const DYNAMICS_QUESTION = { level: levelQuestion, direction: changeQuestion, manner: mannerQuestion };

function dynamicsQuestion(grade) {
  return function (rng) {
    return DYNAMICS_QUESTION[pick(rng, DYNAMICS_ASKS[grade])](rng, grade);
  };
}

// --- Articulation ------------------------------------------------------------

const LEGATO = "Smooth (legato)";
const STACCATO = "Detached (staccato)";

function articulationExplanation(legato) {
  return legato
    ? `That was <b>legato</b>: each note flows into the next with no gap. A slur (a curved line over the notes) asks for this.`
    : `That was <b>staccato</b>: each note is short, with a little silence after it. Dots above or below the noteheads ask for this.`;
}

function articulationQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("articulation", (ex) => ex.facts.articulation === "legato" || ex.facts.articulation === "staccato");
    const allowed = S.withTransfer(["discriminate", "generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
    const stage = S.chooseStage(rng, grade, allowed);
    const level = freeLevel(rng);
    if (stage === "discriminate") {
      const [a, b] = S.twins(rng, {}, {}, {});
      const refLegato = rng.bool();
      const legato = rng.bool();
      const tempo = freeTempo(rng);
      const ans = legato ? LEGATO : STACCATO;
      return {
        prompt: `Listen: first the tune is played <strong>${refLegato ? "smoothly (legato)" : "detached (staccato)"}</strong>. Then it is played again. Is the <strong>second</strong> playing smooth or detached?`,
        audio: S.playableSequence([
          { stimulus: a, perf: { articulation: refLegato ? "legato" : "staccato", tempo, dynamics: { level } } },
          { stimulus: b, perf: { articulation: legato ? "legato" : "staccato", tempo, dynamics: { level } } },
        ]),
        choices: choices(rng, ans, [LEGATO, STACCATO], 2),
        answer: ans,
        explanation: `The second playing was <b>${legato ? "legato" : "staccato"}</b>${legato === refLegato ? ", the same as the first" : ", the opposite of the first"}: ${legato ? "each note joined to the next" : "each note clipped short, with silence after it"}. Same notes, same speed: only the <em>articulation</em> can differ.`,
        meta: meta(stage, a),
      };
    }
    let stim, articulation;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.articulation);
      stim = S.excerptStimulus(ex);
      articulation = ex.facts.articulation;
    } else {
      stim = S.phrase(rng, {});
      articulation = rng.bool() ? "legato" : "staccato";
    }
    const legato = articulation === "legato";
    const ans = legato ? LEGATO : STACCATO;
    return {
      prompt: `Listen: are these notes played <strong>smoothly</strong> or <strong>detached</strong>?`,
      audio: S.playable(stim, { articulation, tempo: stage === "transfer" ? S.excerptTempo(stim.score) : freeTempo(rng), dynamics: { level } }),
      choices: choices(rng, ans, [LEGATO, STACCATO], 2),
      answer: ans,
      explanation: articulationExplanation(legato)
        + (stage === "transfer" ? ` The composer's markings in this passage ask for ${legato ? "slurred, legato" : "staccato"} playing.` : "") + creditLine(stim),
      meta: meta(stage, stim),
    };
  };
}

// --- Tempo -------------------------------------------------------------------

const TEMPO_LABEL = { accel: "Getting faster", rit: "Getting slower", steady: "Staying the same" };
const TEMPO_EXPLANATION = {
  accel: `That was an <b>accelerando</b> (<em>accel.</em>): partway through, the beat began to come gradually sooner.`,
  rit: `That was a <b>ritardando</b> (<em>rit.</em>): partway through, the beat began to stretch out, gradually slowing.`,
  steady: `The tempo stayed <b>steady</b>: the beat kept the same speed from start to finish, even where the notes were shorter or longer.`,
};

const tempoMarked = (marking) => ` The score marks it <em>${marking}</em>.`;

function tempoQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("tempoChange");
    const allowed = S.withTransfer(["generalise"], excerpts);
    const stage = S.chooseStage(rng, grade, allowed);
    let stim, change, from, bpm;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.tempoChange.change);
      stim = S.excerptStimulus(ex);
      change = ex.facts.tempoChange.change;
      from = ex.facts.tempoChange.from || 0;
      bpm = S.excerptTempo(ex).bpm;
    } else {
      stim = S.phrase(rng, { bars: 8 });
      change = pick(rng, ["accel", "rit", "steady"]);
      from = 0.4;
      bpm = rng.int(84, 108);
    }
    const ans = TEMPO_LABEL[change];
    return {
      prompt: `Listen: is the <strong>tempo</strong> (speed) getting faster, getting slower, or staying the same?`,
      audio: S.playable(stim, { tempo: { bpm, change, from, amount: 0.4 }, articulation: freeArticulation(rng), dynamics: { level: freeLevel(rng) } }),
      choices: choices(rng, ans, Object.values(TEMPO_LABEL), 3),
      answer: ans,
      explanation: TEMPO_EXPLANATION[change] + (stage === "transfer" ? tempoMarked(stim.facts.tempoChange.marking) : "") + creditLine(stim),
      meta: meta(stage, stim),
    };
  };
}

// --- Tonality ----------------------------------------------------------------

// Spelled name of a key's tonic and of the 3rd above it.
function tonicAndThird(key, mode) {
  const sc = M.scale(key, mode === "minor" ? "naturalMinor" : "major");
  return { tonic: M.spelledName(sc[0]), third: M.spelledName(sc[2]) };
}

function tonalityEvidence(facts) {
  const { tonic, third } = tonicAndThird(facts.key, facts.mode);
  const cadence = facts.cadence === "perfect"
    ? ` The closing chords, the dominant then the tonic, make a perfect cadence that confirms ${tonic} as home.` : "";
  return `The music keeps returning to <b>${tonic}</b>, its home note.${cadence} The 3rd above ${tonic} is <b>${third}</b>, ${facts.mode === "minor" ? "a <b>minor</b> 3rd (three semitones)" : "a <b>major</b> 3rd (four semitones)"}, and that 3rd is what makes the key ${facts.mode}.`;
}

// The key of an excerpt with a tonality fact, confirmed by a perfect cadence.
function excerptKey(ex) {
  const k = S.excerpts.tonalKey(ex);
  return { key: k.key, mode: k.mode, cadence: "perfect" };
}

function tonalityQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("tonality", (ex) => !!S.excerpts.tonalKey(ex));
    const allowed = S.withTransfer(["discriminate", "generalise"].concat(grade <= 3 ? ["introduce"] : []), excerpts);
    const stage = S.chooseStage(rng, grade, allowed);
    const perf = { tempo: freeTempo(rng), articulation: freeArticulation(rng), dynamics: { level: freeLevel(rng) } };
    if (stage === "discriminate") {
      const key = pick(rng, S.PARALLEL_TONICS);
      const refMinor = rng.bool();
      const minor = rng.bool();
      const base = { key, bars: 4, cadence: "perfect", metre: pick(rng, ["2/4", "3/4", "4/4"]) };
      const [a, b] = S.twins(rng, base, { mode: refMinor ? "minor" : "major" }, { mode: minor ? "minor" : "major" });
      const ans = minor ? "Minor" : "Major";
      const { third: majorThird } = tonicAndThird(key, "major");
      const { third: minorThird } = tonicAndThird(key, "minor");
      return {
        prompt: `Listen: first a tune in <strong>${key} ${refMinor ? "minor" : "major"}</strong>. Then the same tune again, still centred on ${key}. Is the <strong>second</strong> version major or minor?`,
        audio: S.playableSequence([{ stimulus: a, perf }, { stimulus: b, perf }]),
        choices: choices(rng, ans, ["Major", "Minor"], 2),
        answer: ans,
        explanation: `The second version was in ${key} ${ans.toLowerCase()}${minor === refMinor ? ", like the first" : ", unlike the first"}. Both centre on ${key}; what changes is the 3rd above it: ${majorThird} in major, a semitone lower (${minorThird}) in minor. That 3rd colours every chord built on the home note.`,
        meta: meta(stage, a),
      };
    }
    let stim;
    if (stage === "transfer") {
      stim = S.excerptStimulus(S.pickByAnswer(rng, excerpts, (e) => e.facts.tonality));
    } else {
      const mode = rng.bool() ? "major" : "minor";
      stim = S.phrase(rng, { key: pick(rng, S.PARALLEL_TONICS), mode, bars: stage === "introduce" ? 4 : 8, cadence: "perfect" });
    }
    const facts = stage === "transfer" ? excerptKey(stim.source.excerpt) : stim.facts;
    const ans = facts.mode === "minor" ? "Minor" : "Major";
    return {
      prompt: `Listen to this passage. Is it in a <strong>major</strong> or a <strong>minor</strong> key?`,
      audio: S.playable(stim, stage === "transfer" ? Object.assign({}, perf, { tempo: S.excerptTempo(stim.score) }) : perf),
      choices: choices(rng, ans, ["Major", "Minor"], 2),
      answer: ans,
      explanation: `That was <b>${ans.toLowerCase()}</b>. ${tonalityEvidence(facts)}${creditLine(stim)}`,
      meta: meta(stage, stim),
    };
  };
}

// --- Character ---------------------------------------------------------------

// Each character is a point in {tempo, articulation, mode, register, metre,
// accompaniment} space, chosen so the four are distinguishable by ear.
const CHARACTERS = [
  { name: "march-like", tempo: "moderate", articulation: "detached", mode: "major", transpose: 0, metre: "2/4", accompaniment: "march", level: "f",
    why: "a steady, moderate two-in-a-bar tread with firm, detached notes over an oom-pah bass, in a major key" },
  { name: "playful", tempo: "fast", articulation: "staccato", mode: "major", transpose: 12, metre: "6/8", accompaniment: "compound", level: "mp",
    why: "a quick, skipping 6/8 lilt with light staccato notes in a high, bright register" },
  { name: "songful", tempo: "moderate", articulation: "legato", mode: "major", transpose: 0, metre: "3/4", accompaniment: "block", level: "mp",
    why: "a flowing tune with every note joined to the next over sustained chords, like a song" },
  { name: "solemn", tempo: "slow", articulation: "legato", mode: "minor", transpose: -12, metre: "4/4", accompaniment: "block", level: "p",
    why: "a slow, low, minor-key tune over held chords: grave and weighty" },
];

function characterExplanation(ch) {
  return `That was <b>${ch.name}</b>: ${ch.why}. Character comes from several features together (tempo, articulation, register, key, metre and accompaniment), so describe the whole effect, not one feature.`;
}

function markedCharacterExplanation(ch, marked) {
  return `<b>${ch.name}</b>. The composer's own heading is <em>${marked.marking}</em>: <em>${marked.keyword}</em> means ${marked.meaning}. Listen for how tempo, articulation and accompaniment carry that character.`;
}

function characterQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("character", (ex) => CHARACTERS.some((c) => c.name === ex.facts.character.word));
    const allowed = S.withTransfer(["generalise"], excerpts);
    const stage = S.chooseStage(rng, grade, allowed);
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.character.word);
      const stim = S.excerptStimulus(ex);
      const ch = CHARACTERS.find((c) => c.name === ex.facts.character.word);
      return {
        prompt: `Listen to this passage. Which word best describes its <strong>character</strong>?`,
        audio: S.playable(stim, { tempo: S.excerptTempo(ex), articulation: ex.facts.articulation || ch.articulation, dynamics: { level: (ex.facts.dynamics && ex.facts.dynamics.level) || ch.level } }),
        choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4),
        answer: ch.name,
        explanation: markedCharacterExplanation(ch, ex.facts.character) + creditLine(stim),
        meta: meta(stage, stim),
      };
    }
    const ch = pick(rng, CHARACTERS);
    const stim = S.phrase(rng, { mode: ch.mode, metre: ch.metre, accompaniment: ch.accompaniment, bars: 4, keys: S.MAJOR_KEYS, minorKeys: S.MINOR_KEYS });
    return {
      prompt: `Listen to this passage. Which word best describes its <strong>character</strong>?`,
      audio: S.playable(stim, { tempo: { bpm: TEMPO_BPM[ch.tempo] }, articulation: ch.articulation, transpose: ch.transpose, dynamics: { level: ch.level } }),
      choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4),
      answer: ch.name,
      explanation: characterExplanation(ch),
      meta: meta(stage, stim),
    };
  };
}

// --- Style and period --------------------------------------------------------

// Each option plays a genuine textbook device; the answer describes the device
// and the explanation names the era it is associated with.
const DEVICES = [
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
      audio().sequenceRhythm([60, 64, 67, 72, 71, 69, 66, 67, 64, 62, 60], [1.5, 0.5, 1, 2, 0.5, 1.5, 0.5, 1, 1, 1, 2], 0.5,
        [0.3, 0.45, 0.65, 1.0, 0.85, 0.6, 0.5, 0.45, 0.5, 0.6, 0.35]);
    },
    era: "the chromatic, rubato-driven melody common in Romantic music",
  },
  {
    desc: "A scale of equal <b>whole-tone</b> steps (no semitones at all), played with deliberately irregular note-lengths and accents",
    audio: function () {
      audio().sequenceRhythm([60, 62, 64, 66, 68, 70, 72, 70, 66, 62, 60], [0.5, 0.5, 0.5, 0.75, 0.25, 1, 0.75, 0.25, 0.5, 1, 1.5], 0.45,
        [0.5, 0.4, 0.5, 0.4, 0.9, 0.5, 0.6, 0.9, 0.5, 0.4, 0.6]);
    },
    era: "the whole-tone colour explored by early-twentieth-century composers",
  },
];

const PERIODS = ["Baroque", "Classical", "Romantic", "Twentieth century"];

function periodExplanation(period) {
  return `<b>${period.name}</b>. Music of this period typically has ${period.evidence}.`;
}

function styleQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("period", (ex) => PERIODS.indexOf(ex.facts.period.name) !== -1);
    const stage = excerpts.length && rng.bool(0.7) ? "transfer" : "introduce";
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.period.name);
      const stim = S.excerptStimulus(ex);
      const period = ex.facts.period;
      return {
        prompt: `Listen to this passage. Which <strong>period</strong> does it come from?`,
        audio: S.playable(stim, { tempo: S.excerptTempo(ex), articulation: ex.facts.articulation || "legato", dynamics: { level: (ex.facts.dynamics && ex.facts.dynamics.level) || "mf" } }),
        choices: rng.shuffle(PERIODS.slice()),
        answer: period.name,
        explanation: periodExplanation(period) + creditLine(stim),
        meta: meta(stage, stim),
      };
    }
    const d = pick(rng, DEVICES);
    return {
      prompt: `Listen to this short passage. Which <strong>description</strong> best matches what you hear?`,
      audio: d.audio,
      choices: choices(rng, d.desc, DEVICES.map((x) => x.desc), 4),
      answer: d.desc,
      explanation: `You heard ${d.desc.charAt(0).toLowerCase() + d.desc.slice(1)}. That kind of writing is associated with ${d.era}. A single device is a clue, not proof: real pieces combine several, which is why the later questions use real music.`,
      meta: meta("introduce", null, "scaffolded"),
    };
  };
}

// --- Texture -----------------------------------------------------------------

const TEXTURES = {
  single: "A single melodic line",
  accompanied: "A melody with chordal accompaniment",
  twoLines: "Two independent moving lines",
};
const TEXTURE_EXPLANATION = {
  single: `That was <b>a single melodic line</b>: one note at a time, with nothing underneath (a <em>monophonic</em> texture).`,
  accompanied: `That was <b>a melody with chordal accompaniment</b>: one line leads while the others fill in chords beneath it (a <em>homophonic</em> texture).`,
  twoLines: `That was <b>two independent lines</b>: each has its own shape, often moving in opposite directions, and neither is just accompanying the other (a <em>contrapuntal</em> texture).`,
};

// The companion counterpoint line under a generated melody, as score events.
function twoLineScore(rng) {
  const m = auralGen().generateMelody(rng, Object.assign({}, MULTI_PART_SPEC, { bars: 4 }));
  const companion = auralGen().generateCompanion(rng, m, { direction: "below" });
  const events = [];
  let at = 0;
  m.notes.forEach(function (n, i) {
    events.push({ at, beats: m.durations[i], notes: [n], voice: "melody" });
    events.push({ at, beats: m.durations[i], notes: [companion[i]], voice: "inner" });
    at += m.durations[i];
  });
  return { beatsPerBar: m.beatsPerBar, beatUnit: 1, events, key: m.key, mode: m.mode };
}

function textureQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("texture", (ex) => TEXTURES[ex.facts.texture] != null);
    const allowed = S.withTransfer(["generalise"], excerpts);
    const stage = S.chooseStage(rng, grade, allowed);
    let stim, type;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.texture);
      stim = S.excerptStimulus(ex);
      type = ex.facts.texture;
    } else {
      type = pick(rng, Object.keys(TEXTURES));
      if (type === "twoLines") stim = S.generated(twoLineScore(rng));
      else {
        const p = S.phrase(rng, { accompaniment: pick(rng, ["block", "waltz", "alberti"]), metre: pick(rng, ["3/4", "4/4"]) });
        if (type === "single") p.score = Object.assign({}, p.score, { events: p.score.events.filter((e) => e.voice === "melody") });
        stim = p;
      }
    }
    const ans = TEXTURES[type];
    return {
      prompt: `Listen to the <strong>texture</strong>: is it a single line, a melody with accompaniment, or two independent moving lines?`,
      audio: S.playable(stim, { tempo: stage === "transfer" ? S.excerptTempo(stim.score) : freeTempo(rng), articulation: "legato", dynamics: { level: "mf" } }),
      choices: choices(rng, ans, Object.values(TEXTURES), 3),
      answer: ans,
      explanation: TEXTURE_EXPLANATION[type] + creditLine(stim),
      meta: meta(stage, stim),
    };
  };
}

// --- Structure ---------------------------------------------------------------

const FORMS = [
  { name: "AB (binary)", seq: ["A", "B"], gloss: "two different sections one after the other, with no return: <b>binary</b> form", returned: false },
  { name: "ABA (ternary)", seq: ["A", "B", "A"], gloss: "an opening section, a contrasting middle, then the opening again: <b>ternary</b> form", returned: true },
  { name: "AABA (song form)", seq: ["A", "A", "B", "A"], gloss: "the opening stated twice, a contrasting middle, then the opening once more: the 32-bar <b>song form</b> in miniature", returned: true },
];

// The dominant of a major key, or the relative major of a minor key: where a
// contrasting middle section usually goes.
function contrastKey(key, mode) {
  if (mode === "minor") return { key: M.relativeMajorOf(key), mode: "major" };
  return { key: M.spelledName(M.transpose(M.parseSpelled(key, 4), 5, "perfect"), { unicode: false }), mode: "major" };
}

const STRUCTURE_PROMPT = `Listen to this passage, made of short sections. What is its <strong>structure</strong>?`;

// The form named by an excerpt's structure fact ("ABA" and so on).
const formNamed = (seq) => FORMS.find((f) => f.seq.join("") === seq);

// Sections laid end to end into one score.
function formStimulus(rng, form, metre, mode) {
  const a = S.phrase(rng, { metre, mode, bars: 4, cadence: "perfect" }).score;
  const other = contrastKey(a.key, a.mode);
  const b = S.phrase(rng, { metre, key: other.key, mode: other.mode, bars: 4, cadence: "imperfect", accompaniment: a.metre === "3/4" ? "block" : "alberti" }).score;
  const stim = S.generated(Object.assign(S.joinScores(form.seq.map((s) => (s === "A" ? a : b))), { key: a.key, mode: a.mode, metre }));
  return Object.assign(stim, { facts: { key: a.key, mode: a.mode, metre } });
}

// `sectionBars`, for real music, is how many bars each section lasted.
function formExplanation(form, sectionBars) {
  const length = sectionBars ? ` Each section lasted ${sectionBars} bars.` : "";
  return `That was <b>${form.name}</b>: ${form.gloss}.${length} Label each section as you hear it and ask whether the opening comes back: here it ${form.returned ? "did" : "did not"}.`;
}

function structureQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("structure", (ex) => !!formNamed(ex.facts.structure.form));
    const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], excerpts));
    let stim, form, perf, sectionBars;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.structure.form);
      stim = S.excerptStimulus(ex);
      form = formNamed(ex.facts.structure.form);
      sectionBars = ex.facts.structure.bars;
      perf = { tempo: S.excerptTempo(ex), articulation: ex.facts.articulation || "legato", dynamics: excerptDynamics(ex.facts.dynamics) };
    } else {
      form = pick(rng, FORMS);
      stim = formStimulus(rng, form, pick(rng, ["2/4", "3/4", "4/4"]), "major");
      perf = { tempo: freeTempo(rng), articulation: "legato", dynamics: { level: "mf" } };
    }
    return {
      prompt: STRUCTURE_PROMPT,
      audio: S.playable(stim, perf),
      choices: choices(rng, form.name, FORMS.map((f) => f.name), 3),
      answer: form.name,
      explanation: formExplanation(form, sectionBars) + creditLine(stim),
      meta: meta(stage, stim),
    };
  };
}

// --- Several questions about one piece ---------------------------------------
//
// In a practical exam the feature questions, and the rhythm the candidate
// claps afterwards, all come from one piece. A piece is { stim, perf, facts }:
// the music, how it is played, and the answer to each feature it is asked
// about. FEATURE_FACTS says which fact each feature reads.

const FEATURES = ["dynamics", "articulation", "tempo", "tonality", "character", "style", "texture", "structure"];

// Pairs no generated piece can carry together: a character fixes the
// accompaniment and tune a form would replace, and only real music has a
// period. A piece asked about both must be an excerpt.
const CLASHES = [["character", "structure"], ["style", "structure"]];
const ALL_METRES = ["2/4", "3/4", "4/4", "6/8"];
const generatedClash = (features) => CLASHES.some((pair) => pair.every((f) => features.includes(f)));

// Whether no piece can answer both `a` and `b`: no generated piece can, and
// no excerpt carries both.
const clash = (a, b) => generatedClash([a, b]) && !excerptsFor([a, b], ALL_METRES, 8).length;

// Characters a piece may take when `features` are also asked about, in one
// of `metres`. Articulation questions ask legato or staccato, so a
// detached-sounding character would have no right answer.
function charactersFor(features, metres) {
  return CHARACTERS.filter((c) => metres.includes(c.metre)
    && (!features.includes("articulation") || c.articulation !== "detached"));
}

// Whether an excerpt has the fact each feature needs, as the single-feature
// questions read it.
const EXCERPT_HAS = {
  dynamics: (ex, grade) => dynamicsKnown(ex.facts.dynamics, grade),
  articulation: (ex) => ex.facts.articulation === "legato" || ex.facts.articulation === "staccato",
  tempo: (ex) => !!ex.facts.tempoChange,
  tonality: (ex) => !!S.excerpts.tonalKey(ex),
  character: (ex) => !!ex.facts.character && CHARACTERS.some((c) => c.name === ex.facts.character.word),
  style: (ex) => !!ex.facts.period && PERIODS.includes(ex.facts.period.name),
  texture: (ex) => TEXTURES[ex.facts.texture] != null,
  structure: (ex) => !!ex.facts.structure && !!formNamed(ex.facts.structure.form),
};

// Every excerpt that can answer all of `features` at `grade`, in one of
// `metres`.
function excerptsFor(features, metres, grade) {
  return S.excerpts.matching("metre", (ex) => metres.includes(ex.facts.metre)
    && features.every((f) => EXCERPT_HAS[f](ex, grade)));
}

function excerptPiece(rng, ex) {
  const f = ex.facts;
  const dyn = f.dynamics || null;
  const dynamics = excerptDynamics(dyn);
  const tempo = Object.assign({}, S.excerptTempo(ex));
  if (f.tempoChange) Object.assign(tempo, { change: f.tempoChange.change, from: f.tempoChange.from || 0, amount: 0.4 });
  const character = f.character ? CHARACTERS.find((c) => c.name === f.character.word) : null;
  const key = f.tonality ? excerptKey(ex) : null;
  return {
    stim: S.excerptStimulus(ex),
    perf: { tempo, articulation: f.articulation || freeArticulation(rng), dynamics },
    facts: {
      metre: f.metre,
      key: key && key.key,
      mode: key && key.mode,
      cadence: key && key.cadence,
      dynamics: dyn ? { level: dyn.level, change: dyn.change || null, to: dyn.to || null } : null,
      articulation: f.articulation || null,
      tempoChange: f.tempoChange ? f.tempoChange.change : null,
      tempoMarking: f.tempoChange ? f.tempoChange.marking : null,
      character,
      marked: character ? f.character : null,
      period: f.period || null,
      texture: f.texture || null,
      form: f.structure ? formNamed(f.structure.form) : null,
      sectionBars: f.structure ? f.structure.bars : null,
    },
  };
}

// A generated piece carrying an answer for each of `features` at `grade`, in
// one of `metres`. Every setting no feature asks about is drawn freely.
function generatedPiece(rng, grade, features, metres) {
  const has = (f) => features.includes(f);
  const ch = has("character") ? pick(rng, charactersFor(features, metres)) : null;
  const mode = ch ? ch.mode : pick(rng, ["major", "minor"]);
  const metre = ch ? ch.metre : pick(rng, metres);
  const form = has("structure") ? pick(rng, FORMS) : null;
  let texture = "accompanied";
  if (has("texture") && !ch && !form) {
    const twoLinesFit = metres.includes("2/4") && !has("tempo");
    texture = pick(rng, Object.keys(TEXTURES).filter((t) => t !== "twoLines" || twoLinesFit));
  }

  let stim;
  if (form) stim = formStimulus(rng, form, metre, mode);
  else if (texture === "twoLines") {
    const score = twoLineScore(rng);
    stim = Object.assign(S.generated(Object.assign(score, { metre: "2/4" })), { facts: { key: score.key, mode: score.mode, metre: "2/4" } });
  } else {
    stim = S.phrase(rng, { mode, metre, bars: has("tempo") ? 8 : 4, cadence: "perfect",
      accompaniment: ch ? ch.accompaniment : undefined });
    if (texture === "single") stim.score = Object.assign({}, stim.score, { events: stim.score.events.filter((e) => e.voice === "melody") });
  }

  const tempo = { bpm: ch ? TEMPO_BPM[ch.tempo] : freeTempo(rng).bpm };
  const tempoChange = has("tempo") ? pick(rng, ["accel", "rit", "steady"]) : null;
  if (tempoChange) Object.assign(tempo, { change: tempoChange, from: 0.4, amount: 0.4 });

  let articulation = ch ? ch.articulation : freeArticulation(rng);
  if (has("articulation") && !ch) articulation = pick(rng, ["legato", "staccato"]);

  let dynamics = { level: ch ? ch.level : freeLevel(rng) };
  let dynFact = null;
  if (has("dynamics")) {
    if (asksChange(grade) && (ch || rng.bool())) {
      const up = rng.bool();
      const level = ch ? ch.level : (up ? "p" : "f");
      dynamics = dynamicChange(rng, level, changeTarget(level, up), up, rng.bool());
      dynFact = { level, change: dynamics.change, to: dynamics.to };
    } else {
      const level = pick(rng, ["p", "f"]);
      dynamics = { level };
      dynFact = { level, change: null };
    }
  }

  return {
    stim,
    perf: { tempo, articulation, dynamics, transpose: ch ? ch.transpose : 0 },
    facts: {
      metre: stim.facts.metre, key: stim.facts.key, mode: stim.facts.mode,
      cadence: form || texture === "twoLines" ? null : "perfect",
      dynamics: dynFact, articulation, tempoChange, character: ch, marked: null,
      period: null, texture, form,
    },
  };
}

// A piece that answers every one of `features`, in one of `metres`. A real
// excerpt is used when the grade's share of real music comes up and one
// fits; style and period are only ever asked of real music, and no
// generated piece carries a CLASHES pair, so those need an excerpt that fits. `pickBy` balances the
// excerpt's answers for one feature, and `accept` narrows the excerpts
// further (to those with a clap-back extract in the same piece, say).
function piece(rng, grade, features, metres, opts) {
  const o = opts || {};
  const accept = o.accept || (() => true);
  const pool = excerptsFor(features, metres, grade).filter(accept);
  const needsExcerpt = features.includes("style") || generatedClash(features);
  const real = needsExcerpt || S.chooseStage(rng, grade, S.withTransfer(["generalise"], pool)) === "transfer";
  if (real && pool.length) {
    const by = o.pickBy || features[0];
    return excerptPiece(rng, S.pickByAnswer(rng, pool, (ex) => String(answerFact(ex, by))));
  }
  if (needsExcerpt) return null;
  return generatedPiece(rng, grade, features, metres);
}

// The answer an excerpt gives for a feature, used to balance a pool.
function answerFact(ex, feature) {
  const f = ex.facts;
  return {
    dynamics: () => dynamicsValue(f.dynamics),
    articulation: () => f.articulation,
    tempo: () => f.tempoChange.change,
    tonality: () => f.tonality,
    character: () => f.character.word,
    style: () => f.period.name,
    texture: () => f.texture,
    structure: () => f.structure.form,
  }[feature]();
}

// Questions asked after the piece has been heard, one per feature. Each
// returns the prompt, choices, answer and explanation; the piece supplies
// the audio.
const ASK = {
  dynamics(rng, facts) {
    const d = facts.dynamics;
    if (d.change) {
      const ans = mannerValue(d);
      return { prompt: `Was the change in loudness <strong>sudden</strong> or <strong>gradual</strong>?`,
        choices: choices(rng, ans, [SUDDEN, GRADUAL], 2), answer: ans, explanation: mannerExplanation(d) };
    }
    const ans = dynamicsValue(d);
    return { prompt: `Was the music <strong>loud</strong> or <strong>quiet</strong>?`,
      choices: choices(rng, ans, [LOUD, QUIET], 2), answer: ans, explanation: levelExplanation(ans === LOUD) };
  },
  articulation(rng, facts) {
    const legato = facts.articulation === "legato";
    const ans = legato ? LEGATO : STACCATO;
    return { prompt: `Were the notes played <strong>smoothly</strong> or <strong>detached</strong>?`,
      choices: choices(rng, ans, [LEGATO, STACCATO], 2), answer: ans, explanation: articulationExplanation(legato) };
  },
  tempo(rng, facts) {
    const ans = TEMPO_LABEL[facts.tempoChange];
    return { prompt: `Did the <strong>tempo</strong> get faster, get slower, or stay the same?`,
      choices: choices(rng, ans, Object.values(TEMPO_LABEL), 3), answer: ans,
      explanation: TEMPO_EXPLANATION[facts.tempoChange] + (facts.tempoMarking ? tempoMarked(facts.tempoMarking) : "") };
  },
  tonality(rng, facts) {
    const ans = facts.mode === "minor" ? "Minor" : "Major";
    return { prompt: `Was the music in a <strong>major</strong> or a <strong>minor</strong> key?`,
      choices: choices(rng, ans, ["Major", "Minor"], 2), answer: ans, explanation: `That was <b>${ans.toLowerCase()}</b>. ${tonalityEvidence(facts)}` };
  },
  character(rng, facts) {
    const ch = facts.character;
    return { prompt: `Which word best describes the music's <strong>character</strong>?`,
      choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4), answer: ch.name,
      explanation: facts.marked ? markedCharacterExplanation(ch, facts.marked) : characterExplanation(ch) };
  },
  style(rng, facts) {
    return { prompt: `Which <strong>period</strong> does the music come from?`,
      choices: rng.shuffle(PERIODS.slice()), answer: facts.period.name, explanation: periodExplanation(facts.period) };
  },
  texture(rng, facts) {
    const ans = TEXTURES[facts.texture];
    return { prompt: `What was the <strong>texture</strong>: a single line, a melody with accompaniment, or two independent moving lines?`,
      choices: choices(rng, ans, Object.values(TEXTURES), 3), answer: ans, explanation: TEXTURE_EXPLANATION[facts.texture] };
  },
  structure(rng, facts) {
    return { prompt: `The music was made of short sections. What was its <strong>structure</strong>?`,
      choices: choices(rng, facts.form.name, FORMS.map((f) => f.name), 3), answer: facts.form.name, explanation: formExplanation(facts.form, facts.sectionBars) };
  },
};

// A question about one feature of `p`, ending with the excerpt's credit.
function ask(rng, p, feature) {
  const q = ASK[feature](rng, p.facts);
  q.explanation += creditLine(p.stim);
  return Object.assign(q, { meta: pieceMeta(p) });
}

function pieceAudio(p) { return S.playable(p.stim, p.perf); }

// --- Describing the music in the learner's own words ------------------------
//
// A described question (see content/aural/describe.js) asks about several
// features of one piece at once, each a category answered by picking or
// typing. Every category offers all of its feature's answers, not just the
// two or three a single question would, so the choices give nothing away.

const FEATURE_LABEL = { dynamics: "Dynamics", articulation: "Articulation", tempo: "Tempo", tonality: "Tonality",
  character: "Character", style: "Style and period", texture: "Texture", structure: "Structure" };

const VALUES = {
  dynamics: [LOUD, QUIET, CRESC, DIM, SUDDEN_LOUDER, SUDDEN_QUIETER],
  articulation: [LEGATO, STACCATO],
  tempo: Object.values(TEMPO_LABEL),
  tonality: ["Major", "Minor"],
  character: CHARACTERS.map((c) => c.name),
  style: PERIODS,
  texture: Object.values(TEXTURES),
  structure: FORMS.map((f) => f.name),
};

// Whether a change of loudness `d` was sudden or gradual.
const mannerValue = (d) => (d.change === "sudden" ? SUDDEN : GRADUAL);

// A piece's dynamics as one of VALUES.dynamics.
function dynamicsValue(d) {
  if (d.change === "sudden") return isLoudLevel(d.to) ? SUDDEN_LOUDER : SUDDEN_QUIETER;
  if (d.change) return d.change === "cresc" ? CRESC : DIM;
  return isLoudLevel(d.level) ? LOUD : QUIET;
}

// Whether a piece answers a feature at `grade` as surely as a single
// question needs: an excerpt's key only where a perfect cadence confirms it,
// and its dynamics only where clearly loud, quiet or changing.
const KNOWN = {
  dynamics: (p, grade) => dynamicsKnown(p.facts.dynamics, grade),
  articulation: (p) => p.facts.articulation === "legato" || p.facts.articulation === "staccato",
  tempo: (p) => !!p.facts.tempoChange,
  tonality: (p) => !!p.facts.mode,
  character: (p) => !!p.facts.character,
  style: (p) => !!p.facts.period && PERIODS.includes(p.facts.period.name),
  texture: (p) => TEXTURES[p.facts.texture] != null,
  structure: (p) => !!p.facts.form,
};

// Open descriptions by grade. At Grade 8 the candidate describes any notable
// features, the specification's examples being texture, structure,
// character, and style and period. Every piece answers at least `minFocus`
// of those `focus` features, and the learner comments on at least `require`
// features of their choice. A generated piece carries one of `generated`;
// no generated piece can carry style and period, nor character with
// structure (see CLASHES).
const OPEN_DESCRIBE = Object.freeze({
  8: {
    focus: ["texture", "structure", "character", "style"],
    minFocus: 2,
    require: 3,
    metres: ["2/4", "3/4", "4/4", "6/8"],
    generated: [
      ["structure", "texture", "tonality", "tempo", "dynamics"],
      ["character", "texture", "tonality", "dynamics", "articulation"],
    ],
  },
});

const pieceMeta = (p) => meta(p.stim.source.kind === "excerpt" ? "transfer" : "generalise", p.stim);

// Answers in a description's fuller vocabulary where a single question asks
// something narrower.
const DESCRIBE_ANSWER = { dynamics: (facts) => dynamicsValue(facts.dynamics) };

function describeCategory(rng, p, feature) {
  const a = ASK[feature](rng, p.facts);
  const answer = DESCRIBE_ANSWER[feature] ? DESCRIBE_ANSWER[feature](p.facts) : a.answer;
  return { id: feature, label: FEATURE_LABEL[feature], values: VALUES[feature], answer, explanation: a.explanation };
}

// A question describing `features` of `p`: every one of them, or with
// `open` ({ require, prompt }), the learner's own choice of at least
// `require`.
function described(rng, p, features, open) {
  const categories = features.map((f) => describeCategory(rng, p, f));
  const require = open ? Math.min(open.require, categories.length) : categories.length;
  const names = categories.map((c) => c.label.toLowerCase());
  return {
    prompt: open
      ? `${open.prompt} Comment on at least <strong>${require}</strong> features.`
      : `Listen to this piece, then describe its <strong>${names.join("</strong> and its <strong>")}</strong>.`,
    audio: pieceAudio(p),
    describe: { open: !!open, require, categories },
    answer: categories.map((c) => `${c.label}: ${c.answer}`).join("; "),
    explanation: `<ul class="describe-model">${categories.map((c) => `<li><b>${c.label}.</b> ${c.explanation}</li>`).join("")}</ul>${creditLine(p.stim)}`,
    meta: pieceMeta(p),
  };
}

// Questions on two or more named features of one piece, answered together.
function describeAsked(rng, p, features) {
  return described(rng, p, features, false);
}

// `features` with the focus features first.
const focusFirst = (features, focus) => features.filter((f) => focus.includes(f)).concat(features.filter((f) => !focus.includes(f)));

// An open description (Grade 8 Test D): describe the piece, choosing which
// features to talk about.
function describeFeaturesQuestion(grade) {
  const spec = OPEN_DESCRIBE[grade];
  const fits = (known) => known.length >= spec.require && known.filter((f) => spec.focus.includes(f)).length >= spec.minFocus;
  const excerptKnown = (ex) => FEATURES.filter((f) => EXCERPT_HAS[f](ex, grade));
  const focusNames = spec.focus.map((f) => FEATURE_LABEL[f].toLowerCase());
  const prompt = `Listen to this piece, then describe what stands out in your own words: its ${focusNames.slice(0, -1).join(", ")} or ${focusNames[focusNames.length - 1]}, and anything else you notice.`;
  return function (rng) {
    const pool = S.excerpts.matching("metre", (ex) => spec.metres.includes(ex.facts.metre) && fits(excerptKnown(ex)));
    const stage = S.chooseStage(rng, grade, S.withTransfer(["generalise"], pool));
    const p = stage === "transfer"
      ? excerptPiece(rng, S.pickByAnswer(rng, pool, (ex) => excerptKnown(ex).join(" ")))
      : generatedPiece(rng, grade, pick(rng, spec.generated), spec.metres);
    const known = focusFirst(FEATURES.filter((f) => KNOWN[f](p, grade)), spec.focus);
    return described(rng, p, known, { require: spec.require, prompt });
  };
}

// Initial Test D: one feature question (loud/quiet or smooth/detached).
function g0FeatureQuestion(rng) {
  return rng.bool() ? dynamicsQuestion(0)(rng) : articulationQuestion(0)(rng);
}

const api = { dynamicsQuestion, articulationQuestion, tempoQuestion, tonalityQuestion, styleQuestion,
  textureQuestion, characterQuestion, structureQuestion, describeFeaturesQuestion, g0FeatureQuestion,
  FEATURES, FEATURE_LABEL, DESCRIBE_VALUES: VALUES, DYNAMICS_ASKS, OPEN_DESCRIBE, clash, piece, ask, describeAsked, pieceAudio };

export default api;
