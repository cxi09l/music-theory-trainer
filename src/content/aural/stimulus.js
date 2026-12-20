/* content/aural/stimulus.js - the musical material contextual aural questions
 * play.
 *
 * A question that asks about music in context (its key, metre, dynamics,
 * cadence, texture...) draws a stimulus from here rather than playing a scale
 * or a click. A stimulus is { score, facts, source }: a score for
 * content/aural/performance.js, the musical facts a question may ask about,
 * and where the notes came from - a generated phrase, or a public-domain
 * excerpt from content/aural/excerpts.js.
 *
 * Questions move through four stages:
 *   introduce    - one feature exaggerated in a short generated phrase
 *   discriminate - the same generated phrase twice, differing in that feature
 *   generalise   - varied generated phrases
 *   transfer     - real excerpts, where several features coexist
 * A question records its stage and stimulus class in meta.stimulus, and the
 * stage mix shifts towards real music as the grade rises.
 *
 * Default export: the module's API object.
 */
import R from "../../core/rng.js";
import phraseEngine from "./phrase-engine.js";
import performance from "./performance.js";
import excerpts from "./excerpts.js";
import auralHelpers from "./helpers.js";

const { auralAudio: audio } = auralHelpers;

// Keys whose major and minor forms both have a signature of at most four
// accidentals, so a major/minor question can draw both modes from the same
// tonics and register cannot give the answer away.
const PARALLEL_TONICS = ["C", "G", "D", "A", "E", "F"];
const MAJOR_KEYS = ["C", "G", "D", "A", "F", "Bb", "Eb"];
const MINOR_KEYS = ["A", "E", "B", "D", "G", "C", "F#"];

const STAGES = ["introduce", "discriminate", "generalise", "transfer"];

// Weights for [introduce, discriminate, generalise, transfer] by grade.
function stageWeights(grade) {
  if (grade <= 1) return [0.2, 0.25, 0.25, 0.3];
  if (grade <= 3) return [0, 0.2, 0.4, 0.4];
  if (grade <= 5) return [0, 0.1, 0.35, 0.55];
  return [0, 0.05, 0.3, 0.65];
}

// The stage for one question. `allowed` lists the stages the family offers;
// transfer is only offered when an excerpt fits.
function chooseStage(rng, grade, allowed) {
  const weights = stageWeights(grade);
  const offered = STAGES.filter((s) => allowed.indexOf(s) !== -1);
  if (!offered.length) throw new Error("No stage offered");
  return rng.pickWeighted(offered, (s) => weights[STAGES.indexOf(s)] || 0.0001);
}

function phrase(rng, spec) {
  const p = phraseEngine.generatePhrase(rng, Object.assign({
    keys: MAJOR_KEYS, minorKeys: MINOR_KEYS, mode: "either",
    metre: rng.pick(["2/4", "3/4", "4/4", "6/8"]), bars: 4, cadence: "perfect",
  }, spec));
  return Object.assign(generated(p), { facts: p });
}

function generated(score) {
  return { score, source: { kind: "generated" } };
}

// Scores played end to end, each starting at the bar after the last ends.
function joinScores(scores) {
  const events = [];
  let offset = 0;
  scores.forEach(function (s) {
    s.events.forEach((e) => events.push(Object.assign({}, e, { at: e.at + offset })));
    offset += s.bars * s.beatsPerBar * s.beatUnit;
  });
  return { beatsPerBar: scores[0].beatsPerBar, beatUnit: scores[0].beatUnit, events };
}

// The stimulus fields of a question's meta.
function meta(stage, stim, cls) {
  const source = stim ? stim.source : { kind: "generated" };
  return { stimulus: { class: cls || "contextual", stage, source: source.kind,
    excerptId: source.kind === "excerpt" ? source.excerpt.id : undefined } };
}

// An excerpt played at its composer's tempo (build.py gives a conventional
// one for its tempo word when no metronome mark is printed).
function excerptTempo(ex) {
  return { bpm: ex.tempo.bpm };
}

// Two phrases from one seed, identical in everything but the overrides.
function twins(rng, base, overridesA, overridesB) {
  const seed = "twin-" + rng.int(0, 1e9);
  const a = phrase(R.create(seed), Object.assign({}, base, overridesA));
  const b = phrase(R.create(seed), Object.assign({}, base, overridesB));
  return [a, b];
}

// The stages a question may use: `stages`, plus transfer when there are
// enough matching excerpts that one is not heard every few questions.
const MIN_TRANSFER_POOL = 6;
function withTransfer(stages, pool) {
  return pool.length >= MIN_TRANSFER_POOL ? stages.concat(["transfer"]) : stages;
}

// An excerpt chosen so that each answer is equally likely, however unevenly
// the corpus covers them (real music has far more perfect cadences than
// interrupted ones, say). An answer heard in fewer than MIN_PER_ANSWER
// pieces is left out while any answer has enough, so it cannot be learnt by
// recognising the music: overlapping excerpts of one piece count once.
const MIN_PER_ANSWER = 3;
function pickByAnswer(rng, pool, answerOf) {
  const pieces = new Map();
  for (const ex of pool) {
    const answer = answerOf(ex);
    if (!pieces.has(answer)) pieces.set(answer, new Set());
    pieces.get(answer).add(ex.provenance.file);
  }
  const deep = [...pieces.keys()].filter((a) => pieces.get(a).size >= MIN_PER_ANSWER);
  const answer = rng.pick((deep.length ? deep : [...pieces.keys()]).sort());
  return rng.pick(pool.filter((ex) => answerOf(ex) === answer));
}

function excerptStimulus(ex) {
  return { score: excerpts.score(ex), facts: ex.facts, source: { kind: "excerpt", excerpt: ex } };
}

function playable(stimulus, perf) {
  const rendered = performance.render(stimulus.score, perf);
  return function () { audio().events(rendered, 1); };
}

// Two performances one after the other with a short silence between.
function playableSequence(parts, gapSec) {
  const gap = gapSec == null ? 1.0 : gapSec;
  const all = [];
  let offset = 0;
  parts.forEach(function (part) {
    const rendered = performance.render(part.stimulus.score, part.perf);
    rendered.forEach((e) => all.push(Object.assign({}, e, { at: e.at + offset })));
    offset += performance.end(rendered) + gap;
  });
  return function () { audio().events(all, 1); };
}

// Learner-facing credit for an excerpt: composer, dates and work, and the
// edition and analysis it was taken from. Shown in explanations only, never
// a prompt, where a composer's name could give away a style or period answer.
function credit(stimulus) {
  if (!stimulus || stimulus.source.kind !== "excerpt") return "";
  const ex = stimulus.source.excerpt;
  const p = ex.provenance;
  const source = excerpts.SOURCES.find((s) => s.name === p.corpus);
  const edition = source ? `${excerpts.link(p.url || source.url, source.name)} edition, ${source.licence}` : p.corpus;
  const analysis = p.analysis ? excerpts.SOURCES.find((s) => p.analysis.startsWith(s.name)) : null;
  return `<p class="muted excerpt-credit">${ex.composer} (${ex.lifespan}): ${ex.work}. `
    + `<span class="excerpt-source">From the ${edition}`
    + (analysis
      ? `; harmonic analysis ${p.analyst ? `by ${p.analyst}, ` : ""}from ${excerpts.link(analysis.url, analysis.name)} (${analysis.by}), ${analysis.licence}`
      : "")
    + `.</span></p>`;
}

const api = { PARALLEL_TONICS, MAJOR_KEYS, MINOR_KEYS, chooseStage, phrase, generated, joinScores, meta, excerptTempo, twins,
  excerptStimulus, withTransfer, pickByAnswer, excerpts, playable, playableSequence, credit };

export default api;
