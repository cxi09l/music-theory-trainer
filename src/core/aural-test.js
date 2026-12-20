/* core/aural-test.js - marking an aural test sat under exam conditions.
 *
 * The tests and their questions come from content/aural/exam.js. Examiners
 * mark the aural component as a whole, out of TOTAL_MARKS, rather than test
 * by test, so the mark here is a rough guide: each test is worth an equal
 * share of TOTAL_MARKS and earns the average credit of its questions, a
 * question left unanswered earning none (so an unanswered test earns none of
 * its share). The rounded total is set against the component's result bands
 * (qualification specification, marking criteria, p. 60), and is shared out
 * among the tests in half marks so that the tests' marks add up to it.
 *
 * A response to one question is { given, credit, self }: what was given
 * (an answer, or a summary of a sung or clapped take), credit from 0 to 1,
 * and whether it was self-reported rather than measured. A sung take earns
 * its graded quality, so a nearly right phrase earns most of the credit.
 *
 * Results record which further chances were taken, since the specification
 * warns that they may affect the mark. Nothing here touches the SRS: a
 * sitting is kept apart from practice (core/state.js recordAuralTest).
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

// A question counts once for each answer it asks for: a description, once
// for each of its features.
const weightOf = (q) => (q.describe ? q.describe.categories.length : 1);

// `mark` shared out in half marks among rows whose exact shares are `exact`
// (adding up to `mark` before rounding), none above its `outOf`: each row
// rounds down, then the half marks left over go to the rows that lost most
// by it. Floating-point error can leave one half mark too many, taken back
// from the row that lost least.
function apportion(mark, exact, outOf) {
  const halves = exact.map((x) => Math.floor(x * 2 + 1e-9));
  let spare = mark * 2 - halves.reduce((a, b) => a + b, 0);
  const byLoss = exact.map((x, i) => i).sort((a, b) => (exact[b] * 2 - halves[b]) - (exact[a] * 2 - halves[a]));
  byLoss.forEach((i) => { if (spare > 0 && halves[i] + 1 <= outOf[i] * 2) { halves[i]++; spare--; } });
  byLoss.reverse().forEach((i) => { if (spare < 0 && halves[i] > 0) { halves[i]--; spare++; } });
  return halves.map((h) => h / 2);
}

// The mark and band for `tests` (exam.build) given `responses[t][p][i]` for
// test t, part p, item i (missing means unanswered), and each test's share
// of the mark as { id, title, marks, outOf }.
function score(tests, responses) {
  const share = tests.length ? TOTAL_MARKS / tests.length : 0;
  const exact = tests.map((t, ti) => {
    let earned = 0;
    let total = 0;
    t.parts.forEach((p, pi) => p.items.forEach((q, ii) => {
      const r = responses[ti] && responses[ti][pi] && responses[ti][pi][ii];
      const w = weightOf(q);
      earned += (r ? clamp01(r.credit) : 0) * w;
      total += w;
    }));
    return total ? share * earned / total : 0;
  });
  const mark = Math.round(exact.reduce((a, b) => a + b, 0));
  const marks = apportion(mark, exact, tests.map(() => share));
  return { mark, band: bandOf(mark).name, tests: tests.map((t, i) => ({ id: t.id, title: t.title, marks: marks[i], outOf: share })) };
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
    mark: s.mark, band: s.band, tests: s.tests,
    items,
  };
}

const api = { TOTAL_MARKS, BANDS, CATEGORIES, AGAIN, bandOf, chose, performed, described, selfReported, apportion, score, record };

export default api;
