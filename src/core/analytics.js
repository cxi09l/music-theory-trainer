/* core/analytics.js - local-only learning analytics.
 *
 * Read-only derivations over the SRS card map and the curriculum: which learning
 * objectives are weak, overall and per-grade accuracy, response-time signals. Everything
 * stays on the device - nothing is sent anywhere. Used to surface "focus areas"
 * on the home screen and to bias session assembly toward weak topics.
 *
 * Default export: the module's API object.
 */
import srs from "./srs.js";
import curriculum from "./curriculum-manifest.js";

const WEAKNESS_THRESHOLD = 0.34;

function cardStats(card) {
  const s = srs;
  const c = card || s.defaultCard();
  return {
    seen: c.seen || 0,
    correct: c.correct || 0,
    accuracy: s.accuracy(c),
    box: c.box || 0,
    avgMs: c.avgMs,
    weakness: s.weakness(c),
    evidence: s.evidence(c),
  };
}

function cardMastery(card) {
  const s = srs;
  return 0.5 * s.accuracy(card) + 0.5 * (s.clampBox(card.box) / s.MAX_BOX);
}

const mean = (xs) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);

function uniqueObjectives(topics) {
  const seen = new Set();
  const out = [];
  (topics || []).forEach((topic) => {
    const objectives = topic.objectives && topic.objectives.length
      ? topic.objectives
      : [{ id: topic.id, title: topic.title, strand: topic.domain || "notation", taskKind: "recognise", difficulty: topic.grade }];
    objectives.forEach((objective) => {
      if (seen.has(objective.id)) return;
      seen.add(objective.id);
      out.push(Object.assign({}, objective, {
        topicId: topic.id,
        topicTitle: topic.title,
        grade: topic.grade,
      }));
    });
  });
  return out;
}

function objectiveCard(srsMap, objective) {
  const map = srsMap || {};
  return map[objective.id] || map[objective.topicId];
}

function objectiveProgress(srsMap, objective, topicId, now) {
  const map = srsMap || {};
  const card = map[objective.id];
  if (!card || srs.evidence(card) <= 0) {
    return { objective, attempted: false, secure: false, due: false, weak: false, weakness: 0 };
  }
  const weakness = srs.weakness(card);
  return {
    objective,
    attempted: true,
    secure: srs.isConfirmed(card),
    due: card.dueAt != null && card.dueAt <= now,
    weak: weakness >= WEAKNESS_THRESHOLD,
    weakness,
    topicId,
  };
}

// `secure` is true only when every objective counted is secure.
function statusOf({ due, weak, secure, attempted }) {
  if (due) return "due";
  if (weak) return "needs-work";
  if (secure) return "secure";
  return attempted ? "in-progress" : "new";
}

const OBJECTIVE_LABELS = { due: "Due", "needs-work": "Needs work", secure: "Secure", "in-progress": "Started", new: "New" };

/** One objective's review status, on the same scale as topicProgress. */
function objectiveStatus(srsMap, objective, now = Date.now()) {
  const status = statusOf(objectiveProgress(srsMap, objective, null, now));
  return { status, label: OBJECTIVE_LABELS[status] };
}

const SKILL_STATES = { due: "due", "needs-work": "learning", "in-progress": "learning", secure: "secure", new: "unseen" };

/** How many of `objectives` are in each review state; the four states add up to `total`. */
function skillCounts(srsMap, objectives, now = Date.now()) {
  const counts = { unseen: 0, learning: 0, due: 0, secure: 0, total: objectives.length };
  objectives.forEach((objective) => { counts[SKILL_STATES[objectiveStatus(srsMap, objective, now).status]]++; });
  return counts;
}

/**
 * Objective-level progress for one curriculum topic. Legacy topic-level cards
 * can make a topic due or weak, but cannot certify every objective in a broad
 * topic because they do not identify which skill supplied the evidence.
 */
function topicProgress(srsMap, topic, now = Date.now()) {
  const map = srsMap || {};
  const objectives = topic && topic.objectives && topic.objectives.length
    ? topic.objectives
    : [{ id: topic.id, title: topic.title }];
  const states = objectives.map((objective) => objectiveProgress(map, objective, topic.id, now));
  const exactAttempted = states.filter((state) => state.attempted);
  const legacy = exactAttempted.length ? null : map[topic.id];
  const legacyAttempted = !!(legacy && srs.evidence(legacy) > 0);
  const legacyWeakness = legacyAttempted ? srs.weakness(legacy) : 0;
  const dueStates = states.filter((state) => state.due);
  const weakStates = states.filter((state) => state.weak).sort((a, b) => b.weakness - a.weakness);
  const legacyDue = legacyAttempted && legacy.dueAt != null && legacy.dueAt <= now;
  const legacyWeak = legacyAttempted && legacyWeakness >= WEAKNESS_THRESHOLD;
  const secure = states.filter((state) => state.secure).length
    + (objectives.length === 1 && legacyAttempted && srs.isConfirmed(legacy) ? 1 : 0);
  const attempted = exactAttempted.length + (legacyAttempted ? 1 : 0);
  const due = dueStates.length + (legacyDue ? 1 : 0);
  const weak = weakStates.length + (legacyWeak ? 1 : 0);
  const status = statusOf({ due, weak, secure: objectives.length > 0 && secure === objectives.length, attempted });

  let label = "New";
  if (status === "due") label = due === 1 ? "1 skill due" : `${due} skills due`;
  else if (status === "needs-work") label = weak === 1 ? "1 skill needs work" : `${weak} skills need work`;
  else if (status === "secure") label = `${secure} of ${objectives.length} skills secure`;
  else if (status === "in-progress") label = `${attempted} of ${objectives.length} skills started`;

  return {
    total: objectives.length,
    attempted,
    secure,
    due,
    weak,
    status,
    label,
    focus: (dueStates[0] || weakStates[0] || {}).objective || null,
    legacy: legacyAttempted,
  };
}

/**
 * Learning objectives the learner is weakest at, highest need first.
 * @returns {Array<{ id, title, topicId, topicTitle, grade, weakness, accuracy, seen }>}
 */
function weakAreas(srsMap, topics, limit = 3) {
  const map = srsMap || {};
  return uniqueObjectives(topics)
    .filter((objective) => srs.evidence(objectiveCard(map, objective)) > 0)
    .map((objective) => {
      const st = cardStats(objectiveCard(map, objective));
      return {
        id: objective.id,
        title: objective.title,
        topicId: objective.topicId,
        topicTitle: objective.topicTitle,
        grade: objective.grade,
        weakness: st.weakness,
        accuracy: st.accuracy,
        seen: st.seen,
      };
    })
    .filter((x) => x.weakness >= WEAKNESS_THRESHOLD) // only genuinely shaky objectives
    .sort((a, b) => b.weakness - a.weakness)
    .slice(0, limit);
}

function overall(srsMap) {
  const map = srsMap || {};
  let seen = 0, correct = 0, evidence = 0, earned = 0;
  Object.keys(map).forEach((id) => {
    const card = srs.normalizeCard(map[id]);
    seen += card.seen;
    correct += card.correct;
    evidence += card.evidence;
    earned += card.earned;
  });
  return { seen, correct, evidence, earned, accuracy: evidence ? earned / evidence : null };
}

function byGrade(srsMap, topics) {
  const map = srsMap || {};
  const out = {};
  uniqueObjectives(topics).forEach((objective) => {
    const c = objectiveCard(map, objective);
    if (!c || !c.seen) return;
    const g = (out[objective.grade] = out[objective.grade] || {
      seen: 0, correct: 0, evidence: 0, earned: 0,
    });
    g.seen += c.seen;
    g.correct += c.correct;
    g.evidence += srs.evidence(c);
    g.earned += srs.normalizeCard(c).earned;
  });
  Object.keys(out).forEach((g) => {
    out[g].accuracy = out[g].evidence ? out[g].earned / out[g].evidence : null;
  });
  return out;
}

// Per-grade coverage and mastery (0..1), used to estimate an overall level.
function gradeMastery(srsMap, topics) {
  const S = srs;
  const map = srsMap || {};
  const byG = {};
  uniqueObjectives(topics).forEach((objective) => {
    (byG[objective.grade] = byG[objective.grade] || []).push(objective);
  });
  const out = {};
  Object.keys(byG).forEach((g) => {
    const list = byG[g];
    const attempted = list.map((objective) => objectiveCard(map, objective)).filter((card) => S.evidence(card) > 0);
    const cards = list.map((objective) => objectiveCard(map, objective)).filter((card) => S.isConfirmed(card));
    out[+g] = { grade: +g, mastery: mean(cards.map(cardMastery)), seen: cards.length, attempted: attempted.length, total: list.length };
  });
  return out;
}

// A grade counts as "demonstrated" when this share of its curriculum
// objectives is secure at this mastery. The share is taken over every
// objective the curriculum lists for the grade, including ones the app has no
// questions for, so a grade the app only partly covers cannot be certified.
// The same share of assessable objectives sets the cap on the level.
const DEMO_COVERAGE = 0.7;
const DEMO_MASTERY = 0.75;

/**
 * Per-grade demonstration state against the curriculum manifest. An objective
 * is assessable when at least one question family implements it, and secure
 * when every implementing family has a confirmed card. A "partial" objective
 * can be secured without its missing task forms; `partialSecure` counts those
 * so the level detail can say so. `topics` only resolves
 * cards keyed by a topic id rather than an objective id; every manifest
 * objective counts whether or not its topic is passed.
 */
function manifestGrades(srsMap, topics, manifest) {
  const S = srs;
  const map = srsMap || {};
  const units = new Map(uniqueObjectives(topics).map((unit) => [unit.id, unit]));
  const cardFor = (id) => objectiveCard(map, units.get(id) || { id });
  const out = {};
  const secureCards = {};
  manifest.forEach((entry) => {
    const g = (out[entry.stage] = out[entry.stage] || {
      grade: entry.stage, total: 0, assessable: 0, secure: 0, partialSecure: 0, attempted: 0, mastery: 0,
    });
    g.total++;
    const cards = entry.implementations.map((family) => cardFor(family.objectiveId));
    if (!cards.length) return;
    g.assessable++;
    if (cards.some((card) => S.evidence(card) > 0)) g.attempted++;
    if (!cards.every((card) => S.isConfirmed(card))) return;
    g.secure++;
    if (entry.status === "partial") g.partialSecure++;
    (secureCards[g.grade] = secureCards[g.grade] || []).push(...cards);
  });
  Object.values(out).forEach((g) => { g.mastery = mean((secureCards[g.grade] || []).map(cardMastery)); });
  return out;
}

/**
 * Estimate the learner's overall theory level from local performance. The level
 * is the highest grade for which that grade AND every grade below it are
 * "demonstrated" (enough curriculum objectives secure, high enough mastery) - a
 * competence floor, not a single lucky topic. It never exceeds `cap`, the highest
 * grade (with every grade below it) whose assessable objectives reach the
 * coverage bar; above the cap, progress is reported as building blocks rather
 * than a grade. This is an estimate from practice here, not an assessment.
 * @param {object} [manifest] curriculum objectives; defaults to curriculum-manifest.js's `MANIFEST`
 * @returns {{ level: number|null, cap: number, label: string, detail: string,
 *   grades: object, beyond: Array<{ grade, secure, assessable }> }}
 */
function estimatedLevel(srsMap, topics, manifest = curriculum.MANIFEST) {
  const gm = manifestGrades(srsMap, topics, manifest);
  const grades = Object.values(gm).sort((a, b) => a.grade - b.grade);
  let cap = 0;
  for (const g of grades) {
    if (g.assessable / g.total >= DEMO_COVERAGE) cap = g.grade;
    else break;
  }
  const beyond = grades.filter((g) => g.grade > cap && g.attempted > 0)
    .map((g) => ({ grade: g.grade, secure: g.secure, assessable: g.assessable }));
  if (!grades.some((g) => g.attempted > 0)) {
    return { level: null, cap, label: "New", detail: "Answer a few questions and your estimated level appears here.", grades: gm, beyond };
  }
  let level = 0;
  for (const g of grades) {
    if (g.secure / g.total >= DEMO_COVERAGE && g.mastery >= DEMO_MASTERY) level = g.grade;
    else break;
  }
  const working = grades.find((g) => g.grade > level && g.grade <= cap && g.attempted > 0);
  const label = level ? "Grade " + level : "Starting out";
  const parts = [];
  if (!level) parts.push("Building the Grade 1 foundations.");
  else if (level === cap) parts.push(`Solid through Grade ${level}, the highest level this app can currently assess.`);
  else parts.push(`Solid through Grade ${level}.`);
  const partial = grades.filter((g) => g.grade <= level).reduce((sum, g) => sum + g.partialSecure, 0);
  if (partial) {
    parts.push(`${partial} of the objectives counted have no writing drill yet.`);
  }
  if (working) parts.push(`Working on Grade ${working.grade}.`);
  beyond.forEach((g) => parts.push(`Grade ${g.grade} building blocks: ${g.secure} of ${g.assessable}.`));
  return { level, cap, label, detail: parts.join(" "), grades: gm, beyond };
}

// A step down needs this much evidence at the working grade, at this
// accuracy or below, before it is worth raising.
const STRUGGLE_MIN_EVIDENCE = 12;
const STRUGGLE_ACCURACY = 0.5;

/**
 * Whether the learner's working grade looks out of step with their practice.
 * Up: every grade through the working grade is demonstrated (see
 * estimatedLevel), so suggest the grade after the estimate. Down: accuracy at
 * the working grade is poor over enough answers AND the grade below is not
 * demonstrated, so suggest one grade lower. One step at a time, so a long run
 * of misses never drops a learner several grades on one reading.
 * @returns {{ direction: "up"|"down", from: number, grade: number, reason: string }|null}
 */
function gradeSuggestion(srsMap, topics, currentGrade, manifest = curriculum.MANIFEST) {
  const est = estimatedLevel(srsMap, topics, manifest);
  if (est.level == null) return null;
  const top = Math.max(...manifest.map((entry) => entry.stage));
  const make = (direction, grade, reason) => ({ direction, from: currentGrade, grade, reason });

  if (est.level >= currentGrade && currentGrade < top) {
    const grade = Math.min(est.level + 1, top);
    return make("up", grade, `You're solid through Grade ${est.level}, so Grade ${grade} is the next step.`);
  }

  const here = byGrade(srsMap, topics)[currentGrade];
  if (currentGrade > 1 && est.level < currentGrade - 1 && here
      && here.evidence >= STRUGGLE_MIN_EVIDENCE && here.accuracy <= STRUGGLE_ACCURACY) {
    return make("down", currentGrade - 1,
      `You're getting ${Math.round(here.accuracy * 100)}% at Grade ${currentGrade} and Grade ${currentGrade - 1} isn't secure yet, so it may help to consolidate it first.`);
  }
  return null;
}

const api = {
  WEAKNESS_THRESHOLD,
  STRUGGLE_MIN_EVIDENCE,
  STRUGGLE_ACCURACY,
  gradeSuggestion,
  cardStats,
  uniqueObjectives,
  objectiveCard,
  objectiveProgress,
  objectiveStatus,
  skillCounts,
  topicProgress,
  weakAreas,
  overall,
  byGrade,
  gradeMastery,
  manifestGrades,
  estimatedLevel,
};

export default api;
