/* core/objectives.js - learning-objective metadata for generated questions. */
import M from "../music.js";
import topicsApi from "./topics.js";

const STRANDS = [
  "notation", "rhythm", "keys", "intervals", "harmony", "terminology",
  "aural-rhythm", "aural-pitch", "aural-harmony", "aural-features",
];
const TASK_KINDS = Object.freeze([
  "recognise", "construct", "calculate", "transcribe", "analyse", "perform", "describe",
]);

function validQuestionMeta(spec) {
  return !!spec
    && typeof spec.id === "string" && /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(spec.id)
    && STRANDS.indexOf(spec.strand) !== -1
    && TASK_KINDS.indexOf(spec.taskKind) !== -1
    && Number.isInteger(spec.difficulty) && spec.difficulty >= 0 && spec.difficulty <= 8;
}

function validDefinition(spec) {
  return validQuestionMeta(spec)
    && typeof spec.title === "string" && spec.title.trim().length > 0;
}

function define(id, title, strand, taskKind, difficulty) {
  const spec = Object.freeze({ id, title, strand, taskKind, difficulty });
  if (!validDefinition(spec)) throw new Error("Invalid learning objective: " + JSON.stringify(spec));
  return spec;
}

function tag(question, spec) {
  if (!question || typeof question !== "object") return question;
  question.meta = Object.assign({}, question.meta || {}, {
    objectiveId: spec.id,
    taskKind: spec.taskKind,
    strand: spec.strand,
    difficulty: spec.difficulty,
  });
  return question;
}

// Every learner-facing string spells accidentals the same way, so no choice
// stands out by formatting alone.
function prettyFields(item) {
  const pretty = M.prettyAccidentals;
  ["prompt", "answer", "explanation"].forEach((field) => {
    if (typeof item[field] === "string") item[field] = pretty(item[field]);
  });
  if (Array.isArray(item.choices)) item.choices = item.choices.map(pretty);
}

function present(question) {
  if (!question || typeof question !== "object") return question;
  const pretty = M.prettyAccidentals;
  prettyFields(question);
  if (question.extract && Array.isArray(question.extract.parts)) question.extract.parts.forEach(prettyFields);
  // Both are keyed by choice, so their keys have to match the prettified ones.
  const { distractors, choiceNotes } = question.meta || {};
  const rekey = (byChoice, value) => Object.fromEntries(Object.entries(byChoice).map(([choice, v]) => [pretty(choice), value(v)]));
  if (distractors) question.meta.distractors = rekey(distractors, (id) => id);
  if (choiceNotes) question.meta.choiceNotes = rekey(choiceNotes, pretty);
  if (typeof question.a11yText === "string") question.a11yText = M.spokenAccidentals(question.a11yText);
  return question;
}

function wrap(spec, generator) {
  if (!validDefinition(spec)) throw new Error("Invalid learning objective: " + JSON.stringify(spec));
  if (typeof generator !== "function") throw new Error("Objective generator must be a function");
  const wrapped = function (rng) { return tag(present(generator(rng)), spec); };
  wrapped.objectives = [spec];
  wrapped.forObjective = function (objectiveId, rng) {
    return objectiveId === spec.id ? wrapped(rng) : null;
  };
  return wrapped;
}

function mix(generators, select) {
  if (!Array.isArray(generators) || !generators.length || generators.some((g) => typeof g !== "function")) {
    throw new Error("Objective mix needs at least one generator");
  }
  const byId = new Map();
  generators.forEach((generator) => {
    (generator.objectives || []).forEach((spec) => byId.set(spec.id, spec));
  });
  const wrapped = function (rng) {
    const index = select(rng);
    return generators[index](rng);
  };
  wrapped.objectives = Array.from(byId.values());
  wrapped.forObjective = function (objectiveId, rng) {
    const generator = generators.find((g) => (g.objectives || []).some((spec) => spec.id === objectiveId));
    return generator ? generator.forObjective(objectiveId, rng) : null;
  };
  return wrapped;
}

function attach(topics) {
  (topics || []).forEach((topic) => {
    if (typeof topic.questions !== "function") return;
    topic.objectives = (topic.questions.objectives || []).slice();
    if (topic.questions.vocabulary) topic.vocabulary = topic.questions.vocabulary;
  });
  return topics;
}

function forTopic(content, topicId) {
  const topic = topicsApi.find(content, topicId);
  return topic ? (topic.objectives || []).slice() : [];
}

// One skill taught at several grades has one objective per grade, with ids
// that differ only in a trailing ".g<grade>".
function stem(objectiveId) {
  return objectiveId.replace(/\.g\d+$/, "");
}

const api = { STRANDS, stem, TASK_KINDS, validQuestionMeta, validDefinition, define, tag, present, wrap, mix, attach, forTopic };

export default api;
