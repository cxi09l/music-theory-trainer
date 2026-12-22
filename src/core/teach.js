/* core/teach.js - guided teaching: a grade's new skills as chapters of steps.
 *
 * A chapter is one written topic and a step one thing to learn in it: a
 * learning objective with its short lesson, a small group of terms or signs
 * (topic.vocabulary), or the whole lesson of a topic that has no questions.
 * What the learner has been taught is kept by step id (core/state.js `taught`),
 * apart from the SRS: being shown something is not evidence of knowing it.
 *
 * Default export: the module's API object.
 *   chapter(content, topicId) -> { grade, topic, steps }, or null
 *   chapters(content, grade)  -> the grade's chapters, in syllabus order
 *   progress(chapters, taught) -> { done, total, next }: `next` is the first
 *        chapter with a step left, or null
 *   nextChapter(chapters, topicId, taught) -> the next chapter with a step
 *        left, looking on from `topicId` and then from the start, or null
 *   nextStep(chapter, taught) -> index of the first step left, 0 if none is
 *   isTaught(taught, objectiveId) -> whether any step on the skill was taken
 *
 * A step is { id, title, lesson, words, recap, check }:
 *   lesson  { point, example }, { html } for a topic with no questions, or null
 *   words   [{ name, language, meaning, note, spec }], or null
 *   recap   { grade, title, point } of the same skill at the grade below, or null
 *   check   (rng) => question on just this step, or null
 */
import topicsApi from "./topics.js";
import session from "./session.js";
import givesAway from "./gives-away.js";

const MAX_DRAWS = 20;

// A question the step's own stave does not answer, where one can be drawn.
function drawCheck(draw, lesson) {
  return (rng) => {
    let q = draw(rng);
    for (let i = 1; i < MAX_DRAWS && lesson && lesson.example && givesAway.givesAway(lesson.example, q); i++) q = draw(rng);
    return q;
  };
}

function recapOf(content, unit) {
  const below = session.gradeLadder(content, unit, unit.grade).slice(0, -1).pop();
  if (!below) return null;
  const { id, title } = below.scheduledObjective;
  return { grade: below.grade, title, point: below.microLessons[id].point };
}

function objectiveSteps(content, topic, objective) {
  const lesson = topic.microLessons[objective.id];
  const groups = (topic.vocabulary || []).filter((g) => g.objectiveId === objective.id);
  if (groups.length) {
    return groups.map((g, i) => ({
      id: `${objective.id}#${i + 1}`, title: g.title, lesson: i ? null : { point: lesson.point, example: null }, words: g.words, recap: null, check: g.check,
    }));
  }
  return [{
    id: objective.id, title: objective.title, lesson, words: null,
    recap: recapOf(content, session.objectiveUnit(topic, objective.id)),
    check: drawCheck((rng) => topic.questions.forObjective(objective.id, rng), lesson),
  }];
}

function chapterOf(content, topic) {
  const steps = typeof topic.questions === "function"
    ? topic.objectives.flatMap((o) => objectiveSteps(content, topic, o))
    : [{ id: topic.id, title: topic.title, lesson: { html: topic.what }, words: null, recap: null, check: null }];
  return { grade: topic.grade, topic, steps };
}

function chapter(content, topicId) {
  const topic = topicsApi.find(content, topicId, { curriculum: "written" });
  return topic ? chapterOf(content, topic) : null;
}

function chapters(content, grade) {
  return topicsApi.list(content, { curriculum: "written" }).filter((t) => t.grade === grade).map((t) => chapterOf(content, t));
}

const stepsLeft = (c, taught) => c.steps.filter((s) => !taught[s.id]).length;

function progress(list, taught) {
  const total = list.reduce((n, c) => n + c.steps.length, 0);
  const left = list.reduce((n, c) => n + stepsLeft(c, taught), 0);
  return { done: total - left, total, next: list.find((c) => stepsLeft(c, taught)) || null };
}

function nextChapter(list, topicId, taught) {
  const at = list.findIndex((c) => c.topic.id === topicId);
  return list.slice(at + 1).concat(list.slice(0, at + 1)).find((c) => stepsLeft(c, taught)) || null;
}

function nextStep(c, taught) {
  return Math.max(0, c.steps.findIndex((s) => !taught[s.id]));
}

function isTaught(taught, objectiveId) {
  return Object.keys(taught).some((id) => id === objectiveId || id.startsWith(objectiveId + "#"));
}

const api = { chapter, chapters, progress, nextChapter, nextStep, isTaught };

export default api;
