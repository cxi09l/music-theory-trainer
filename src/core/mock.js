/* core/mock.js - mock papers: one grade's written theory under exam conditions.
 *
 * A paper takes PER_SECTION objectives from each section of the grade, in a
 * fixed section order, and ends with a set of questions on one printed
 * extract. Within a section, objectives answered by writing on the staff
 * alternate with choice ones, so each section mixes the two task forms where
 * the grade has both. Enrichment families, which a grade's level does not
 * count, are left out.
 *
 * A paper is a pure function of the content, the grade and a seed: the same
 * seed rebuilds the same paper, so a mock can be resumed after a reload,
 * reviewed later, or sat again. Nothing here touches the SRS: a mock's
 * answers are kept apart from practice (see core/state.js recordMock).
 *
 * A response is { earned, picks }: the marks earned, and what was given for
 * each part (one entry, or one per extract part), null where left blank.
 *
 * Default export: the module's API object.
 */
import session from "./session.js";
import manifest from "./curriculum-manifest.js";
import rngApi from "./rng.js";

const SECTIONS = ["rhythm", "notation", "keys", "intervals", "harmony", "terminology"];
const SECTION_TITLES = {
  rhythm: "Rhythm",
  notation: "Pitch and notation",
  keys: "Keys and scales",
  intervals: "Intervals",
  harmony: "Chords",
  terminology: "Terms and signs",
  extract: "Music in context",
};
const PER_SECTION = 2;
const TIME_LIMITS = [0, 30, 60];
const ENRICHMENT = new Set(manifest.ENRICHMENT_FAMILIES);
const ON_STAFF = "(written on the staff)";

const isExtractUnit = (unit) => unit.scheduledObjectiveId.startsWith("analysis.extract.");

function gradeUnits(content, grade) {
  return session.scheduleUnits(session.quizableTopics(content).filter((t) => t.grade === grade))
    .filter((u) => u.scheduledObjectiveId && !ENRICHMENT.has(u.scheduledObjectiveId));
}

/** Grades with an extract set, which are the grades a mock paper covers. */
function grades(content) {
  return content.grades.map((g) => g.grade).filter((g) => gradeUnits(content, g).some(isExtractUnit));
}

function marksOf(q) {
  return q.extract ? q.extract.parts.length : 1;
}

/** The answer as plain text for each part of a question, in part order. */
function answersOf(q) {
  if (q.extract) return q.extract.parts.map((p) => p.answer);
  if (q.buildTask) return [q.buildTask.answerText || ON_STAFF];
  return [q.answer];
}

// Short sections hand their spare places to later sections' other
// objectives, so a paper keeps its length on a grade with few in one strand.
function chooseUnits(units, rng) {
  const bySection = SECTIONS.map((s) => session.alternateAnswerKinds(
    rng.shuffle(units.filter((u) => !isExtractUnit(u) && u.scheduledObjective.strand === s))));
  const chosen = bySection.map((list) => list.slice(0, PER_SECTION));
  const short = SECTIONS.length * PER_SECTION - chosen.flat().length;
  bySection.flatMap((list) => list.slice(PER_SECTION)).slice(0, short)
    .forEach((u) => chosen[SECTIONS.indexOf(u.scheduledObjective.strand)].push(u));
  return chosen.flat().concat(units.filter(isExtractUnit).slice(0, 1));
}

/**
 * The paper for `grade` and `seed`, or null when the grade has no extract set.
 * @returns {{ grade: number, seed: number, items: Array<{ topic, q, objectiveId: string,
 *   objectiveTitle: string, section: string, marks: number }> } | null}
 */
function paper(content, grade, seed) {
  const units = gradeUnits(content, grade);
  if (!units.some(isExtractUnit)) return null;
  const rng = rngApi.create(seed);
  const seen = new Set();
  const items = [];
  chooseUnits(units, rng).forEach((unit) => {
    const [pick] = session.assemble([unit], 1, rng, seen);
    if (!pick) return;
    items.push({
      topic: pick.topic,
      q: pick.q,
      objectiveId: unit.scheduledObjectiveId,
      objectiveTitle: unit.scheduledObjective.title,
      section: isExtractUnit(unit) ? "extract" : unit.scheduledObjective.strand,
      marks: marksOf(pick.q),
    });
  });
  return { grade, seed: rng.seed, items };
}

const earnedOf = (response) => (response ? response.earned : 0);

/** Marks out of the total, overall and by section in paper order. */
function score(p, responses) {
  const sections = [];
  p.items.forEach((item, i) => {
    let s = sections.find((x) => x.section === item.section);
    if (!s) sections.push(s = { section: item.section, title: SECTION_TITLES[item.section], earned: 0, marks: 0 });
    s.earned += earnedOf(responses[i]);
    s.marks += item.marks;
  });
  return {
    earned: sections.reduce((n, s) => n + s.earned, 0),
    marks: sections.reduce((n, s) => n + s.marks, 0),
    sections,
  };
}

/** The stored record of a finished attempt (see core/storage.js normalizeMock). */
function record(p, responses, attempt) {
  const total = score(p, responses);
  return {
    seed: p.seed,
    grade: p.grade,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    limitMin: attempt.limitMin,
    timedOut: !!attempt.timedOut,
    earned: total.earned,
    marks: total.marks,
    items: p.items.map((item, i) => ({
      objectiveId: item.objectiveId,
      topicId: item.topic.id,
      marks: item.marks,
      earned: earnedOf(responses[i]),
      picks: responses[i] ? responses[i].picks : answersOf(item.q).map(() => null),
      answers: answersOf(item.q),
    })),
  };
}

/** True when rebuilding a stored attempt from its seed gives the same questions. */
function matches(p, rec) {
  return !!p && p.items.length === rec.items.length && p.items.every((item, i) =>
    item.objectiveId === rec.items[i].objectiveId
    && answersOf(item.q).join("\n") === rec.items[i].answers.join("\n"));
}

const api = { SECTIONS, SECTION_TITLES, PER_SECTION, TIME_LIMITS, ON_STAFF, grades, paper, answersOf, marksOf, score, record, matches };

export default api;
