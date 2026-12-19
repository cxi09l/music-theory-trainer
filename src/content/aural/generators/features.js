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

function tempoWord(bpm) {
  if (bpm < 76) return "slow";
  if (bpm <= 112) return "moderate";
  return "fast";
}

function meta(stage, stim, cls) {
  const source = stim ? stim.source : { kind: "generated" };
  return { stimulus: { class: cls || "contextual", stage, source: source.kind,
    excerptId: source.kind === "excerpt" ? source.excerpt.id : undefined } };
}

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

// The excerpt's own tempo, or a moderate one.
function excerptTempo(ex) {
  return { bpm: (ex.tempo && ex.tempo.bpm) || 96 };
}

// --- Dynamics ----------------------------------------------------------------

const LOUD = "Loud (forte)";
const QUIET = "Quiet (piano)";
const CRESC = "Getting louder (crescendo)";
const DIM = "Getting quieter (diminuendo)";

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
  const isLoud = level === "f" || level === "ff";
  const ans = isLoud ? LOUD : QUIET;
  return {
    prompt: `Listen: is this music <strong>loud</strong> or <strong>quiet</strong>?`,
    audio: S.playable(stim, { dynamics: { level }, tempo: stage === "transfer" ? excerptTempo(stim.score) : freeTempo(rng), articulation: freeArticulation(rng) }),
    choices: choices(rng, ans, [LOUD, QUIET], 2),
    answer: ans,
    explanation: (isLoud
      ? `That was <b>forte</b> (<em>f</em>): loud throughout. The marking appears where a loud passage begins.`
      : `That was <b>piano</b> (<em>p</em>): quiet throughout. The marking appears where a quiet passage begins.`)
      + (stage === "transfer" ? ` The composer marked this passage <em>${level}</em>.` : "") + creditLine(stim),
    meta: meta(stage, stim),
  };
}

function changeQuestion(rng, grade) {
  const excerpts = S.excerpts.matching("dynamics", (ex) => ex.facts.dynamics.change === "cresc" || ex.facts.dynamics.change === "dim");
  const allowed = S.withTransfer(["generalise"].concat(grade <= 1 ? ["introduce"] : []), excerpts);
  const stage = S.chooseStage(rng, grade, allowed);
  let stim, change, from;
  if (stage === "transfer") {
    const ex = S.pickByAnswer(rng, excerpts, (e) => e.facts.dynamics.change);
    stim = S.excerptStimulus(ex);
    change = ex.facts.dynamics.change;
    from = ex.facts.dynamics.from || 0;
  } else {
    stim = S.phrase(rng, {});
    change = rng.bool() ? "cresc" : "dim";
    from = stage === "introduce" ? 0 : rng.pick([0, 0.25]);
  }
  const grow = change === "cresc";
  const ans = grow ? CRESC : DIM;
  const levels = stage === "introduce" ? { cresc: ["pp", "ff"], dim: ["ff", "pp"] } : { cresc: ["p", "f"], dim: ["f", "p"] };
  if (stage === "transfer") {
    const start = stim.facts.dynamics.level;
    levels[change] = [start, change === "cresc" ? (start === "f" ? "ff" : "f") : (start === "p" ? "pp" : "p")];
  }
  return {
    prompt: `Listen: does this music get <strong>louder</strong> or <strong>quieter</strong>?`,
    audio: S.playable(stim, {
      dynamics: { level: levels[change][0], change, to: levels[change][1], from },
      tempo: stage === "transfer" ? excerptTempo(stim.score) : freeTempo(rng),
      articulation: freeArticulation(rng),
    }),
    choices: choices(rng, ans, [CRESC, DIM], 2),
    answer: ans,
    explanation: `That was a <b>${grow ? "crescendo" : "diminuendo"}</b>: the music grew ${grow ? "louder" : "quieter"} <em>gradually</em> as the phrase went on (marked ${grow ? "<em>cresc.</em> or a widening hairpin &lt;" : "<em>dim.</em>/<em>decresc.</em> or a narrowing hairpin &gt;"}), not in one sudden step.${creditLine(stim)}`,
    meta: meta(stage, stim),
  };
}

function dynamicsQuestion(grade) {
  return function (rng) {
    return rng.bool() ? changeQuestion(rng, grade) : levelQuestion(rng, grade);
  };
}

// --- Articulation ------------------------------------------------------------

const LEGATO = "Smooth (legato)";
const STACCATO = "Detached (staccato)";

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
      audio: S.playable(stim, { articulation, tempo: stage === "transfer" ? excerptTempo(stim.score) : freeTempo(rng), dynamics: { level } }),
      choices: choices(rng, ans, [LEGATO, STACCATO], 2),
      answer: ans,
      explanation: (legato
        ? `That was <b>legato</b>: each note flows into the next with no gap. A slur (a curved line over the notes) asks for this.`
        : `That was <b>staccato</b>: each note is short, with a little silence after it. Dots above or below the noteheads ask for this.`)
        + (stage === "transfer" ? ` The composer's markings in this passage ask for ${legato ? "slurred, legato" : "staccato"} playing.` : "") + creditLine(stim),
      meta: meta(stage, stim),
    };
  };
}

// --- Tempo -------------------------------------------------------------------

const TEMPO_LABEL = { accel: "Getting faster", rit: "Getting slower", steady: "Staying the same" };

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
      bpm = excerptTempo(ex).bpm;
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
      explanation: {
        accel: `That was an <b>accelerando</b> (<em>accel.</em>): partway through, the beat began to come gradually sooner.`,
        rit: `That was a <b>ritardando</b> (<em>rit.</em>): partway through, the beat began to stretch out, gradually slowing.`,
        steady: `The tempo stayed <b>steady</b>: the beat kept the same speed from start to finish, even where the notes were shorter or longer.`,
      }[change] + creditLine(stim),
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
  const cadence = facts.cadence === "perfect" || (facts.cadence && facts.cadence.type === "perfect")
    ? ` The closing chords, the dominant then the tonic, make a perfect cadence that confirms ${tonic} as home.` : "";
  return `The music keeps returning to <b>${tonic}</b>, its home note.${cadence} The 3rd above ${tonic} is <b>${third}</b>, ${facts.mode === "minor" ? "a <b>minor</b> 3rd (three semitones)" : "a <b>major</b> 3rd (four semitones)"}, and that 3rd is what makes the key ${facts.mode}.`;
}

function tonalityQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("tonality", (ex) => ex.facts.cadence && ex.facts.cadence.type === "perfect");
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
    const facts = stage === "transfer" ? { key: stim.facts.cadence.key, mode: stim.facts.tonality, cadence: stim.facts.cadence } : stim.facts;
    const ans = facts.mode === "minor" ? "Minor" : "Major";
    return {
      prompt: `Listen to this passage. Is it in a <strong>major</strong> or a <strong>minor</strong> key?`,
      audio: S.playable(stim, stage === "transfer" ? Object.assign({}, perf, { tempo: excerptTempo(stim.score) }) : perf),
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
        audio: S.playable(stim, { tempo: excerptTempo(ex), articulation: ex.facts.articulation || ch.articulation, dynamics: { level: (ex.facts.dynamics && ex.facts.dynamics.level) || ch.level } }),
        choices: choices(rng, ch.name, CHARACTERS.map((c) => c.name), 4),
        answer: ch.name,
        explanation: `<b>${ch.name}</b>. The composer's own heading is <em>${ex.facts.character.marking}</em>: <em>${ex.facts.character.keyword}</em> means ${ex.facts.character.meaning}. Listen for how tempo, articulation and accompaniment carry that character.${creditLine(stim)}`,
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
      explanation: `That was <b>${ch.name}</b>: ${ch.why}. Character comes from several features together (tempo, articulation, register, key, metre and accompaniment), so describe the whole effect, not one feature.`,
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
        audio: S.playable(stim, { tempo: excerptTempo(ex), articulation: ex.facts.articulation || "legato", dynamics: { level: (ex.facts.dynamics && ex.facts.dynamics.level) || "mf" } }),
        choices: rng.shuffle(PERIODS.slice()),
        answer: period.name,
        explanation: `<b>${period.name}</b>. Music of this period typically has ${period.evidence}.${creditLine(stim)}`,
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
      if (type === "twoLines") stim = { score: twoLineScore(rng), source: { kind: "generated" } };
      else {
        const p = S.phrase(rng, { accompaniment: pick(rng, ["block", "waltz", "alberti"]), metre: pick(rng, ["3/4", "4/4"]) });
        if (type === "single") p.score = Object.assign({}, p.score, { events: p.score.events.filter((e) => e.voice === "melody") });
        stim = p;
      }
    }
    const ans = TEXTURES[type];
    return {
      prompt: `Listen to the <strong>texture</strong>: is it a single line, a melody with accompaniment, or two independent moving lines?`,
      audio: S.playable(stim, { tempo: stage === "transfer" ? excerptTempo(stim.score) : freeTempo(rng), articulation: "legato", dynamics: { level: "mf" } }),
      choices: choices(rng, ans, Object.values(TEXTURES), 3),
      answer: ans,
      explanation: {
        single: `That was <b>a single melodic line</b>: one note at a time, with nothing underneath (a <em>monophonic</em> texture).`,
        accompanied: `That was <b>a melody with chordal accompaniment</b>: one line leads while the others fill in chords beneath it (a <em>homophonic</em> texture).`,
        twoLines: `That was <b>two independent lines</b>: each has its own shape, often moving in opposite directions, and neither is just accompanying the other (a <em>contrapuntal</em> texture).`,
      }[type] + creditLine(stim),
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

// Sections laid end to end into one score.
function joinSections(sections) {
  const events = [];
  let offset = 0;
  sections.forEach(function (s) {
    const barLen = s.beatsPerBar * s.beatUnit;
    s.events.forEach((e) => events.push(Object.assign({}, e, { at: e.at + offset })));
    offset += s.bars * barLen;
  });
  return { beatsPerBar: sections[0].beatsPerBar, beatUnit: sections[0].beatUnit, events };
}

// Real excerpts long enough to show a whole form would be too long to
// replay, so structure questions always use generated sections.
function structureQuestion() {
  return function (rng) {
    const form = pick(rng, FORMS);
    const metre = pick(rng, ["2/4", "3/4", "4/4"]);
    const a = S.phrase(rng, { metre, mode: "major", bars: 4, cadence: "perfect" }).score;
    const other = contrastKey(a.key, a.mode);
    const b = S.phrase(rng, { metre, key: other.key, mode: other.mode, bars: 4, cadence: "imperfect", accompaniment: a.metre === "3/4" ? "block" : "alberti" }).score;
    const stim = { score: joinSections(form.seq.map((s) => (s === "A" ? a : b))), source: { kind: "generated" } };
    return {
      prompt: `Listen to this passage, made of short sections. What is its <strong>structure</strong>?`,
      audio: S.playable(stim, { tempo: freeTempo(rng), articulation: "legato", dynamics: { level: "mf" } }),
      choices: choices(rng, form.name, FORMS.map((f) => f.name), 3),
      answer: form.name,
      explanation: `That was <b>${form.name}</b>: ${form.gloss}. Label each section as you hear it and ask whether the opening comes back: here it ${form.returned ? "did" : "did not"}.`,
      meta: meta("generalise", stim),
    };
  };
}

// --- Grade 8: several features at once ---------------------------------------

const ARTIC_WORD = { legato: "smoothly connected (legato)", staccato: "crisply separated (staccato)" };

function featureDescription(v) {
  return `${v.mode === "minor" ? "Minor" : "Major"} key, ${v.tempo} tempo, ${ARTIC_WORD[v.articulation]}`;
}

function allDescriptions() {
  const all = [];
  ["major", "minor"].forEach(function (mode) {
    ["slow", "moderate", "fast"].forEach(function (tempo) {
      Object.keys(ARTIC_WORD).forEach(function (articulation) { all.push(featureDescription({ mode, tempo, articulation })); });
    });
  });
  return all;
}

function describeFeaturesQuestion(grade) {
  return function (rng) {
    const excerpts = S.excerpts.matching("tonality", (ex) => ARTIC_WORD[ex.facts.articulation] != null && ex.tempo && ex.tempo.bpm);
    const allowed = S.withTransfer(["generalise"], excerpts);
    const stage = S.chooseStage(rng, grade, allowed);
    let stim, v, bpm;
    if (stage === "transfer") {
      const ex = S.pickByAnswer(rng, excerpts, (e) => [e.facts.tonality, tempoWord(e.tempo.bpm), e.facts.articulation].join(" "));
      stim = S.excerptStimulus(ex);
      bpm = ex.tempo.bpm;
      v = { mode: ex.facts.tonality, tempo: tempoWord(bpm), articulation: ex.facts.articulation };
    } else {
      v = { mode: pick(rng, ["major", "minor"]), tempo: pick(rng, ["slow", "moderate", "fast"]), articulation: pick(rng, Object.keys(ARTIC_WORD)) };
      stim = S.phrase(rng, { key: pick(rng, S.PARALLEL_TONICS), mode: v.mode, bars: 8 });
      bpm = TEMPO_BPM[v.tempo];
    }
    const correct = featureDescription(v);
    return {
      prompt: `Listen to this passage, then pick the description that matches <strong>all three</strong> of its features: key, tempo and articulation.`,
      audio: S.playable(stim, { tempo: { bpm }, articulation: v.articulation, dynamics: { level: "mf" } }),
      choices: choices(rng, correct, allDescriptions(), 4),
      answer: correct,
      explanation: `It was in a ${correct.charAt(0).toLowerCase() + correct.slice(1)}. Check each feature in turn (major or minor, how fast the beat goes, joined or separated notes) and find the option that gets all three right.${creditLine(stim)}`,
      meta: meta(stage, stim),
    };
  };
}

// Initial Test D: one feature question (loud/quiet or smooth/detached).
function g0FeatureQuestion(rng) {
  return rng.bool() ? levelQuestion(rng, 0) : articulationQuestion(0)(rng);
}

const api = { dynamicsQuestion, articulationQuestion, tempoQuestion, tonalityQuestion, styleQuestion,
  textureQuestion, characterQuestion, structureQuestion, describeFeaturesQuestion, g0FeatureQuestion,
  CHARACTERS, TEXTURES, FORMS, PERIODS, tempoWord };

export default api;
