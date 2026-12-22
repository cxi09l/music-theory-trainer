/* core/mock.js - mock papers: one grade's written theory under exam conditions.
 *
 * BLUEPRINT holds each grade's exam as the qualification specification sets
 * it out: the sections in order with their titles and marks, the time
 * allowed, and the result bands. Paper building, marking, timing and banding
 * all read it.
 *
 * A section has one place per MARKS_PER_PLACE of its marks. Its objectives
 * take the places in turn: one per topic first, staff-writing and choice
 * alternating where the section has both, then round again when the section
 * has fewer objectives than places. A place is filled by one question, except
 * that a choice place in a section marked `oneMark` is filled by one-mark
 * questions, taken in turn from all the section's choice objectives, so that
 * one slip on a quick question costs one mark. Those questions are each about
 * something different (see subjectOf) for as long as the generators can
 * manage it. Music in context is a set of questions on one printed extract.
 * Enrichment families, which a grade's level does not count, are left out.
 *
 * A topic (see TOPICS) belongs to one place on a paper: the extract's parts
 * claim theirs first, and a section draws only on objectives whose topic
 * neither the extract nor another section has. Within its own section a
 * topic may be asked more than once, never with the same question.
 *
 * Each question is worth its share of its section's real marks, and an
 * extract's parts share its worth equally. The total is out of TOTAL_MARKS,
 * rounded to a whole mark, and banded.
 *
 * A paper is a pure function of the content, the grade and a seed: the same
 * seed rebuilds the same paper, so a mock can be resumed after a reload,
 * reviewed later, or sat again. Nothing here touches the SRS: a mock's
 * answers are kept apart from practice (see core/state.js recordMock).
 *
 * A response is { earned, picks }: the raw marks earned, and what was given
 * for each part (one entry, or one per extract part), null where left blank.
 * A staff answer's response also keeps the staff itself, as `staff`, so the
 * answer can be opened again in the editor.
 *
 * Default export: the module's API object.
 */
import session from "./session.js";
import manifest from "./curriculum-manifest.js";
import rngApi from "./rng.js";

const EXTRACT = "extract";
const TOTAL_MARKS = 75;
// Every section's marks are a multiple of this.
const MARKS_PER_PLACE = 5;

// Highest first: each band runs up to the mark below the next band up.
const BANDS = Object.freeze(/** @type {[string, number][]} */ ([["Distinction", 65], ["Merit", 60], ["Pass", 50], ["Below Pass", 0]])
  .map(([name, min], i, list) => Object.freeze({ name, min, max: i ? list[i - 1][1] - 1 : TOTAL_MARKS })));

const section = (id, title, marks, { oneMark = false } = {}) => Object.freeze({ id, title, marks, oneMark });
const ONE_MARK = { oneMark: true };

// Transcribed from the qualification specification: section titles (p. 26),
// marks per section and result bands (p. 25), time allowed (p. 10).
const LOWER = Object.freeze({
  minutes: 90,
  bands: BANDS,
  sections: Object.freeze([
    section("rhythm", "Rhythm", 15),
    section("notation", "Pitch and transposition", 15),
    section("keys", "Keys and scales", 15, ONE_MARK),
    section("intervals", "Intervals", 10, ONE_MARK),
    section("harmony", "Tonic triads", 10),
    section("terminology", "Terms and signs", 5, ONE_MARK),
    section(EXTRACT, "Music in context", 5),
  ]),
});
const UPPER = Object.freeze({
  minutes: 120,
  bands: BANDS,
  sections: Object.freeze([
    section("rhythm", "Rhythm", 10),
    section("notation", "Pitch and transposition", 10),
    section("keys", "Keys and scales", 15, ONE_MARK),
    section("intervals", "Intervals", 10, ONE_MARK),
    section("harmony", "Triads and chords", 10),
    section("terminology", "Terms, signs and instruments", 10, ONE_MARK),
    section(EXTRACT, "Music in context", 10),
  ]),
});
const BLUEPRINT = Object.freeze({ 1: LOWER, 2: LOWER, 3: LOWER, 4: UPPER, 5: UPPER });

// Section question families and extract part kinds that put the same
// question to the candidate, grouped by topic. A family not listed is a
// topic of its own; a part kind not listed asks about the extract alone.
const TOPICS = Object.freeze({
  key: {
    parts: ["key"],
    families: ["keys.signature.g1", "keys.signature.major.g2", "keys.signature.minor.g2", "keys.signature.major.g3",
      "keys.signature.minor.g3", "keys.signature.g4", "keys.identify.g5"],
  },
  "time-signature": {
    parts: ["time"],
    families: ["rhythm.time-signature.simple.g1", "rhythm.time-signature.simple.g2", "rhythm.metre.simple-compound",
      "rhythm.metre.simple-compound.g4", "rhythm.metre.irregular"],
  },
  "note-name": {
    parts: ["name"],
    families: ["notation.note.read", "notation.accidentals.read", "notation.ledger-lines.read.g2",
      "notation.ledger-lines.read.g3", "notation.clef.alto", "notation.clefs.four"],
  },
  degree: {
    parts: ["degree"],
    families: ["keys.degree-number.g1", "keys.degree-number.g2", "keys.degree-number.g3", "keys.scale-degree.names"],
  },
  interval: {
    parts: ["marked"],
    families: ["intervals.number.g1", "intervals.number.g2", "intervals.quality.identify.g3",
      "intervals.quality.identify.g4", "intervals.quality.g5", "intervals.compound"],
  },
  term: {
    parts: ["tempo", "dynamic"],
    families: ["terminology.terms.g1", "terminology.terms.g2", "terminology.terms.g3", "terminology.terms.g4", "terminology.terms.g5"],
  },
  sign: {
    parts: ["articulation", "hairpin"],
    families: ["terminology.signs.g1", "terminology.signs.g2", "terminology.signs.g4", "terminology.signs.g5"],
  },
  "note-value": {
    parts: ["worth"],
    families: ["rhythm.note-values.g1", "rhythm.note-values.g2", "rhythm.note-values.demisemiquaver",
      "rhythm.note-values.breve", "rhythm.note-values.double-dotted"],
  },
  ornament: { parts: ["ornament"], families: ["terminology.ornaments.sound"] },
  cadence: { parts: ["cadence"], families: ["harmony.cadence.identify", "harmony.cadence.choose-chords"] },
  "clef-rewrite": {
    parts: ["same-sound", "octave"],
    families: ["notation.rewrite.same-pitch.g2", "notation.rewrite.clef.g4", "notation.rewrite.clef.g5", "notation.clefs.octave-rewrite"],
  },
  barlines: { parts: [], families: ["rhythm.barlines.g3", "rhythm.upbeat.barlines.g3"] },
  instrument: {
    parts: ["instrument"],
    families: ["terminology.instruments.passage", "terminology.instruments.percussion", "terminology.instruments-voices"],
  },
});
const CONTEXT_PARTS = Object.freeze(["curve", "value", "values", "highest", "lowest", "rhythm", "hand",
  "count-pitch", "interval-count", "phrase", "repeat", "halves", "scaled-rhythm"]);

const topicByFamily = new Map();
const topicByPart = new Map();
Object.entries(TOPICS).forEach(([topic, t]) => {
  t.families.forEach((id) => topicByFamily.set(id, topic));
  t.parts.forEach((kind) => topicByPart.set(kind, topic));
});

/** The topic a section question family asks about. */
const topicOf = (familyId) => topicByFamily.get(familyId) || familyId;
/** The topic an extract part kind shares with a section, or null. */
const partTopic = (kind) => topicByPart.get(kind) || null;

const ON_STAFF = "(written on the staff)";
// Extract draws tried before a section takes a topic back from the extract.
const EXTRACT_DRAWS = 16;

const isExtractUnit = (unit) => unit.scheduledObjectiveId.startsWith("analysis.extract.");
const unitTopic = (unit) => topicOf(unit.scheduledObjectiveId);

const unitsByContent = new WeakMap();
function gradeUnits(content, grade) {
  if (!unitsByContent.has(content)) unitsByContent.set(content, new Map());
  const byGrade = unitsByContent.get(content);
  if (!byGrade.has(grade)) {
    byGrade.set(grade, session.scheduleUnits(session.quizableTopics(content).filter((t) => t.grade === grade))
      .filter((u) => u.scheduledObjectiveId && !manifest.isEnrichment(u.scheduledObjectiveId)));
  }
  return byGrade.get(grade);
}

/** Grades with a blueprint and an extract set, which are the grades a mock paper covers. */
function grades(content) {
  return content.grades.map((g) => g.grade)
    .filter((g) => BLUEPRINT[g] && gradeUnits(content, g).some(isExtractUnit));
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

function claimedBy(q) {
  return new Set(q.extract.parts.map((p) => partTopic(p.kind)).filter(Boolean));
}

// The first of a section's units for each free topic, in the section's order.
function freeUnits(units, used) {
  const seen = new Set();
  return units.filter((u) => {
    const t = unitTopic(u);
    if (used.has(t) || seen.has(t)) return false;
    seen.add(t);
    return true;
  });
}

const asksOneMark = (pool, unit) => pool.oneMark && !session.answersOnStaff(unit);

// The topics a section has to take back from an extract that claims `claimed`.
// Any section needs one topic of its own. One asked wholly in one-mark
// questions needs as many as it has places, where it has that many, so that a
// long run of them is not all on one topic.
function shortOf(pool, claimed) {
  const topics = [...new Set(pool.units.map(unitTopic))];
  const wanted = pool.units.every((u) => asksOneMark(pool, u)) ? pool.marks / MARKS_PER_PLACE : 1;
  const free = topics.filter((t) => !claimed.has(t)).length;
  return topics.filter((t) => claimed.has(t)).slice(0, Math.max(0, wanted - free));
}

// An extract that leaves every section enough to ask. Failing that, each
// section short of topics takes some back, and the extract drops its parts on
// them.
function drawExtract(unit, pools, rng, seen) {
  let pick = null;
  for (let n = 0; n < EXTRACT_DRAWS; n++) {
    [pick] = session.assemble([unit], 1, rng, seen);
    if (!pick) return null;
    const claimed = claimedBy(pick.q);
    if (pools.every((pool) => !shortOf(pool, claimed).length)) return pick;
  }
  const claimed = claimedBy(pick.q);
  const released = new Set(pools.flatMap((pool) => shortOf(pool, claimed)));
  const parts = pick.q.extract.parts.filter((p) => !released.has(partTopic(p.kind)));
  return Object.assign({}, pick, { q: Object.assign({}, pick.q, { extract: Object.assign({}, pick.q.extract, { parts }) }) });
}

// A section's units in the order they take its places: one per free topic,
// staff and choice alternating, then the free topics' other units.
function rotation(units, taken) {
  const firsts = session.spread(freeUnits(units, taken));
  return firsts.concat(units.filter((u) => !taken.has(unitTopic(u)) && !firsts.includes(u)));
}

// Draws from one objective in search of a subject its section has not asked.
const SUBJECT_DRAWS = 12;

/**
 * What a question is about: the term, sign, key or instrument its generator
 * names in meta.about, or else its wording and answer without the staff.
 */
const subjectOf = (q) => q.meta.about || `${q.prompt.split('<div class="staff-wrap">')[0]}|${q.answer}`;

/**
 * The paper for `grade` and `seed`, or null when the grade has no blueprint
 * or no extract set. `value` is what an item is worth in real marks.
 * @returns {{ grade: number, seed: number, items: Array<{ topic, q, objectiveId: string,
 *   objectiveTitle: string, section: string, marks: number, value: number }> } | null}
 */
function paper(content, grade, seed) {
  const plan = BLUEPRINT[grade];
  const units = plan ? gradeUnits(content, grade) : [];
  const extractUnit = units.find(isExtractUnit);
  if (!extractUnit) return null;
  const rng = rngApi.create(seed);
  const seen = new Set();
  const pools = plan.sections.filter((s) => s.id !== EXTRACT).map((s) => ({
    id: s.id,
    marks: s.marks,
    oneMark: s.oneMark,
    units: rng.shuffle(units.filter((u) => !isExtractUnit(u) && u.scheduledObjective.strand === s.id)),
  }));
  const extract = drawExtract(extractUnit, pools, rng, seen);
  if (!extract) return null;
  const taken = claimedBy(extract.q);
  // `value` is in real marks once `paper` has scaled it to the section's.
  const item = (unit, pick, sectionId, value) => ({
    topic: pick.topic,
    q: pick.q,
    objectiveId: unit.scheduledObjectiveId,
    objectiveTitle: unit.scheduledObjective.title,
    section: sectionId,
    marks: marksOf(pick.q),
    value,
  });
  const sections = pools.map((pool) => {
    const order = rotation(pool.units, taken);
    order.forEach((u) => taken.add(unitTopic(u)));
    const quick = order.filter((u) => asksOneMark(pool, u));
    return { pool, order, next: 0, quick, nextQuick: 0, subjects: new Set(), items: [], dry: false };
  });
  const draw = (unit) => session.assemble([unit], 1, rng, seen)[0];
  // A one-mark question for a section, from the next of its choice objectives
  // that has a subject the section has not asked about. When none has, any new
  // question does. Null once they have all run out.
  const drawQuick = (sec) => {
    let spare = null;
    for (let n = 0; n < sec.quick.length; n++) {
      const unit = sec.quick[sec.nextQuick++ % sec.quick.length];
      for (let k = 0; k < SUBJECT_DRAWS; k++) {
        const pick = draw(unit);
        if (!pick) break;
        if (!sec.subjects.has(subjectOf(pick.q))) return { unit, pick };
        // Not asked, so it stays available.
        seen.delete(session.qSig(pick.q));
        spare = spare || { unit, pick };
      }
    }
    if (spare) seen.add(session.qSig(spare.pick.q));
    return spare;
  };
  // Up to a place's worth of one-mark questions.
  const askQuick = (sec) => {
    const found = [];
    while (found.length < MARKS_PER_PLACE) {
      const next = drawQuick(sec);
      if (!next) break;
      sec.subjects.add(subjectOf(next.pick.q));
      found.push(item(next.unit, next.pick, sec.pool.id, 1));
    }
    return found;
  };
  // Fills a section's next place from its rotation, or returns false once
  // every objective in it has run out.
  const ask = (sec) => {
    for (let n = 0; n < sec.order.length; n++) {
      const unit = sec.order[sec.next++ % sec.order.length];
      if (asksOneMark(sec.pool, unit)) {
        const found = askQuick(sec);
        if (found.length) { sec.items.push(...found); return true; }
        continue;
      }
      const pick = draw(unit);
      if (pick) { sec.items.push(item(unit, pick, sec.pool.id, MARKS_PER_PLACE)); return true; }
    }
    sec.dry = true;
    return false;
  };
  let short = 0;
  sections.forEach((sec) => {
    for (let k = 0; k < sec.pool.marks / MARKS_PER_PLACE; k++) if (sec.dry || !ask(sec)) short++;
  });
  // A generator can run out of distinct questions, so a section may still
  // fall short of its places. Each spare place then goes to the section whose
  // questions are worth most, keeping the paper's length.
  while (short > 0) {
    const open = sections.filter((sec) => !sec.dry);
    if (!open.length) break;
    const best = open.reduce((a, b) => (b.pool.marks / b.items.length > a.pool.marks / a.items.length ? b : a));
    if (ask(best)) short--;
  }
  const items = sections.flatMap((sec) => sec.items).concat(item(extractUnit, extract, EXTRACT, sectionOf(plan, EXTRACT).marks));
  const drawn = (id) => items.filter((it) => it.section === id).reduce((n, it) => n + it.value, 0);
  const scale = new Map(plan.sections.map((s) => [s.id, s.marks / drawn(s.id)]));
  return { grade, seed: rng.seed, items: items.map((it) => Object.assign(it, { value: it.value * scale.get(it.section) })) };
}

/** A grade's blueprint; a grade without one is read as Grades 1-3. */
const planOf = (grade) => BLUEPRINT[grade] || LOWER;

const sectionOf = (plan, id) => plan.sections.find((x) => x.id === id);

/** The specification title of a section of `grade`'s paper, or "". */
function sectionTitle(grade, id) {
  const s = sectionOf(planOf(grade), id);
  return s ? s.title : "";
}

/** The band a whole-mark total out of TOTAL_MARKS falls in. */
function bandOf(grade, total) {
  const bands = planOf(grade).bands;
  return bands.find((b) => total >= b.min) || bands[bands.length - 1];
}

/** Real marks earned by an item carrying { value, marks, earned }. */
const worth = (it) => (it.marks ? it.value * it.earned / it.marks : 0);

/**
 * Real marks by section, in blueprint order, and the banded total, from
 * items carrying { section, value, marks, earned }: a stored record's, or
 * a paper's with the marks earned.
 */
function tally(grade, items) {
  const sections = planOf(grade).sections.map((s) => ({
    section: s.id,
    title: s.title,
    marks: s.marks,
    earned: items.filter((it) => it.section === s.id).reduce((n, it) => n + worth(it), 0),
  }));
  const earned = Math.round(sections.reduce((n, s) => n + s.earned, 0));
  return { earned, marks: TOTAL_MARKS, band: bandOf(grade, earned).name, sections };
}

const isRight = (pick, answer) => pick != null && pick === answer;

/**
 * The response to a chosen-answer `item` given `picks`, one per part with
 * null for a blank, or null when every part is blank.
 */
function respond(item, picks) {
  if (picks.every((x) => x == null)) return null;
  const answers = answersOf(item.q);
  return { picks, earned: picks.filter((x, k) => isRight(x, answers[k])).length };
}

/**
 * The response to a staff answer, whose correctness the staff checker
 * decides; `staff` is the editor's snapshot of it.
 */
const respondStaff = (correct, staff) => ({ picks: [ON_STAFF], earned: correct ? 1 : 0, staff });

/**
 * Whether each part of a stored item { picks, answers, earned, marks } was
 * answered right. A one-part item is right when it earned its marks, since a
 * staff answer's pick is not its answer.
 */
function partsRight(it) {
  return it.answers.length === 1 ? [it.earned >= it.marks] : it.answers.map((a, k) => isRight(it.picks[k], a));
}

/** The stored record of a finished attempt (see core/storage.js normalizeMock). */
function record(p, responses, attempt) {
  const items = p.items.map((item, i) => {
    const answers = answersOf(item.q);
    const r = responses[i];
    return {
      objectiveId: item.objectiveId,
      topicId: item.topic.id,
      section: item.section,
      value: item.value,
      marks: item.marks,
      earned: r ? r.earned : 0,
      picks: r ? r.picks : answers.map(() => null),
      answers,
    };
  });
  const total = tally(p.grade, items);
  return {
    seed: p.seed,
    grade: p.grade,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    limitMin: attempt.limitMin,
    timedOut: !!attempt.timedOut,
    earned: total.earned,
    marks: total.marks,
    items,
  };
}

/** The paper's mark out of TOTAL_MARKS, its band, and the real marks by section. */
function score(p, responses) {
  return tally(p.grade, record(p, responses, {}).items);
}

/** True for a record marked section by section out of TOTAL_MARKS. */
const isBanded = (rec) => rec.marks === TOTAL_MARKS && rec.items.some((it) => it.section);

/** True when rebuilding a stored attempt from its seed gives the same questions. */
function matches(p, rec) {
  return !!p && p.items.length === rec.items.length && p.items.every((item, i) =>
    item.objectiveId === rec.items[i].objectiveId
    && answersOf(item.q).join("\n") === rec.items[i].answers.join("\n"));
}

/**
 * The paper as screens, one per question and one per extract part, in
 * order: { item, part, parts }, `parts` being 1 outside an extract.
 */
function screens(p) {
  return p.items.flatMap((item, i) => Array.from({ length: item.marks }, (_, part) => ({ item: i, part, parts: item.marks })));
}

/** True when the screen's part has an answer in `responses`. */
function answered(screen, responses) {
  const r = responses[screen.item];
  return !!r && r.picks[screen.part] != null;
}

const api = {
  BLUEPRINT, TOTAL_MARKS, MARKS_PER_PLACE, TOPICS, CONTEXT_PARTS, EXTRACT,
  grades, paper, planOf, sectionTitle, answersOf, marksOf, topicOf, partTopic, subjectOf, bandOf, worth, tally, respond, respondStaff,
  partsRight, score, record, isBanded, matches, screens, answered,
};

export default api;
