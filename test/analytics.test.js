import { describe, it, expect } from "vitest";
import { masteredCard, masterUpTo as masterTopicsUpTo } from "./srs-fixtures.js";

const { analytics, session, content, srs } = globalThis.MTT;

const topics = session.quizableTopics(content);

function shakyCard() {
  let c = srs.defaultCard();
  for (let i = 0; i < 6; i++) c = srs.update(c, { correct: i % 2 === 0, now: i * 30 * srs.DAY });
  return c;
}

const masterUpTo = (upto) => masterTopicsUpTo(topics, upto);

describe("analytics - estimated level", () => {
  it("reports 'New' with no data", () => {
    const est = analytics.estimatedLevel({}, topics);
    expect(est.level).toBeNull();
    expect(est.label).toBe("New");
  });

  it("estimates the highest fully-demonstrated grade", () => {
    const est = analytics.estimatedLevel(masterUpTo(3), topics);
    expect(est.level).toBe(3);
    expect(est.label).toBe("Grade 3");
  });

  it("notes the grade currently being worked on", () => {
    const map = masterUpTo(2);
    // Start (shakily) on grade 3 without mastering it.
    const topic = topics.find((candidate) => candidate.grade === 3);
    topic.objectives.forEach((objective) => { map[objective.id] = shakyCard(); });
    const est = analytics.estimatedLevel(map, topics);
    expect(est.level).toBe(2);
    expect(est.detail).toMatch(/Working on Grade 3/);
  });

  it("does not promote past a grade that isn't really mastered", () => {
    // Master grade 1, but only shakily touch grade 2.
    const map = masterUpTo(1);
    analytics.uniqueObjectives(topics).filter((objective) => objective.grade === 2)
      .forEach((objective) => { map[objective.id] = shakyCard(); });
    const est = analytics.estimatedLevel(map, topics);
    expect(est.level).toBe(1);
  });

  it("says how many of the counted objectives have no writing drill yet", () => {
    const real = globalThis.MTT.curriculum.MANIFEST;
    const counted = real.filter((e) => e.stage <= 3 && e.status === "implemented" && e.implementations.length);
    const marked = new Set(counted.slice(0, 2).map((e) => e.id));
    const manifest = real.map((e) => (marked.has(e.id) ? Object.assign({}, e, { status: "partial" }) : e));
    const est = analytics.estimatedLevel(masterUpTo(3), topics, manifest);
    expect(est.level).toBe(3);
    expect(est.detail).toContain("2 of the objectives counted have no writing drill yet.");
    expect(analytics.estimatedLevel(masterUpTo(3), topics).detail).not.toContain("no writing drill");
  });

  it("a little weak practice reads as 'Starting out', not a grade", () => {
    const map = {};
    const topic = topics.find((candidate) => candidate.grade === 1);
    topic.objectives.forEach((objective) => { map[objective.id] = shakyCard(); });
    const est = analytics.estimatedLevel(map, topics);
    expect(est.level).toBe(0);
    expect(est.label).toBe("Starting out");
  });
});

describe("analytics - grade coverage threshold", () => {
  // Five synthetic topics in one grade so coverage fractions land on clean
  // percentages (60% vs 80%), independent of how many real topics a grade has.
  function fiveTopics(grade) {
    return ["a", "b", "c", "d", "e"].map((id) => ({ id: `t-${id}`, title: id, grade }));
  }
  const manifest = fiveTopics(1).map((t) => ({
    id: t.id, stage: 1, implementations: [{ objectiveId: t.id, taskForm: "recognise" }],
  }));

  it("does not certify a grade at 60% coverage even with perfect mastery on what was seen", () => {
    const grade1 = fiveTopics(1);
    const map = {};
    grade1.slice(0, 3).forEach((t) => { map[t.id] = masteredCard(); }); // 3/5 = 60%
    const est = analytics.estimatedLevel(map, grade1, manifest);
    expect(est.level).toBe(0);
  });

  it("certifies a grade at 80% coverage with strong mastery", () => {
    const grade1 = fiveTopics(1);
    const map = {};
    grade1.slice(0, 4).forEach((t) => { map[t.id] = masteredCard(); }); // 4/5 = 80%
    const est = analytics.estimatedLevel(map, grade1, manifest);
    expect(est.level).toBe(1);
  });

  it("does not count an objective as covered after one observation", () => {
    const grade1 = fiveTopics(1);
    const map = {};
    grade1.forEach((t) => { map[t.id] = srs.update(srs.defaultCard(), { correct: true, now: 0 }); });
    const g1 = analytics.manifestGrades(map, grade1, manifest)[1];
    expect(g1.attempted).toBe(5);
    expect(g1.secure).toBe(0);
    expect(analytics.estimatedLevel(map, grade1, manifest).level).toBe(0);
  });
});

describe("analytics - level capped by curriculum coverage", () => {
  const { MANIFEST } = globalThis.MTT.curriculum;
  const grade1 = [{ id: "t-a", title: "a", grade: 1 }, { id: "t-b", title: "b", grade: 1 }];

  it("caps the badge at the highest grade the app can assess", () => {
    const est = analytics.estimatedLevel(masterUpTo(Infinity), topics);
    // Moves when curriculum coverage changes; update it alongside the manifest.
    expect(est.cap).toBe(5);
    expect(est.level).toBe(5);
    expect(est.label).toBe("Grade 5");
    expect(est.detail).toMatch(/Solid through Grade 5, the highest level this app can currently assess/);
  });

  it("reports progress above the cap as building blocks, not a grade", () => {
    const est = analytics.estimatedLevel(masterUpTo(Infinity), topics);
    const g6 = MANIFEST.filter((entry) => entry.stage === 6 && entry.implementations.length).length;
    expect(est.beyond.map((g) => g.grade)).toEqual([6, 7, 8]);
    expect(est.beyond[0]).toEqual({ grade: 6, secure: g6, assessable: g6 });
    expect(est.detail).toContain(`Grade 6 building blocks: ${g6} of ${g6}.`);
    expect(est.detail).not.toMatch(/Working on Grade [6-8]/);
  });

  it("counts objectives with no questions against a grade's coverage", () => {
    const manifest = [
      { id: "a", stage: 1, implementations: [{ objectiveId: "t-a", taskForm: "recognise" }] },
      { id: "b", stage: 1, implementations: [{ objectiveId: "t-b", taskForm: "recognise" }] },
      { id: "c", stage: 1, implementations: [] },
    ];
    const map = { "t-a": masteredCard(), "t-b": masteredCard() };
    const est = analytics.estimatedLevel(map, grade1, manifest);
    expect(est.cap).toBe(0);
    expect(est.level).toBe(0);
    expect(est.detail).toContain("Grade 1 building blocks: 2 of 2.");
  });

  it("needs every family of a multi-family objective before it is secure", () => {
    const manifest = [{
      id: "a", stage: 1,
      implementations: [{ objectiveId: "t-a", taskForm: "recognise" }, { objectiveId: "t-b", taskForm: "construct" }],
    }];
    const g1 = analytics.manifestGrades({ "t-a": masteredCard() }, grade1, manifest)[1];
    expect(g1.attempted).toBe(1);
    expect(g1.secure).toBe(0);
  });
});

describe("analytics - objective-level weak areas", () => {
  it("surfaces a weak subskill without labelling its whole topic weak", () => {
    const topic = topics.find((candidate) => candidate.id === "g5-chords");
    const weakId = "harmony.cadence.choose-chords";
    const map = {};
    topic.objectives.forEach((objective) => { map[objective.id] = masteredCard(); });
    map[weakId] = srs.update(srs.defaultCard(), { correct: false, now: 0 });

    const weak = analytics.weakAreas(map, [topic], 5);
    expect(weak.map((objective) => objective.id)).toEqual([weakId]);
    expect(weak[0].topicId).toBe("g5-chords");
    expect(weak[0].title).toMatch(/cadence points/i);
  });
});

describe("analytics - curriculum topic progress", () => {
  const topic = {
    id: "broad-topic",
    title: "Broad topic",
    objectives: [
      { id: "broad.one", title: "First skill" },
      { id: "broad.two", title: "Second skill" },
    ],
  };

  it("does not treat one legacy topic card as mastery of every objective", () => {
    const progress = analytics.topicProgress({ [topic.id]: masteredCard() }, topic, 10);
    expect(progress.status).toBe("in-progress");
    expect(progress.secure).toBe(0);
    expect(progress.legacy).toBe(true);
  });

  it("only calls a broad topic secure when every objective is confirmed", () => {
    const progress = analytics.topicProgress({
      "broad.one": masteredCard(),
      "broad.two": masteredCard(),
    }, topic, 10);
    expect(progress.status).toBe("secure");
    expect(progress.label).toBe("2 of 2 skills secure");
  });

  it("names the specific weak objective instead of labelling the whole topic mastered", () => {
    const weak = Object.assign({}, shakyCard(), { dueAt: 1000 });
    const progress = analytics.topicProgress({
      "broad.one": masteredCard(),
      "broad.two": weak,
    }, topic, 10);
    expect(progress.status).toBe("needs-work");
    expect(progress.focus.title).toBe("Second skill");
  });

  it("surfaces due objective evidence before weakness", () => {
    const due = Object.assign({}, shakyCard(), { dueAt: 0 });
    const progress = analytics.topicProgress({ "broad.one": due }, topic, 10);
    expect(progress.status).toBe("due");
    expect(progress.due).toBe(1);
    expect(progress.focus.title).toBe("First skill");
  });

  it("counts a secure skill as secure when its review is due, and weak or barely started ones as learning", () => {
    const started = Object.assign(srs.defaultCard(), { box: 3, seen: 1, correct: 1, evidence: 1, earned: 1, dueAt: 1000 });
    const list = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    expect(analytics.skillCounts({
      a: masteredCard(),
      b: Object.assign({}, shakyCard(), { dueAt: 1000 }),
      c: started,
      d: Object.assign({}, masteredCard(), { dueAt: 0 }),
    }, list, 10)).toEqual({ secure: 2, learning: 2, unseen: 1, due: 1, total: 5 });
  });

  it("gives one objective the status its topic would get from it alone", () => {
    const [one, two] = topic.objectives;
    const status = (card) => analytics.objectiveStatus({ "broad.one": card }, one, 10);
    expect(status(undefined)).toEqual({ status: "new", label: "New" });
    expect(status(masteredCard())).toEqual({ status: "secure", label: "Secure" });
    expect(status(Object.assign({}, shakyCard(), { dueAt: 0 })).status).toBe("due");
    expect(status(Object.assign({}, shakyCard(), { dueAt: 1000 }))).toEqual({ status: "needs-work", label: "Needs work" });
    expect(analytics.objectiveStatus({ [topic.id]: masteredCard() }, two, 10).status).toBe("new");
  });
});

describe("analytics - confidence-weighted accuracy", () => {
  it("gives self-reported answers less weight in aggregate accuracy", () => {
    const measuredMiss = srs.update(srs.defaultCard(), { correct: false, now: 0 });
    const selfReportedSuccess = srs.update(srs.defaultCard(), {
      correct: true, confidence: 0.5, now: 1,
    });
    const map = { measured: measuredMiss, reported: selfReportedSuccess };

    expect(analytics.overall(map).accuracy).toBeCloseTo(1 / 3);
    expect(analytics.byGrade(map, [
      { id: "measured", title: "Measured", grade: 1 },
      { id: "reported", title: "Reported", grade: 1 },
    ])[1].accuracy).toBeCloseTo(1 / 3);
  });
});

describe("analytics - grade suggestion", () => {
  function failedCard() {
    let c = srs.defaultCard();
    for (let i = 0; i < 4; i++) c = srs.update(c, { correct: false, now: i * 30 * srs.DAY });
    return c;
  }
  // Every objective at `grade` answered wrong repeatedly, on top of `base`.
  function failingAt(grade, base = {}) {
    const map = Object.assign({}, base);
    analytics.uniqueObjectives(topics).forEach((objective) => {
      if (objective.grade === grade) map[objective.id] = failedCard();
    });
    return map;
  }

  it("suggests nothing with no data", () => {
    expect(analytics.gradeSuggestion({}, topics, 4)).toBeNull();
  });

  it("suggests the next grade once the working grade is demonstrated", () => {
    const s = analytics.gradeSuggestion(masterUpTo(4), topics, 4);
    expect(s).toMatchObject({ direction: "up", from: 4, grade: 5 });
    expect(s.reason).toMatch(/solid through Grade 4/);
  });

  it("jumps to the grade after the estimate, not just one step", () => {
    expect(analytics.gradeSuggestion(masterUpTo(3), topics, 1)).toMatchObject({ direction: "up", grade: 4 });
  });

  it("can point past the assessable cap, but never suggests from above it", () => {
    const all = masterUpTo(Infinity);
    expect(analytics.gradeSuggestion(all, topics, 5)).toMatchObject({ direction: "up", grade: 6 });
    expect(analytics.gradeSuggestion(all, topics, 6)).toBeNull();
    expect(analytics.gradeSuggestion(all, topics, 8)).toBeNull();
  });

  it("stays quiet while the working grade is still being learnt", () => {
    expect(analytics.gradeSuggestion(masterUpTo(3), topics, 4)).toBeNull();
  });

  it("suggests one grade down when the working grade is going badly and the one below is not secure", () => {
    const map = failingAt(5);
    const s = analytics.gradeSuggestion(map, topics, 5);
    expect(s).toMatchObject({ direction: "down", from: 5, grade: 4 });
    expect(s.reason).toMatch(/Grade 4 isn't secure/);
  });

  it("does not suggest stepping down when the grade below is secure", () => {
    expect(analytics.gradeSuggestion(failingAt(4, masterUpTo(3)), topics, 4)).toBeNull();
  });

  it("does not suggest stepping down on thin evidence", () => {
    const map = {};
    const g5 = analytics.uniqueObjectives(topics).filter((objective) => objective.grade === 5);
    let c = srs.defaultCard();
    c = srs.update(c, { correct: false, now: 0 });
    map[g5[0].id] = c;
    expect(analytics.byGrade(map, topics)[5].evidence).toBeLessThan(analytics.STRUGGLE_MIN_EVIDENCE);
    expect(analytics.gradeSuggestion(map, topics, 5)).toBeNull();
  });

  it("never suggests below Grade 1", () => {
    expect(analytics.gradeSuggestion(failingAt(1), topics, 1)).toBeNull();
  });
});
