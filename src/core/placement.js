/* core/placement.js - the adaptive onboarding placement diagnostic.
 *
 * Two stages, driven entirely by the answers given so far (a pure function of
 * the answer log, so the walk is deterministic and testable without a DOM):
 *
 *   1. Screening: ascending through the grade bands, two anchor objectives per
 *      band, drawn from different strands wherever the band has more than one.
 *      Screening stops at a clear ceiling: a failed band, or two non-secure
 *      bands in a row.
 *   2. Boundary: up to BOUNDARY_BUDGET extra questions on the lowest band whose
 *      evidence is still ambiguous, resolving it either way. If that clears the
 *      ceiling, screening resumes.
 *
 * Anchors are named by objective ID, so reordering topics in content.js never
 * changes which skills the check samples. A band is only "secure" on at least
 * two correct answers, so no recommendation can rest on a single response.
 *
 * Public surface: global `MTT.placement`.
 */
(function (global) {
  "use strict";

  // Per band: the first two anchors are screened; the rest are boundary
  // reserves, a constructed (staff-built) answer first where one exists.
  // Grades 6-8 only offer harmony objectives, so their anchors differ by skill
  // rather than strand. Grade 8 has two objectives, so its reserves are fresh
  // questions from the same two.
  const ANCHORS = {
    1: ["notation.note.read", "rhythm.note-values.g1",
      "notation.note.construct", "keys.signature.g1", "rhythm.time-signature.simple.g1"],
    2: ["keys.signature.major.g2", "rhythm.time-signature.simple.g2",
      "harmony.tonic-triad.construct.g2", "intervals.number.g2", "rhythm.note-values.g2"],
    3: ["intervals.quality.identify.g3", "rhythm.metre.simple-compound",
      "intervals.quality.construct.g3", "keys.minor-scale.forms", "keys.signature.minor.g3"],
    4: ["keys.signature.g4", "rhythm.tuplet.duplet",
      "intervals.quality.construct.g4", "notation.clef.alto", "harmony.primary-triads.function"],
    5: ["harmony.cadence.identify", "notation.transpose.instrument",
      "harmony.dominant-seventh.construct", "intervals.compound", "keys.identify.g5"],
    6: ["harmony.figured-bass.positions", "harmony.non-chord-notes",
      "harmony.dominant-seventh.identify", "harmony.modulation.principles"],
    7: ["harmony.chromatic-chords.g7", "harmony.figured-bass.suspensions",
      "harmony.secondary-sevenths", "harmony.figured-bass.g7"],
    8: ["harmony.augmented-sixths", "harmony.secondary-dominants",
      "harmony.augmented-sixths", "harmony.secondary-dominants"],
  };

  const SCREEN_PER_BAND = 2;
  const BOUNDARY_BUDGET = 3;
  const SECURE_MIN_CORRECT = 2;
  const SECURE_RATIO = 2 / 3;

  const STRAND_LABELS = {
    notation: "notation",
    rhythm: "rhythm",
    keys: "keys and scales",
    intervals: "intervals",
    harmony: "chords and harmony",
    terminology: "terms and signs",
  };

  // Resolve the anchor table against the curriculum. Anchors whose objective is
  // missing from the content are dropped, so a renamed objective degrades the
  // band rather than crashing onboarding (the placement test suite catches it).
  function plan(content, anchors) {
    const table = anchors || ANCHORS;
    const topicFor = new Map();
    (content.grades || []).forEach((g) => g.topics.forEach((t) => {
      if (typeof t.questions !== "function") return;
      (t.questions.objectives || []).forEach((o) => {
        if (!topicFor.has(o.id)) topicFor.set(o.id, { topic: Object.assign({}, t, { grade: g.grade }), objective: o });
      });
    }));
    return Object.keys(table).map(Number).sort((a, b) => a - b).map((grade) => ({
      grade,
      anchors: table[grade]
        .map((id, index) => {
          const hit = topicFor.get(id);
          return hit ? { index, grade, objectiveId: id, strand: hit.objective.strand, topic: hit.topic } : null;
        })
        .filter(Boolean),
    })).filter((band) => band.anchors.length);
  }

  // `answers` entries: { grade, anchorIndex, phase: "screen"|"boundary",
  // outcome: "correct"|"wrong"|"skipped"|"unavailable", strand }.
  // "unavailable" marks an anchor whose question couldn't be shown; it uses up
  // the anchor without counting as evidence.
  function isEvidence(a) { return a.outcome !== "unavailable"; }

  function bandEvidence(answers, grade) {
    const ev = { grade, correct: 0, wrong: 0, skipped: 0, total: 0 };
    answers.forEach((a) => {
      if (a.grade !== grade || !isEvidence(a)) return;
      ev.total++;
      ev[a.outcome]++;
    });
    return ev;
  }

  function status(ev) {
    if (!ev.total) return "unattempted";
    const ratio = ev.correct / ev.total;
    if (ev.correct >= SECURE_MIN_CORRECT && ratio >= SECURE_RATIO) return "secure";
    if (ev.total - ev.correct >= 2) return "failed";
    return "uncertain";
  }

  function attemptedGrades(answers) {
    const seen = [];
    answers.forEach((a) => { if (seen.indexOf(a.grade) === -1) seen.push(a.grade); });
    return seen;
  }

  function ceilingFound(statuses) {
    const n = statuses.length;
    if (!n) return false;
    if (statuses[n - 1] === "failed") return true;
    return n >= 2 && statuses[n - 1] !== "secure" && statuses[n - 2] !== "secure";
  }

  function unusedAnchor(band, answers) {
    const used = new Set(answers.filter((a) => a.grade === band.grade).map((a) => a.anchorIndex));
    return band.anchors.find((anchor) => !used.has(anchor.index)) || null;
  }

  // The next question to ask, or null when the check is complete.
  function next(planBands, answers) {
    const grades = attemptedGrades(answers);
    const byGrade = new Map(planBands.map((b) => [b.grade, b]));

    // Finish screening the current band.
    const current = grades.length ? byGrade.get(grades[grades.length - 1]) : null;
    if (current) {
      const screened = answers.filter((a) => a.grade === current.grade && a.phase === "screen" && isEvidence(a)).length;
      const boundaryHere = answers.some((a) => a.grade === current.grade && a.phase === "boundary");
      if (screened < SCREEN_PER_BAND && !boundaryHere) {
        const anchor = unusedAnchor(current, answers);
        if (anchor) return { anchor, phase: "screen" };
      }
    }

    const statuses = grades.map((g) => status(bandEvidence(answers, g)));
    if (!ceilingFound(statuses)) {
      const following = planBands.find((b) => grades.indexOf(b.grade) === -1 && (!current || b.grade > current.grade));
      if (following) return { anchor: following.anchors[0], phase: "screen" };
    }

    const budget = BOUNDARY_BUDGET - answers.filter((a) => a.phase === "boundary" && isEvidence(a)).length;
    if (budget > 0) {
      for (let i = 0; i < grades.length; i++) {
        if (statuses[i] !== "uncertain") continue;
        const anchor = unusedAnchor(byGrade.get(grades[i]), answers);
        if (anchor) return { anchor, phase: "boundary" };
      }
    }
    return null;
  }

  // Questions still to come, counting the one about to be asked. Simulates the
  // rest of the walk assuming the learner clears every band up to the highest
  // they have answered cleanly so far, plus the next band if it is untried, and
  // misses everything else.
  function remainingEstimate(planBands, answers) {
    const tried = attemptedGrades(answers);
    let clean = 0;
    tried.forEach((g) => {
      const ev = bandEvidence(answers, g);
      if (ev.total && ev.correct === ev.total) clean = Math.max(clean, g);
    });
    const ceiling = tried.indexOf(clean + 1) === -1 ? clean + 1 : clean;
    const sim = answers.slice();
    let count = 0;
    for (let step = next(planBands, sim); step && count < 64; step = next(planBands, sim)) {
      sim.push({ grade: step.anchor.grade, anchorIndex: step.anchor.index, phase: step.phase,
        strand: step.anchor.strand, outcome: step.anchor.grade <= ceiling ? "correct" : "wrong" });
      count++;
    }
    return count;
  }

  function result(planBands, answers) {
    const grades = attemptedGrades(answers).slice().sort((a, b) => a - b);
    const bands = grades.map((grade) => {
      const ev = bandEvidence(answers, grade);
      const strands = {};
      answers.forEach((a) => {
        if (a.grade !== grade || !isEvidence(a)) return;
        const s = strands[a.strand] || (strands[a.strand] = { correct: 0, missed: 0 });
        if (a.outcome === "correct") s.correct++; else s.missed++;
      });
      return Object.assign(ev, { status: status(ev), strands });
    });

    const lowest = planBands.length ? planBands[0].grade : 1;
    let grade = lowest;
    for (let i = 0; i < bands.length; i++) {
      if (bands[i].status !== "secure") break;
      grade = bands[i].grade;
    }

    const above = bands.find((b) => b.grade === grade + 1);
    const topOfScale = planBands.length && grade === planBands[planBands.length - 1].grade
      && bands.some((b) => b.grade === grade && b.status === "secure");
    const likely = topOfScale || (above && above.status === "failed")
      || (!bands.some((b) => b.status === "secure") && bands.length && bands[0].status === "failed");
    const review = [];
    bands.forEach((b) => {
      if (b.grade > grade || b.status !== "secure") return;
      Object.keys(b.strands).forEach((s) => { if (b.strands[s].missed) review.push({ grade: b.grade, strand: s }); });
    });
    return { grade, confidence: likely ? "likely" : "probably", review, bands };
  }

  function strandLabel(strand) {
    return STRAND_LABELS[strand] || strand;
  }

  function listPhrase(parts) {
    if (parts.length < 2) return parts.join("");
    return parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
  }

  // A one-line, uncertainty-aware reading of the result, e.g.
  // "Probably Grade 4, with Grade 3 rhythm worth reviewing."
  function summary(res) {
    const lead = (res.confidence === "likely" ? "Most likely" : "Probably") + " Grade " + res.grade;
    if (!res.review.length) return lead + ".";
    const parts = res.review.map((r) => "Grade " + r.grade + " " + strandLabel(r.strand));
    return lead + ", with " + listPhrase(parts) + " worth reviewing.";
  }

  // Which placement answers may touch the SRS map: misses always (they are real
  // evidence of a gap), correct answers only from a band that ended secure, and
  // "not learnt yet" skips never, so the card stays new rather than lapsed.
  function recordable(answers, res) {
    const secure = new Set(res.bands.filter((b) => b.status === "secure").map((b) => b.grade));
    return answers.filter((a) => a.outcome === "wrong" || (a.outcome === "correct" && secure.has(a.grade)));
  }

  const api = {
    ANCHORS, SCREEN_PER_BAND, BOUNDARY_BUDGET, STRAND_LABELS,
    plan, next, bandEvidence, status, remainingEstimate, result, summary, strandLabel, recordable,
  };

  global.MTT = global.MTT || {};
  global.MTT.placement = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
