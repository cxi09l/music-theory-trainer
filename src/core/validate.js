/** core/validate.js - schema contracts for content.
 *
 * Two shapes are validated:
 *   - a Topic: the curriculum node authored in content/curriculum.js
 *   - a Question: the object a topic's generator returns
 *
 * A question either offers `choices` with one `answer`, carries
 * `extract.parts`, several such questions on the one extract its prompt shows,
 * or carries `describe`: categories the learner describes in their own words
 * (content/aural/describe.js), with `answer` a model description.
 * A choice is HTML: text, or a staff placeholder (notation.js staffHTML)
 * whose label is how it reads as text.
 *
 * Validation runs in three places:
 *   1. Tests assert the whole curriculum and large samples of generated
 *      questions are valid (a malformed question fails the suite).
 *   2. A dev build flag (?dev) revalidates every generated question and logs
 *      structured warnings.
 *   3. The session builder skips any runtime-invalid question gracefully rather
 *      than letting one bad item crash practice.
 *
 * Default export: the module's API object.
 *
 * @typedef {{ prompt: string, choices?: string[], answer?: string,
 *   explanation?: string, audio?: Function, a11yText?: string,
 *   extract?: { parts: Array<{ prompt: string, choices: string[], answer: string,
 *     explanation?: string }> },
 *   describe?: { open: boolean, require: number, categories: Array<{ id: string,
 *     label: string, values: string[], answer: string, explanation?: string }> },
 *   meta: { objectiveId: string, taskKind: string, strand: string,
 *     difficulty: number, choiceNotes?: Object<string, string>,
 *     about?: string[], shows?: string[] } }} Question
 */
import givesAway from "./gives-away.js";
import topics from "./topics.js";
import objectives from "./objectives.js";

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

// Strip HTML tags so we can check the *visible* prompt is non-empty and detect
// notation-only prompts that need a text alternative.
function stripHtml(html) {
  return String(html).replace(/<[^>]*>/g, " ").replace(/&[a-z]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function hasStaff(html) {
  return /<svg[\s>]/.test(String(html)) || /class="staff/.test(String(html));
}

// A question answered by picking one of `choices`, or one part of an extract set.
function checkChoices(q, errors, where) {
  if (!Array.isArray(q.choices)) {
    errors.push(where + "choices must be an array");
  } else {
    if (q.choices.length < 2) errors.push(where + "choices must have at least 2 options");
    if (q.choices.some((c) => !isNonEmptyString(c))) {
      errors.push(where + "every choice must be a non-empty string");
    }
    const unique = new Set(q.choices);
    if (unique.size !== q.choices.length) {
      errors.push(where + "choices contain duplicates: " + JSON.stringify(q.choices));
    }
  }

  if (!isNonEmptyString(q.answer)) {
    errors.push(where + "answer must be a non-empty string");
  } else if (Array.isArray(q.choices) && q.choices.indexOf(q.answer) === -1) {
    errors.push(where + "answer '" + q.answer + "' is not among choices " + JSON.stringify(q.choices));
  }
}

function checkDescribe(d, errors) {
  const cats = d && d.categories;
  if (!Array.isArray(cats) || !cats.length) {
    errors.push("describe.categories must be a non-empty array");
    return;
  }
  if (typeof d.open !== "boolean") errors.push("describe.open must be true or false");
  if (!Number.isInteger(d.require) || d.require < 1 || d.require > cats.length) {
    errors.push("describe.require must be a whole number from 1 to the number of categories");
  } else if (!d.open && d.require !== cats.length) {
    errors.push("describe.require must be every category unless the learner chooses which to describe");
  }
  if (new Set(cats.map((c) => c && c.id)).size !== cats.length) errors.push("describe categories must have different ids");
  cats.forEach((c, i) => {
    const where = `describe category ${i + 1}: `;
    if (!c || !isNonEmptyString(c.id) || !isNonEmptyString(c.label)) {
      errors.push(where + "needs an id and a label");
      return;
    }
    checkChoices({ choices: c.values, answer: c.answer }, errors, where);
    checkExplanation(c, errors, where);
  });
}

function checkExplanation(q, errors, where) {
  if (q.explanation !== undefined && typeof q.explanation !== "string") {
    errors.push(where + "explanation, when present, must be a string");
  }
}

// meta.choiceNotes says what a wrong choice really is, as a hint before
// another try.
function checkChoiceNotes(q, errors) {
  Object.entries(q.meta.choiceNotes).forEach(([choice, note]) => {
    const where = `question.meta.choiceNotes["${choice}"]`;
    if (choice === q.answer || !(q.choices || []).includes(choice)) errors.push(where + " is not a wrong choice");
    if (!isNonEmptyString(note)) errors.push(where + " must be a non-empty string");
    else if (givesAway.namesAnswer(note, q, choice)) errors.push(where + " names the answer");
  });
}

/**
 * Validate a generated question object.
 * @param {Question} q
 * @returns {{ ok: boolean, errors: string[], warnings: string[] }}
 */
function validateQuestion(q) {
  const errors = [];
  const warnings = [];

  if (!q || typeof q !== "object") {
    return { ok: false, errors: ["question is not an object"], warnings };
  }

  if (!isNonEmptyString(q.prompt)) {
    errors.push("prompt must be a non-empty string");
  } else if (stripHtml(q.prompt).length === 0 && !hasStaff(q.prompt)) {
    errors.push("prompt has no visible text or notation");
  }

  if (q.extract !== undefined) {
    const parts = q.extract && q.extract.parts;
    if (!Array.isArray(parts) || parts.length < 2) {
      errors.push("extract.parts must be an array of at least 2 parts");
    } else {
      parts.forEach((part, i) => {
        const p = part || /** @type {any} */ ({});
        const where = `extract part ${i + 1}: `;
        if (!isNonEmptyString(p.prompt)) errors.push(where + "prompt must be a non-empty string");
        checkChoices(p, errors, where);
        checkExplanation(p, errors, where);
      });
    }
  } else if (q.describe !== undefined) {
    checkDescribe(q.describe, errors);
    if (!isNonEmptyString(q.answer)) errors.push("answer must be a non-empty model description");
  } else {
    checkChoices(q, errors, "");
  }
  checkExplanation(q, errors, "");

  if (q.audio !== undefined && typeof q.audio !== "function") {
    errors.push("audio, when present, must be a function");
  }
  if (q.a11yText !== undefined && !isNonEmptyString(q.a11yText)) {
    errors.push("a11yText, when present, must be a non-empty string");
  }

  const meta = q.meta;
  const objectiveMeta = meta && {
    id: meta.objectiveId,
    taskKind: meta.taskKind,
    strand: meta.strand,
    difficulty: meta.difficulty,
  };
  if (!objectives.validQuestionMeta(objectiveMeta)) {
    errors.push("meta must contain a valid objectiveId, taskKind, strand and difficulty");
  }

  // Accessibility: a notation-only prompt is unreadable to a screen reader
  // without a text alternative.
  if (isNonEmptyString(q.prompt) && hasStaff(q.prompt) && !isNonEmptyString(q.a11yText)) {
    warnings.push("prompt contains notation but has no a11yText alternative");
  }

  if (q.meta && q.meta.choiceNotes) checkChoiceNotes(q, errors);
  ["about", "shows"].forEach((field) => {
    const subjects = meta && meta[field];
    if (subjects !== undefined && !(Array.isArray(subjects) && subjects.every(isNonEmptyString))) {
      errors.push(`meta.${field}, when present, must be an array of non-empty strings`);
    }
  });
  return { ok: errors.length === 0, errors, warnings };
}

function checkExample(x, errors, where) {
  if (!isNonEmptyString(x.caption) || !x.spec || (x.sound !== null && !(Array.isArray(x.sound) && x.sound.length))) {
    errors.push(where + " needs a caption, a spec, and a sound or null");
  }
}

// Longer than this and a point is a lesson, not a reminder beside a question.
const MAX_POINT_WORDS = 45;

function checkMicroLessons(t, errors) {
  const ids = (t.objectives || []).map((o) => o.id);
  ids.filter((id) => !t.microLessons[id]).forEach((id) => errors.push("topic.microLessons has no lesson for " + id));
  Object.entries(t.microLessons).filter(([, lesson]) => lesson).forEach(([id, lesson]) => {
    const where = `topic.microLessons["${id}"]`;
    if (!ids.includes(id)) errors.push(where + " is not one of the topic's objectives");
    const words = String(lesson.point || "").replace(/<[^>]*>/g, "").trim().split(/\s+/).filter(Boolean).length;
    if (!words || words > MAX_POINT_WORDS) errors.push(`${where} needs a point of 1 to ${MAX_POINT_WORDS} words, not ${words}`);
    if (lesson.example !== null) checkExample(lesson.example || {}, errors, where + ".example");
  });
}

/**
 * Validate a curriculum topic node (structure only; the generator's *output*
 * is validated separately and lazily).
 */
function validateTopic(t) {
  const errors = [];
  const warnings = [];
  if (!t || typeof t !== "object") {
    return { ok: false, errors: ["topic is not an object"], warnings };
  }
  if (!isNonEmptyString(t.id)) errors.push("topic.id must be a non-empty string");
  if (!isNonEmptyString(t.title)) errors.push("topic.title must be a non-empty string");
  if (!isNonEmptyString(t.why)) warnings.push("topic '" + t.id + "' has no 'why' hook");
  if (!isNonEmptyString(t.what)) warnings.push("topic '" + t.id + "' has no 'what' lesson");
  ["history", "exam"].forEach((field) => {
    if (t[field] !== undefined && !isNonEmptyString(t[field])) {
      errors.push("topic." + field + " must be a non-empty string when present");
    }
  });
  (t.examples || []).forEach((x, i) => checkExample(x, errors, `topic.examples[${i}]`));
  if (t.microLessons) checkMicroLessons(t, errors);
  if (t.questions !== null && typeof t.questions !== "function") {
    errors.push("topic.questions must be a function or null");
  }
  if (typeof t.questions === "function") {
    if (!Array.isArray(t.objectives) || !t.objectives.length) {
      errors.push("quizable topic must declare at least one learning objective");
    } else {
      const objectiveIds = new Set();
      t.objectives.forEach((objective) => {
        if (!objectives.validDefinition(objective)) {
          errors.push("topic has an invalid learning objective");
        } else if (objectiveIds.has(objective.id)) {
          errors.push("topic has duplicate learning objective: " + objective.id);
        } else {
          objectiveIds.add(objective.id);
        }
      });
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Validate the whole curriculum: structure of every grade/topic plus global
 * invariants (unique topic ids, sane grade numbers).
 */
function validateContent(content) {
  const errors = [];
  const warnings = [];
  const seenIds = new Set();
  const objectiveDefinitions = new Map();
  if (!content || !Array.isArray(content.grades)) {
    return { ok: false, errors: ["content.grades must be an array"], warnings };
  }
  topics.gradeGroups(content).forEach((g) => {
    if (!Number.isInteger(g.grade)) errors.push("grade.grade must be an integer: " + JSON.stringify(g.grade));
    if (!Array.isArray(g.topics)) {
      errors.push("grade " + g.grade + " has no topics array");
      return;
    }
    g.topics.forEach((t) => {
      const r = validateTopic(t);
      r.errors.forEach((e) => errors.push("grade " + g.grade + " / " + (t && t.id) + ": " + e));
      r.warnings.forEach((w) => warnings.push(w));
      if (t && t.id) {
        if (seenIds.has(t.id)) errors.push("duplicate topic id: " + t.id);
        seenIds.add(t.id);
      }
      (t && t.objectives || []).forEach((objective) => {
        const prior = objectiveDefinitions.get(objective.id);
        if (prior && (prior.title !== objective.title || prior.strand !== objective.strand
          || prior.taskKind !== objective.taskKind || prior.difficulty !== objective.difficulty)) {
          errors.push("conflicting definition for learning objective: " + objective.id);
        } else if (!prior) {
          objectiveDefinitions.set(objective.id, objective);
        }
      });
    });
  });
  return { ok: errors.length === 0, errors, warnings };
}

// Throwing wrappers for test paths.
function assertQuestion(q, context) {
  const r = validateQuestion(q);
  if (!r.ok) {
    throw new Error("Invalid question" + (context ? " (" + context + ")" : "") + ": " + r.errors.join("; "));
  }
  return q;
}

const api = {
  validateQuestion, validateTopic, validateContent, assertQuestion,
  stripHtml, hasStaff,
};

export default api;
