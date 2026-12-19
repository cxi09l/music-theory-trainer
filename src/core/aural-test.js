/* core/aural-test.js - marking an aural test sat under exam conditions.
 *
 * The tests and their questions come from content/aural/exam.js. Examiners
 * mark the aural component as a whole, out of TOTAL_MARKS, rather than test
 * by test, so the mark here is a rough guide: each test counts equally, a
 * test scores the average credit of its questions, and the share of the
 * total that earns is set against the component's result bands
 * (qualification specification, marking criteria, p. 60).
 *
 * A response to one question is { given, credit, self }: what was given
 * (an answer, or a summary of a sung or clapped take), credit from 0 to 1,
 * and whether it was self-reported rather than measured. A sung take earns
 * its graded quality, so a nearly right phrase earns most of the credit.
 *
 * Results are reported by category as well (listening, performing and
 * describing), and record which further chances were taken, since the
 * specification warns that they may affect the mark. Nothing here touches
 * the SRS: a sitting is kept apart from practice (core/state.js
 * recordAuralTest).
 *
 * Default export: the module's API object.
 */
import N from "../notation.js";

const TOTAL_MARKS = 18;

// Highest first: each band runs up to the mark below the next band up.
const BANDS = Object.freeze(/** @type {[string, number][]} */ ([["Distinction", 17], ["Merit", 15], ["Pass", 12], ["Below Pass", 0]])
  .map(([name, min], i, list) => Object.freeze({ name, min, max: i ? list[i - 1][1] - 1 : TOTAL_MARKS })));

const CATEGORIES = Object.freeze(["listening", "performing", "describing"]);
// The further chances a part may allow: one more hearing before answering,
// or one more hearing and a new answer.
const AGAIN = Object.freeze({ REPLAY: "replay", ATTEMPT: "attempt" });

function bandOf(mark) {
  return BANDS.find((b) => mark >= b.min) || BANDS[BANDS.length - 1];
}

const clamp01 = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

// Credit for a question answered by choosing: whole or none.
function chose(q, pick) {
  return { given: pick, credit: pick != null && pick === q.answer ? 1 : 0, self: false };
}

// Credit for a sung, clapped or tapped take: its graded quality where it has
// one, otherwise whole or none.
function performed(q, detected, detail, quality) {
  const pass = detected === q.answer;
  return { given: detail || (pass ? "Matched" : "Not matched"), credit: typeof quality === "number" ? clamp01(quality) : (pass ? 1 : 0), self: false };
}

// Credit for a description by category, given its marking (content/aural/
// describe.js mark and summary), keeping what each category read as so a
// resumed sitting shows it again.
function described(marked, summary, picks) {
  return { given: summary || null, credit: marked.credit, self: false, picks: Object.assign({}, picks) };
}

// Credit when a take was self-reported because the microphone or tapping
// could not measure it.
function selfReported(q, choice) {
  return { given: choice, credit: choice === q.answer ? 1 : 0, self: true };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// A question counts once for each answer it asks for: a description, once
// for each of its features.
const weightOf = (q) => (q.describe ? q.describe.categories.length : 1);

// The mark, band and category totals for `tests` (exam.build) given
// `responses[t][p][i]` for test t, part p, item i (missing means unanswered).
function score(tests, responses) {
  const categories = Object.fromEntries(CATEGORIES.map((c) => [c, { earned: 0, total: 0 }]));
  const testScores = tests.map((t, ti) => {
    let earned = 0;
    let total = 0;
    t.parts.forEach((p, pi) => p.items.forEach((q, ii) => {
      const r = responses[ti] && responses[ti][pi] && responses[ti][pi][ii];
      const w = weightOf(q);
      const credit = (r ? clamp01(r.credit) : 0) * w;
      earned += credit;
      total += w;
      categories[p.category].earned += credit;
      categories[p.category].total += w;
    }));
    return total ? earned / total : 0;
  });
  const mark = Math.round(TOTAL_MARKS * mean(testScores));
  return { mark, band: bandOf(mark).name, categories };
}

const plain = (html) => (html == null ? "" : N.plainText(html));

// The stored result of a finished sitting: its mark, and every question with
// what was given, the answer and the chances used. `chances[t][p]` is
// { plays, again } for each part.
function record(sitting, tests, responses, chances) {
  const s = score(tests, responses);
  const items = [];
  tests.forEach((t, ti) => t.parts.forEach((p, pi) => p.items.forEach((q, ii) => {
    const r = responses[ti] && responses[ti][pi] && responses[ti][pi][ii];
    const used = (chances[ti] && chances[ti][pi]) || {};
    items.push({
      test: t.id, task: p.task, category: p.category, objectiveId: q.meta.objectiveId, topicId: q.meta.topicId,
      prompt: plain(q.prompt), given: r ? plain(r.given) : null, answer: plain(q.answer),
      credit: r ? clamp01(r.credit) : 0, self: !!(r && r.self),
      plays: used.plays || 0, again: !!used.again,
    });
  })));
  return {
    grade: sitting.grade, seed: sitting.seed, startedAt: sitting.startedAt, finishedAt: sitting.finishedAt,
    mark: s.mark, band: s.band,
    categories: Object.fromEntries(CATEGORIES.map((c) => [c, [s.categories[c].earned, s.categories[c].total]])),
    items,
  };
}

const api = { TOTAL_MARKS, BANDS, CATEGORIES, AGAIN, bandOf, chose, performed, described, selfReported, score, record };

export default api;
