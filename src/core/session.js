/* core/session.js - session assembly.
 *
 * Turns the curriculum + the learner's SRS state into a concrete list of
 * questions for one practice run. Responsibilities:
 *   - Filter topics to the chosen grade (plus lower grades as foundation review).
 *   - Order the candidate pool by SRS urgency (weak / overdue first), and
 *     alternate writing-on-the-staff and choice objectives where urgency ties.
 *   - Support two modes: "daily" (mixed review across unlocked grades) and
 *     "path" (a learning path that leads with the current grade).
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

const SESSION_LEN = 10;

// Session domain buckets (issue #22). Untagged written topics default to
// Theory and aural topics are always Aural (see core/topics.js).
// Physics/History are hand-tagged on the handful of existing topics whose
// content is genuinely acoustics or historical-fact flavour, not invented.
const DOMAINS = ["Theory", "Aural", "Physics", "History"];
const DEFAULT_RECIPE = { Theory: 4, Aural: 3, Physics: 2, History: 1 };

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

// Written-theory topics. Aural topics join a session only where build()
// and domainTopics() mix them in deliberately; code that wants every topic
// across both curricula uses topics.js's list instead.
function allTopics(content) {
  return topicsApi.list(content, { curriculum: "written" });
}

function quizableTopics(content) {
  return topicsApi.list(content, { curriculum: "written", quizable: true });
}

function auralTopics(content) {
  return topicsApi.list(content, { curriculum: "aural", quizable: true });
}

// Topics eligible for a given grade: that grade and everything below it.
function gradeTopics(content, grade) {
  return quizableTopics(content).filter((t) => t.grade <= (grade || 4));
}

// Initial Grade (aural grade 0) is a standalone entry section, not foundation
// review, so no session pool includes it.
function inAuralPool(topic, grade) {
  return topic.grade > 0 && topic.grade <= grade;
}

// The combined domain pool a recipe draws from: theory topics plus aural
// topics, both restricted to the chosen grade and below.
function domainTopics(content, grade) {
  const g = grade || 4;
  return gradeTopics(content, grade)
    .concat(auralTopics(content).filter((t) => inAuralPool(t, g)));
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
 * every mixed session.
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

// Staff answers first, then alternating with choices, each kind in its own
// order. Applied only to units of equal urgency: there the syllabus listing
// would decide, and it puts reading drills before writing ones, so a session
// could fill up before any writing came.
function alternateAnswerKinds(units) {
  const staff = [], other = [];
  for (const unit of units) (answersOnStaff(unit) ? staff : other).push(unit);
  const out = [];
  for (let k = 0; k < Math.max(staff.length, other.length); k++) {
    if (k < staff.length) out.push(staff[k]);
    if (k < other.length) out.push(other[k]);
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

// Order the candidate pool by urgency: unseen, then due, then not-yet-due
// objectives, weakest first within each (see srs.priority). Ties, such as a
// run of unseen objectives, go to the higher grade, nearest the one being
// studied. In "path" mode, current-grade topics get a boost that lifts them
// above lower-grade topics in the same tier inside a mixed-grade pool (recipe
// assembly draws each domain from grades at once, so the boost is what makes
// that pool lead with the current grade).
function orderPool(topics, srsMap, now, grade, mode) {
  const S = srs;
  const map = srsMap || {};
  const scored = scheduleUnits(topics).map((t) => {
    let p = S.priority(unitCard(map, t), now);
    if (mode === "path" && t.grade === grade) p += 5e8; // lead with current grade
    return { t, p };
  });
  scored.sort((a, b) => b.p - a.p || (b.t.grade || 0) - (a.t.grade || 0));
  const tied = (a, b) => a.p === b.p && (a.t.grade || 0) === (b.t.grade || 0);
  return runs(scored, tied).flatMap((run) => alternateAnswerKinds(run.map((x) => x.t)));
}

// Current-grade ordering for "path" (learning-path) mode: a curriculum walk.
// Never-seen topics come first in their declared (syllabus) order so the
// learner progresses through new material in sequence; already-seen topics
// follow for reinforcement, also in syllabus order, due ones before those not
// yet due. Daily mode instead orders the same topics purely by SRS urgency
// (weakest/most-overdue first), so the two modes sequence the current grade
// differently even before their quotas diverge.
function progressionOrder(topics, srsMap, now) {
  const S = srs;
  const map = srsMap || {};
  const units = scheduleUnits(topics);
  const tier = (t) => {
    const card = unitCard(map, t);
    if (S.evidence(card) <= 0) return 0;
    return S.isDue(card, now) ? 1 : 2;
  };
  const tiers = [[], [], []];
  for (const unit of units) tiers[tier(unit)].push(unit);
  return tiers.flatMap(alternateAnswerKinds);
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

// A learning path leads with the current grade, so it reserves only a minimal
// diagnostic slice of earlier-grade review rather than the daily-mix fraction.
const PATH_LOWER_SLICE = 2;

// Upper bound on aural cards folded into one daily/path session.
const AURAL_DAILY_MAX = 3;

// Aural topics whose spaced-repetition schedule has come due, so daily/path
// sessions resurface them rather than leaving aural practice to depend on the
// learner visiting the Aural tab. "Due" here is strict (seen and past dueAt),
// unlike srs.isDue which also counts never-scheduled cards - so a learner
// with no aural history gets a theory-only mix.
function dueAuralTopics(content, grade, srsMap, now) {
  const g = grade || 4;
  const map = srsMap || {};
  const due = scheduleUnits(auralTopics(content)).filter((t) => {
    if (!inAuralPool(t, g)) return false;
    const card = unitCard(map, t);
    return !!(card && card.dueAt != null && card.dueAt <= now);
  });
  return orderPool(due, map, now);
}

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

// Fill each recipe domain's quota from its own weakest/most-overdue topics,
// in recipe key order (deterministic); a domain with too few available
// topics simply falls short and the final backfill in build() tops it up
// from the whole pool, so a thin Physics/History pool degrades gracefully
// rather than failing to fill the session.
function buildByDomain(opts, recipe) {
  const { content, settings, srsMap, rng, now } = opts;
  const length = opts.length || SESSION_LEN;
  const grade = settings.grade;
  const mode = settings.mode || "daily";
  const pool = domainTopics(content, grade);
  const seen = new Set();
  let picks = [];
  Object.keys(recipe).forEach((domain) => {
    const remaining = length - picks.length;
    if (remaining <= 0) return;
    const want = Math.min(recipe[domain] || 0, remaining);
    if (!want) return;
    const domainPool = pool.filter((t) => t.domain === domain);
    picks = picks.concat(assemble(orderPool(domainPool, srsMap, now, grade, mode), want, rng, seen));
  });
  if (picks.length < length) {
    picks = picks.concat(assemble(orderPool(pool, srsMap, now, grade, mode), length - picks.length, rng, seen));
  }
  return picks.slice(0, length);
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
 * Build a full practice session. For grade >= 2 a diagnostic slice of
 * lower-grade questions is guaranteed alongside the grade-level questions.
 * "daily" mode ranks the current grade by SRS urgency with a ~30% lower-grade
 * slice; "path" mode walks the current grade as a curriculum progression
 * (unseen topics first, in syllabus order) with only a minimal lower-grade
 * slice, so the two modes assemble genuinely different sessions. Passing a
 * `recipe` (domain name -> desired count, e.g. DEFAULT_RECIPE) switches to
 * domain-quota assembly instead of the plain priority mix. Either way, the
 * result is passed through cognitive-load balancing before it's returned.
 * `stretch` (0..1, default 0) is the share of the plain mix to draw from the
 * grade above the working one; those picks carry `stretch: true`.
 * @param {{ content, settings:{grade,mode}, srsMap, rng, now, length?, recipe?, stretch? }} opts
 * @returns {Array<{ topic, q, stretch?: boolean }>}
 */
function build(opts) {
  const { content, settings, srsMap, rng, now } = opts;
  const length = opts.length || SESSION_LEN;
  const grade = settings.grade;
  const mode = settings.mode || "daily";

  if (opts.recipe) {
    const recipe = opts.recipe === true ? DEFAULT_RECIPE : opts.recipe;
    return loadBalance(buildByDomain(opts, recipe), srsMap).slice(0, length);
  }

  const isPath = mode === "path";
  const all = gradeTopics(content, grade);
  // Path mode walks the current grade as a curriculum progression; daily mode
  // ranks it by SRS urgency. This ordering difference, together with the wider
  // current-grade quota below, is what makes the two modes assemble genuinely
  // different sessions.
  const orderCurrent = (pool) => isPath ? progressionOrder(pool, srsMap, now) : orderPool(pool, srsMap, now, grade, mode);

  // Reserve a bounded, due-first slice for aural cards that have come due.
  // Empty when the learner has no due aural history, in which case the rest of
  // assembly (and its rng draws) is exactly the theory-only mix.
  const seen = new Set();
  const dueAural = dueAuralTopics(content, grade, srsMap, now);
  const auralQuota = Math.min(AURAL_DAILY_MAX, dueAural.length, Math.max(0, length - 1));
  const auralPicks = assemble(dueAural, auralQuota, rng, seen);
  const bodyLength = length - auralPicks.length;

  // Stretch picks come from the grade above, in syllabus order; at least one
  // slot stays for the working grade.
  const stretchQuota = Math.min(bodyLength - 1, Math.round(bodyLength * (opts.stretch || 0)));
  const stretchTopics = stretchQuota > 0
    ? progressionOrder(quizableTopics(content).filter((t) => t.grade === grade + 1), srsMap, now) : [];
  const stretchPicks = assemble(stretchTopics, stretchQuota, rng, seen).map((p) => Object.assign(p, { stretch: true }));
  const coreLength = bodyLength - stretchPicks.length;

  const lowerTopics = orderPool(all.filter((t) => t.grade < grade), srsMap, now, grade, mode);
  const currentTopics = orderCurrent(all.filter((t) => t.grade === grade));

  // Quotas take only objectives that are due (or new), at most once each;
  // spare slots then go to the rest of the pool by urgency.
  const S = srs;
  const takeDue = (units, n) => {
    const due = units.filter((t) => S.isDue(unitCard(srsMap, t), now));
    return assemble(due, Math.min(n, due.length), rng, seen);
  };

  let picks;
  // No lower grades available (Grade 1, or nothing seen below): single pool.
  if (grade <= 1 || !lowerTopics.length || !currentTopics.length) {
    picks = takeDue(orderCurrent(all), coreLength);
  } else {
    const lowerQuota = isPath
      ? Math.min(coreLength - 1, PATH_LOWER_SLICE)
      : Math.min(coreLength - 1, Math.max(2, Math.round(coreLength * LOWER_GRADE_FRACTION)));
    const current = takeDue(currentTopics, coreLength - lowerQuota);
    const lower = takeDue(lowerTopics, coreLength - current.length);
    picks = interleave(current, lower);
  }
  if (picks.length < coreLength) {
    const used = new Set(picks.map((p) => cardKey(p.topic)));
    const ranked = orderPool(all, srsMap, now, grade, mode);
    const rest = ranked.filter((t) => !used.has(cardKey(t)));
    picks = picks.concat(assemble(rest.length ? rest : ranked, coreLength - picks.length, rng, seen));
  }
  picks = picks.slice(0, coreLength);
  picks = stretchPicks.length ? interleave(picks, stretchPicks) : picks;
  picks = auralPicks.length ? interleave(picks, auralPicks) : picks;
  return loadBalance(picks, srsMap).slice(0, length);
}

// A session drilling only `units` (topics or objective units), round-robin.
function buildSingle(units, rng, length) {
  return assemble(units, length || SESSION_LEN, rng);
}

const api = {
  SESSION_LEN, DOMAINS, DEFAULT_RECIPE, HIGH_EFFORT_MS,
  allTopics, quizableTopics, auralTopics, gradeTopics, domainTopics,
  objectiveUnit, unitRef, unitFor, scheduleUnits, gradeLadder, drillLabel, cardKey, unitCard, answersOnStaff, alternateAnswerKinds,
  orderPool, progressionOrder, assemble, build, buildByDomain,
  buildSingle, qSig, setWarn, isHighEffort, loadBalance,
};

export default api;
