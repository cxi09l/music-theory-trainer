import { describe, it, expect } from "vitest";

const { content, placement: P, session, rng } = globalThis.MTT;

// Drive the pure placement walk with a scripted learner. `respond(anchor)`
// returns "correct" | "wrong" | "skipped" for each question asked.
function walk(respond, bands) {
  const plan = bands || P.plan(content);
  const answers = [];
  for (let guard = 0; guard < 60; guard++) {
    const step = P.next(plan, answers);
    if (!step) break;
    answers.push({
      grade: step.anchor.grade, anchorIndex: step.anchor.index, phase: step.phase,
      strand: step.anchor.strand, objectiveId: step.anchor.objectiveId,
      outcome: respond(step.anchor, answers),
    });
  }
  return { answers, res: P.result(plan, answers), plan };
}

const knowsUpTo = (g) => (a) => (a.grade <= g ? "correct" : "wrong");

describe("placement - anchor coverage", () => {
  const plan = P.plan(content);

  it("resolves every anchor objective against the curriculum", () => {
    Object.keys(P.ANCHORS).forEach((grade) => {
      const band = plan.find((b) => b.grade === Number(grade));
      expect(band, "grade " + grade).toBeTruthy();
      expect(band.anchors.length).toBe(P.ANCHORS[grade].length);
      band.anchors.forEach((anchor) => expect(anchor.topic.grade).toBe(Number(grade)));
    });
    expect(plan.map((b) => b.grade)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("screens two distinct skills per band, from two strands wherever the grade offers them", () => {
    plan.forEach((band) => {
      const [a, b] = band.anchors;
      expect(a.objectiveId).not.toBe(b.objectiveId);
      const gradeStrands = new Set(session.quizableTopics(content)
        .filter((t) => t.grade === band.grade).flatMap((t) => t.objectives.map((o) => o.strand)));
      if (gradeStrands.size > 1) expect(a.strand).not.toBe(b.strand);
    });
  });

  it("includes a constructed (staff-built) answer among each Grade 1-5 boundary reserve", () => {
    plan.filter((b) => b.grade <= 5).forEach((band) => {
      const builds = band.anchors.slice(P.SCREEN_PER_BAND).filter((anchor) => {
        const q = anchor.topic.questions.forObjective(anchor.objectiveId, rng.create("b" + band.grade));
        return q && q.buildTask;
      });
      expect(builds.length, "grade " + band.grade).toBeGreaterThan(0);
    });
  });

  it("every anchor generates a valid, non-microphone question", () => {
    plan.forEach((band) => band.anchors.forEach((anchor) => {
      const unit = Object.assign({}, anchor.topic, { scheduledObjectiveId: anchor.objectiveId });
      const picks = session.assemble([unit], 1, rng.create("a" + anchor.objectiveId));
      expect(picks.length, anchor.objectiveId).toBe(1);
      expect(picks[0].q.micTask).toBeFalsy();
      expect(picks[0].q.meta.objectiveId).toBe(anchor.objectiveId);
    }));
  });

  it("does not depend on topic order in content.js", () => {
    const shuffled = Object.assign({}, content, {
      grades: content.grades.map((g) => Object.assign({}, g, { topics: g.topics.slice().reverse() })),
    });
    const ids = (p) => p.map((b) => b.anchors.map((a) => a.objectiveId));
    expect(ids(P.plan(shuffled))).toEqual(ids(plan));
    expect(walk(knowsUpTo(4), P.plan(shuffled)).res.grade).toBe(walk(knowsUpTo(4)).res.grade);
  });
});

describe("placement - band status", () => {
  const ev = (correct, total) => ({ correct, total });
  it("needs two correct answers to call a band secure", () => {
    expect(P.status(ev(1, 1))).toBe("uncertain");
    expect(P.status(ev(2, 2))).toBe("secure");
    expect(P.status(ev(1, 2))).toBe("uncertain");
    expect(P.status(ev(2, 3))).toBe("secure");
    expect(P.status(ev(1, 3))).toBe("failed");
    expect(P.status(ev(0, 2))).toBe("failed");
    expect(P.status(ev(0, 0))).toBe("unattempted");
  });
});

describe("placement - learner profiles", () => {
  it("places a complete beginner at Grade 1 after two questions, no more", () => {
    const { answers, res } = walk(() => "skipped");
    expect(answers.length).toBe(2);
    expect(res.grade).toBe(1);
    expect(res.confidence).toBe("likely");
    expect(res.bands[0].skipped).toBe(2);
  });

  it("places a learner secure through Grade 4 at Grade 4, with a clear ceiling", () => {
    const { answers, res } = walk(knowsUpTo(4));
    expect(res.grade).toBe(4);
    expect(res.confidence).toBe("likely");
    expect(answers.every((a) => a.grade <= 5)).toBe(true);
    expect(answers.length).toBe(10); // five bands screened, no ambiguity to resolve
  });

  it("places an advanced learner at Grade 8", () => {
    const { answers, res } = walk(() => "correct");
    expect(res.grade).toBe(8);
    expect(res.confidence).toBe("likely");
    expect(answers.length).toBe(16);
    expect(answers.every((a) => a.phase === "screen")).toBe(true);
  });

  it("never recommends a grade on the strength of a single response", () => {
    // Exhaustively try every pattern of the first six responses.
    for (let mask = 0; mask < 64; mask++) {
      const { res } = walk((a, answers) => (answers.length < 6 ? ((mask >> answers.length) & 1 ? "correct" : "wrong") : "wrong"));
      res.bands.filter((b) => b.grade <= res.grade && res.grade > 1)
        .forEach((b) => expect(b.correct).toBeGreaterThanOrEqual(2));
    }
  });

  it("does not place above a failed prerequisite band because of one lucky answer", () => {
    // Fails Grade 2, then gets every higher question right.
    const { res } = walk((a) => (a.grade === 2 ? "wrong" : "correct"));
    expect(res.grade).toBe(1);
    expect(res.bands.find((b) => b.grade === 2).status).toBe("failed");
    expect(res.bands.some((b) => b.grade > 3)).toBe(false); // ceiling stopped the walk
  });

  it("resolves an ambiguous band with a boundary question rather than guessing", () => {
    // Uneven Grade 3: rhythm missed at screening, everything else right up to 3.
    const { answers, res } = walk((a) => (a.grade > 3 ? "wrong" : a.grade === 3 && a.strand === "rhythm" ? "wrong" : "correct"));
    const boundary = answers.filter((a) => a.phase === "boundary");
    expect(boundary.length).toBeGreaterThan(0);
    expect(boundary.length).toBeLessThanOrEqual(P.BOUNDARY_BUDGET);
    expect(boundary.every((a) => a.grade === 3)).toBe(true);
    expect(res.grade).toBe(3);
    expect(res.review).toEqual([{ grade: 3, strand: "rhythm" }]);
    expect(P.summary(res)).toBe("Most likely Grade 3, with Grade 3 rhythm worth reviewing.");
  });

  it("explains uncertainty when the boundary budget runs out before the ceiling is clear", () => {
    // Grades 3-6 each go right, wrong at screening, then right at the boundary.
    // Three boundary questions settle Grades 3-5; Grade 6 is left unresolved.
    const pattern = ["correct", "wrong", "correct"];
    const { answers, res } = walk((a, log) => {
      if (a.grade <= 2) return "correct";
      if (a.grade >= 7) return "wrong";
      return pattern[log.filter((x) => x.grade === a.grade).length];
    });
    expect(answers.filter((a) => a.phase === "boundary").length).toBe(P.BOUNDARY_BUDGET);
    expect(res.bands.find((b) => b.grade === 6).status).toBe("uncertain");
    expect(res.grade).toBe(5);
    expect(res.confidence).toBe("probably");
    expect(P.summary(res)).toBe(
      "Probably Grade 5, with Grade 3 rhythm, Grade 4 rhythm and Grade 5 notation worth reviewing.");
  });

  it("keeps the walk short: at most two questions per band plus the boundary budget", () => {
    for (let seed = 0; seed < 40; seed++) {
      const r = rng.create("profile-" + seed);
      const { answers, plan } = walk(() => r.pick(["correct", "wrong", "skipped"]));
      expect(answers.length).toBeLessThanOrEqual(plan.length * P.SCREEN_PER_BAND + P.BOUNDARY_BUDGET);
      expect(answers.filter((a) => a.phase === "boundary").length).toBeLessThanOrEqual(P.BOUNDARY_BUDGET);
    }
  });

  it("estimates remaining questions, settling on the true count as the ceiling emerges", () => {
    const plan = P.plan(content);
    const respond = knowsUpTo(3);
    const answers = [];
    const estimates = [];
    for (let step = P.next(plan, answers); step; step = P.next(plan, answers)) {
      estimates.push(P.remainingEstimate(plan, answers));
      answers.push({ grade: step.anchor.grade, anchorIndex: step.anchor.index, phase: step.phase,
        strand: step.anchor.strand, outcome: respond(step.anchor) });
    }
    expect(P.remainingEstimate(plan, answers)).toBe(0);
    expect(estimates.every((n) => n >= 1)).toBe(true);
    expect(estimates[estimates.length - 1]).toBe(1);
    // From the question after the first miss, the estimate is exact.
    const from = answers.findIndex((a) => a.outcome === "wrong") + 1;
    estimates.slice(from).forEach((n, i) => expect(n).toBe(answers.length - from - i));
  });

  it("skips an unavailable anchor without counting it as evidence", () => {
    const { answers, res } = walk((a, log) => {
      if (a.grade === 1 && a.index === 0 && !log.some((x) => x.outcome === "unavailable")) return "unavailable";
      return a.grade === 1 ? "correct" : "wrong";
    });
    expect(answers[0].outcome).toBe("unavailable");
    expect(res.bands[0].total).toBe(2);
    expect(res.grade).toBe(1);
  });
});

describe("placement - SRS seeding", () => {
  it("records misses, records correct answers only from secure bands, and never records skips", () => {
    const { answers, res } = walk((a) => {
      if (a.grade === 1) return "correct";
      if (a.grade === 2) return a.index === 0 ? "correct" : "skipped";
      return "wrong";
    });
    const rec = P.recordable(answers, res);
    expect(rec.some((a) => a.outcome === "skipped")).toBe(false);
    expect(rec.filter((a) => a.outcome === "correct").every((a) => a.grade === 1)).toBe(true);
    expect(rec.filter((a) => a.outcome === "wrong").length).toBe(answers.filter((a) => a.outcome === "wrong").length);
  });

  it("summaries never expose internal objective IDs", () => {
    const { res } = walk((a) => (a.grade <= 2 || (a.grade === 3 && a.index !== 1) ? "correct" : "wrong"));
    expect(P.summary(res)).toMatch(/worth reviewing\.$/);
    expect(P.summary(res)).not.toMatch(/[a-z0-9]\.[a-z]/);
  });
});
