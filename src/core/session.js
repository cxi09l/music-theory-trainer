/* core/session.js - session assembly.
 *
 * Turns the curriculum + the learner's SRS state into a concrete list of
 * questions for one practice run. Responsibilities:
 *   - Filter one curriculum's topics (written theory or aural) to the chosen
 *     grade, plus lower grades as foundation review. A session never mixes the
 *     two curricula.
 *   - Order the candidate pool by SRS urgency (unseen, then weak / overdue), and
 *     where urgency ties, spread it over the strands and alternate
 *     writing-on-the-staff and choice objectives.
 *   - Generate distinct questions (no repeat within a session).
 *   - Validate every generated question and SKIP invalid ones gracefully,
 *     logging a structured warning, so one bad generator never crashes practice.
 *
 * Deterministic: given the same content, state, seed and `now`, it builds the
 * same session - which is what the tests assert.
 *
 * Default export: the module's API object.
 */
import topicsApi from "./topics.js";
import validate from "./validate.js";
import srs from "./srs.js";
import objectivesApi from "./objectives.js";
import strands from "./strands.js";

const SESSION_LEN = 10;

// Topic domains. Untagged written topics default to
// Theory and aural topics are always Aural (see core/topics.js).
// Physics/History are hand-tagged on the handful of existing topics whose
// content is genuinely acoustics or historical-fact flavour, not invented.
const DOMAINS = ["Theory", "Aural", "Physics", "History"];

// avgMs at/above this reads as "the learner visibly struggled or thought
// hard", not just normal recall time. srs.MAX_RESPONSE_MS (60s) is the
// outlier cap for the whole scale; this is a third of that.
const HIGH_EFFORT_MS = 20000;

// Overridable sink for structured warnings about invalid generated questions.
let warn = function (info) {
  if (typeof console !== "undefined" && console.warn) {
    console.warn("[content] invalid question skipped", info);
  }
};
function setWarn(fn) { warn = fn; }

// Written-theory topics; code that wants every topic across both curricula
// uses topics.js's list instead.
function allTopics(content) {
  return topicsApi.list(content, { curriculum: "written" });
}

/** @param {"written"|"aural"} [curriculum] defaults to written */
function quizableTopics(content, curriculum) {
  return topicsApi.list(content, { curriculum: curriculum || "written", quizable: true });
}

function auralTopics(content) {
  return quizableTopics(content, "aural");
}

/**
 * The practice pool for a grade: one curriculum's quizable topics at that grade
 * and below. Initial Grade (aural grade 0) is a standalone entry section, not
 * foundation review, so no pool includes it.
 * @param {"written"|"aural"} [curriculum] defaults to written
 */
function gradeTopics(content, grade, curriculum) {
  return quizableTopics(content, curriculum)
    .filter((t) => t.grade > 0 && t.grade <= (grade || 4));
}

function unitOf(topic, objective) {
  return Object.assign({}, topic, { scheduledObjectiveId: objective.id, scheduledObjective: objective });
}

/** The unit that drills only `objectiveId` of `topic`, or null if the topic has no such objective. */
function objectiveUnit(topic, objectiveId) {
  const objective = (topic.objectives || []).find((o) => o.id === objectiveId);
  return objective ? unitOf(topic, objective) : null;
}

/** A stored reference to a whole topic or one objective unit, as unitFor reads it back. */
function unitRef(unit) {
  return { topicId: unit.id, objectiveId: unit.scheduledObjectiveId || null };
}

/** The quizable topic, or objective unit, that `ref` names; null if content no longer has it. */
function unitFor(content, ref) {
  const topic = topicsApi.find(content, ref.topicId, { quizable: true });
  return topic && ref.objectiveId ? objectiveUnit(topic, ref.objectiveId) : topic;
}

function scheduleUnits(topics) {
  return (topics || []).flatMap((topic) => {
    if (topic.scheduledObjectiveId || !Array.isArray(topic.objectives) || !topic.objectives.length) return [topic];
    return topic.objectives.map((objective) => unitOf(topic, objective));
  });
}

/**
 * `unit` preceded by the units for the same skill at lower grades, up to
 * `maxGrade`, lowest grade first. Initial Grade is left out, as it is from
 * every scheduled session.
 */
function gradeLadder(content, unit, maxGrade) {
  const stem = objectivesApi.stem(unit.scheduledObjectiveId);
  const byId = new Map();
  topicsApi.list(content, { quizable: true })
    .filter((t) => t.grade > 0 && t.grade < unit.grade && t.grade <= maxGrade)
    .forEach((t) => (t.objectives || []).forEach((o) => {
      // Some objectives are shared by two topics; drill each once.
      if (objectivesApi.stem(o.id) === stem && !byId.has(o.id)) byId.set(o.id, unitOf(t, o));
    }));
  return [...byId.values(), unit];
}

/** A session heading for drilling `units`: the skill, and its grade span when there are several. */
function drillLabel(units) {
  const last = units[units.length - 1];
  const title = (last.scheduledObjective || last).title;
  return units.length > 1 ? `${title}, Grades ${units[0].grade}-${last.grade}` : title;
}

// Objectives answered by writing on the staff rather than picking a choice.
const STAFF_ANSWER_KINDS = new Set(["construct", "transcribe"]);

function answersOnStaff(unit) {
  return !!(unit.scheduledObjective && STAFF_ANSWER_KINDS.has(unit.scheduledObjective.taskKind));
}

// One from each list in turn, `first` leading; the longer list's remainder follows.
function alternate(first, second) {
  const out = [];
  for (let k = 0; k < Math.max(first.length, second.length); k++) {
    if (k < first.length) out.push(first[k]);
    if (k < second.length) out.push(second[k]);
  }
  return out;
}

function strandOf(unit) {
  return unit.scheduledObjective && strands.ofObjective(unit.scheduledObjective);
}

/**
 * Equally urgent units in the order to ask them: staff answers and choices
 * alternate, staff first, and each place goes to the strand with the fewest
 * units so far, counting any in `practised`. Listing order settles the rest.
 * The syllabus lists reading before writing, and terms, signs and extracts
 * last, so on its own it would hold those back until everything else was done.
 */
function spread(units, practised = []) {
  const counts = new Map();
  const countOf = (unit) => counts.get(strandOf(unit)) || 0;
  const tally = (unit) => counts.set(strandOf(unit), countOf(unit) + 1);
  practised.forEach(tally);
  const left = units.slice();
  const out = [];
  while (left.length) {
    const wantStaff = out.length % 2 === 0;
    const ofKind = left.filter((unit) => answersOnStaff(unit) === wantStaff);
    const next = (ofKind.length ? ofKind : left).reduce((best, unit) => (countOf(unit) < countOf(best) ? unit : best));
    left.splice(left.indexOf(next), 1);
    tally(next);
    out.push(next);
  }
  return out;
}

// Consecutive items for which sameRun holds, as arrays.
function runs(items, sameRun) {
  const out = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (last && sameRun(last[0], item)) last.push(item);
    else out.push([item]);
  }
  return out;
}

function cardKey(topic) {
  return topic.scheduledObjectiveId || topic.id;
}

function unitCard(srsMap, topic) {
  const map = srsMap || {};
  return map[cardKey(topic)] || map[topic.id];
}

// One unit per card: some objectives are shared by two topics. The higher
// grade's unit is kept, as orderPool would rank it first.
function uniqueUnits(units) {
  const byKey = new Map();
  for (const unit of units) {
    const kept = byKey.get(cardKey(unit));
    if (!kept || (unit.grade || 0) > (kept.grade || 0)) byKey.set(cardKey(unit), unit);
  }
  return [...byKey.values()];
}

// Order the candidate pool by urgency: unseen, then due, then not-yet-due
// objectives, weakest first within each (see srs.priority). Ties, such as a
// run of unseen objectives, go to the higher grade, nearest the one being
// studied, and within a grade are spread over the strands, those least
// practised at that grade first. Due misses are lifted to alternate with the
// unseen objectives: a grade can hold weeks of unseen ones, and a missed skill
// should come back within days without halting progress.
function orderPool(topics, srsMap, now) {
  const scored = uniqueUnits(scheduleUnits(topics)).map((t) => {
    const card = unitCard(srsMap, t);
    return { t, p: srs.priority(card, now), tier: srs.tier(card, now), grade: t.grade || 0 };
  });
  scored.sort((a, b) => b.p - a.p || b.grade - a.grade);
  const tied = (a, b) => a.p === b.p && a.grade === b.grade;
  const tierOf = new Map(scored.map((x) => [x.t, x.tier]));
  const ranked = runs(scored, tied).flatMap((run) => {
    if (run.length === 1) return [run[0].t];
    const practised = scored.filter((x) => x.tier !== "unseen" && x.grade === run[0].grade && !tied(x, run[0]));
    return spread(run.map((x) => x.t), practised.map((x) => x.t));
  });

  const missed = [], unseen = [], rest = [];
  for (const unit of ranked) {
    const tier = tierOf.get(unit);
    (tier === "missed" ? missed : tier === "unseen" ? unseen : rest).push(unit);
  }
  return alternate(missed, unseen).concat(rest);
}

// A stable signature so a session never shows the same question twice.
function qSig(q) {
  return q.answer + "¦" + q.prompt;
}

// Build distinct, valid questions by drawing topics round-robin from `pool`.
// An optional shared `seen` set lets several assemble() calls avoid producing
// the same question across pools (used when interleaving grades).
function assemble(pool, n, rng, seen) {
  if (!pool.length) return [];
  seen = seen || new Set();
  const out = [];
  let i = 0, guard = 0;
  const maxGuard = n * 80;
  while (out.length < n && guard < maxGuard) {
    guard++;
    const topic = pool[i % pool.length];
    i++;
    for (let attempt = 0; attempt < 15; attempt++) {
      let q;
      try {
        q = topic.scheduledObjectiveId && typeof topic.questions.forObjective === "function"
          ? topic.questions.forObjective(topic.scheduledObjectiveId, rng)
          : topic.questions(rng);
      } catch (err) {
        warn({ topicId: topic.id, reason: "generator threw: " + (err && err.message) });
        break; // skip this topic this round
      }
      const result = validate.validateQuestion(q);
      if (!result.ok) {
        warn({ topicId: topic.id, reason: result.errors.join("; ") });
        continue; // try regenerating
      }
      const sig = qSig(q);
      if (!seen.has(sig)) {
        seen.add(sig);
        out.push({ topic, q });
        break;
      }
    }
  }
  return out;
}

// Fraction of a higher-grade session reserved for lower-grade questions, so we
// always sample what the learner already knows - useful diagnostically when
// they're struggling with grade-level material.
const LOWER_GRADE_FRACTION = 0.3;

// Spread the (minority) lower-grade picks evenly through the current-grade
// picks, starting with a current-grade question. Deterministic.
function interleave(current, lower) {
  const out = [];
  const total = current.length + lower.length;
  let ai = 0, bi = 0;
  for (let i = 0; i < total; i++) {
    const wantLower = Math.round((i + 1) * lower.length / total);
    if (bi < wantLower && bi < lower.length) out.push(lower[bi++]);
    else if (ai < current.length) out.push(current[ai++]);
    else if (bi < lower.length) out.push(lower[bi++]);
  }
  return out;
}

// A pick counts as "high effort" when its objective's rolling avgMs (from SRS
// state) shows the learner visibly labouring over it.
function isHighEffort(topic, srsMap) {
  const card = topic && unitCard(srsMap, topic);
  return !!(card && typeof card.avgMs === "number" && card.avgMs >= HIGH_EFFORT_MS);
}

// Cognitive-load balancing: never stack two high-effort picks back to back.
// When one follows another, swap in the nearest later low-effort pick so the
// learner gets a break before the next grind. Pure reorder - the same
// questions come out, just resequenced - so it stays deterministic.
function loadBalance(picks, srsMap) {
  const out = picks.slice();
  for (let i = 0; i < out.length - 1; i++) {
    if (!isHighEffort(out[i].topic, srsMap) || !isHighEffort(out[i + 1].topic, srsMap)) continue;
    for (let j = i + 2; j < out.length; j++) {
      if (!isHighEffort(out[j].topic, srsMap)) {
        const swap = out[i + 1];
        out[i + 1] = out[j];
        out[j] = swap;
        break;
      }
    }
  }
  return out;
}

/**
 * Build a full practice session from one curriculum. The current grade is
 * ranked by SRS urgency; for grade >= 2 a ~30% diagnostic slice of lower-grade
 * questions is guaranteed alongside it. The result is passed through
 * cognitive-load balancing before it's returned.
 * `stretch` (0..1, default 0) is the share of the session to draw from the
 * grade above the working one; those picks carry `stretch: true`.
 * @param {{ content, settings:{grade}, srsMap, rng, now, curriculum?: "written"|"aural", length?, stretch? }} opts
 * @returns {Array<{ topic, q, stretch?: boolean }>}
 */
function build(opts) {
  const { content, settings, srsMap, rng, now, curriculum } = opts;
  const length = opts.length || SESSION_LEN;
  const grade = settings.grade;
  const all = gradeTopics(content, grade, curriculum);
  const seen = new Set();

  // At least one slot stays for the working grade.
  const stretchQuota = Math.min(length - 1, Math.round(length * (opts.stretch || 0)));
  const stretchTopics = stretchQuota > 0
    ? orderPool(quizableTopics(content, curriculum).filter((t) => t.grade === grade + 1), srsMap, now) : [];
  const stretchPicks = assemble(stretchTopics, stretchQuota, rng, seen).map((p) => Object.assign(p, { stretch: true }));
  const coreLength = length - stretchPicks.length;

  const lowerTopics = orderPool(all.filter((t) => t.grade < grade), srsMap, now);
  const currentTopics = orderPool(all.filter((t) => t.grade === grade), srsMap, now);

  // Quotas take only objectives that are due (or new), at most once each;
  // spare slots then go to the rest of the pool by urgency.
  const takeDue = (units, n) => {
    const due = units.filter((t) => srs.isDue(unitCard(srsMap, t), now));
    return assemble(due, Math.min(n, due.length), rng, seen);
  };

  let picks;
  // No lower grades available (Grade 1, or nothing seen below): single pool.
  if (grade <= 1 || !lowerTopics.length || !currentTopics.length) {
    picks = takeDue(orderPool(all, srsMap, now), coreLength);
  } else {
    const lowerQuota = Math.min(coreLength - 1, Math.max(2, Math.round(coreLength * LOWER_GRADE_FRACTION)));
    const current = takeDue(currentTopics, coreLength - lowerQuota);
    const lower = takeDue(lowerTopics, coreLength - current.length);
    picks = interleave(current, lower);
  }
  if (picks.length < coreLength) {
    const used = new Set(picks.map((p) => cardKey(p.topic)));
    const ranked = orderPool(all, srsMap, now);
    const rest = ranked.filter((t) => !used.has(cardKey(t)));
    picks = picks.concat(assemble(rest.length ? rest : ranked, coreLength - picks.length, rng, seen));
  }
  picks = stretchPicks.length ? interleave(picks, stretchPicks) : picks;
  return loadBalance(picks, srsMap);
}

// A session drilling only `units` (topics or objective units), round-robin.
function buildSingle(units, rng, length) {
  return assemble(units, length || SESSION_LEN, rng);
}

const api = {
  SESSION_LEN, DOMAINS, HIGH_EFFORT_MS,
  allTopics, quizableTopics, auralTopics, gradeTopics,
  objectiveUnit, unitRef, unitFor, scheduleUnits, gradeLadder, drillLabel, cardKey, unitCard, answersOnStaff, spread,
  orderPool, assemble, build,
  buildSingle, qSig, setWarn, isHighEffort, loadBalance,
};

export default api;
