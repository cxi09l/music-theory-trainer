/* core/auto-grade.js - moving the working grade with the learner's results.
 *
 * Scheduled theory sessions record each answer, right or wrong, against the
 * grade of its topic in a short rolling window per grade. From those windows:
 *   - stretchShare: once the working grade is going well, a growing share of
 *     each session is drawn from the grade above it, held at STRETCH_MIN while
 *     the working grade has skills that have never come up;
 *   - decide: enough reliable answers at that next grade, with the working
 *     grade solid and all its skills met, moves the learner up; a run of poor
 *     answers at the working grade moves them down one.
 * Accuracy alone would pass over whatever a grade had yet to ask.
 * The windows only hold recent answers, so old mistakes age out, and a move in
 * either direction leaves the other direction's evidence to rebuild before it
 * can fire, which keeps the grade from bouncing between sessions.
 *
 * DOM-free and pure: the history is a plain object (grade -> array of 0/1,
 * oldest first) that core/state.js persists.
 *
 * Default export: the module's API object.
 */
import analytics from "./analytics.js";
import manifest from "./curriculum-manifest.js";

const WINDOW = 20;

// The working grade must have this many answers at STRETCH_FROM accuracy
// before any next-grade questions appear; the share then rises with accuracy
// to STRETCH_MAX at STRETCH_FULL.
const STRETCH_MIN_ANSWERS = 10;
const STRETCH_FROM = 0.75;
const STRETCH_FULL = 0.95;
const STRETCH_MIN = 0.1;
const STRETCH_MAX = 0.4;

const PROMOTE_MIN_ANSWERS = 12;
const PROMOTE_ACCURACY = 0.8;
const DEMOTE_MIN_ANSWERS = 12;
const DEMOTE_ACCURACY = 0.5;

/** A clean copy of a stored history: grades 1-8, 0/1 entries, at most WINDOW each. */
function normalize(h) {
  const out = {};
  if (!h || typeof h !== "object" || Array.isArray(h)) return out;
  Object.keys(h).forEach((k) => {
    const g = Number(k);
    if (Number.isInteger(g) && g >= 1 && g <= 8 && Array.isArray(h[k])) {
      out[k] = h[k].slice(-WINDOW).map((x) => (x === 1 ? 1 : 0));
    }
  });
  return out;
}

/** The highest grade with practice questions. */
function topGrade(topics) {
  return topics.reduce((top, t) => Math.max(top, t.grade), 0);
}

function windowFor(history, grade) {
  const list = history && history[grade];
  return Array.isArray(list) ? list : [];
}

function record(history, grade, correct) {
  const next = Object.assign({}, history || {});
  next[grade] = windowFor(history, grade).concat(correct ? 1 : 0).slice(-WINDOW);
  return next;
}

function clear(history, grade) {
  const next = Object.assign({}, history || {});
  delete next[grade];
  return next;
}

/** @returns {{ answers: number, correct: number, accuracy: number|null }} */
function recent(history, grade) {
  const list = windowFor(history, grade);
  const correct = list.reduce((sum, x) => sum + x, 0);
  return { answers: list.length, correct, accuracy: list.length ? correct / list.length : null };
}

/**
 * How many of the grade's skills have been practised at least once. Enrichment
 * goes past what the grade asks for, so it is not counted.
 * @returns {{ met: number, total: number }}
 */
function coverage(srsMap, topics, grade) {
  const skills = analytics.uniqueObjectives(topics.filter((t) => t.grade === grade)).filter((o) => !manifest.isEnrichment(o.id));
  const { total, unseen } = analytics.skillCounts(srsMap, skills);
  return { met: total - unseen, total };
}

const covered = ({ met, total }) => met >= total;

/**
 * Share of a theory session (0..STRETCH_MAX) to draw from grade + 1.
 * @param {number} topGrade the highest grade with practice questions
 * @param {{ met: number, total: number }} skills the working grade's coverage
 */
function stretchShare(history, grade, topGrade, skills) {
  if (grade >= topGrade) return 0;
  const here = recent(history, grade);
  if (here.answers < STRETCH_MIN_ANSWERS || here.accuracy < STRETCH_FROM) return 0;
  if (!covered(skills)) return STRETCH_MIN;
  const t = Math.min(1, (here.accuracy - STRETCH_FROM) / (STRETCH_FULL - STRETCH_FROM));
  return STRETCH_MIN + t * (STRETCH_MAX - STRETCH_MIN);
}

const pct = (x) => Math.round(x * 100) + "%";

/**
 * The grade change the recent answers call for, if any.
 * @returns {{ direction: "up"|"down", from: number, to: number, reason: string }|null}
 */
function decide(history, grade, topGrade, skills) {
  const here = recent(history, grade);
  const next = recent(history, grade + 1);
  if (covered(skills) && stretchShare(history, grade, topGrade, skills) > 0 && next.answers >= PROMOTE_MIN_ANSWERS && next.accuracy >= PROMOTE_ACCURACY) {
    return {
      direction: "up", from: grade, to: grade + 1,
      reason: `You got ${next.correct} of your last ${next.answers} Grade ${grade + 1} questions right `
        + `(${pct(next.accuracy)}) while keeping Grade ${grade} at ${pct(here.accuracy)}.`,
    };
  }
  if (grade > 1 && here.answers >= DEMOTE_MIN_ANSWERS && here.accuracy < DEMOTE_ACCURACY) {
    return {
      direction: "down", from: grade, to: grade - 1,
      reason: `You got ${here.correct} of your last ${here.answers} Grade ${grade} questions right (${pct(here.accuracy)}).`,
    };
  }
  return null;
}

const api = {
  WINDOW, STRETCH_FROM, STRETCH_MIN, STRETCH_MAX, PROMOTE_MIN_ANSWERS, PROMOTE_ACCURACY, DEMOTE_MIN_ANSWERS,
  normalize, topGrade, record, clear, recent, coverage, covered, stretchShare, decide, pct,
};

export default api;
