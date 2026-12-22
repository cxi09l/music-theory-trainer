import { describe, it, expect, afterEach } from "vitest";

const { content, session, rng, srs, topics } = globalThis.MTT;

afterEach(() => session.setWarn(() => {})); // reset the warn sink between tests

describe("session - grade filtering & foundational review", () => {
  it("gradeTopics includes the chosen grade and everything below it, never above", () => {
    const g3 = session.gradeTopics(content, 3);
    expect(g3.every((t) => t.grade <= 3)).toBe(true);
    expect(g3.some((t) => t.grade === 3)).toBe(true);
    expect(g3.some((t) => t.grade < 3)).toBe(true); // foundation review present
    expect(g3.some((t) => t.grade > 3)).toBe(false);
  });

  it("a Grade 1 session never draws on higher grades", () => {
    const s = session.build({
      content, settings: { grade: 1 }, srsMap: {}, rng: rng.create(1), now: 0,
    });
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => x.topic.grade === 1)).toBe(true);
  });

  it("auralTopics surfaces every aural grade's quizable topics with a grade field", () => {
    const aural = session.auralTopics(content);
    expect(aural.length).toBeGreaterThan(0);
    expect(aural.every((t) => typeof t.questions === "function")).toBe(true);
    expect(aural.every((t) => Number.isInteger(t.grade))).toBe(true);
    const grades = new Set(aural.map((t) => t.grade));
    for (let g = 1; g <= 8; g++) expect(grades.has(g)).toBe(true);
  });
});

describe("session - assembly", () => {
  it("builds a full session of distinct questions", () => {
    const s = session.build({
      content, settings: { grade: 5 }, srsMap: {}, rng: rng.create("sess"), now: 0,
    });
    expect(s.length).toBe(session.SESSION_LEN);
    const sigs = s.map((x) => session.qSig(x.q));
    expect(new Set(sigs).size).toBe(sigs.length); // all distinct
  });

  it("honors a custom session length", () => {
    const s = session.build({
      content, settings: { grade: 5 }, srsMap: {}, rng: rng.create("sess-len"), now: 0, length: 20,
    });
    expect(s.length).toBe(20);
  });

  it("is deterministic for a fixed seed + state + now", () => {
    const opts = () => ({ content, settings: { grade: 4 }, srsMap: {}, rng: rng.create("fixed"), now: 1000 });
    const a = session.build(opts()).map((x) => session.qSig(x.q));
    const b = session.build(opts()).map((x) => session.qSig(x.q));
    expect(a).toEqual(b);
  });

  it.each(["written", "aural"])("a higher-grade %s session interleaves lower-grade diagnostic questions", (curriculum) => {
    const s = session.build({
      content, settings: { grade: 5 }, srsMap: {}, rng: rng.create("mix"), now: 0, curriculum,
    });
    expect(s[0].topic.grade).toBe(5);
    const lower = s.filter((x) => x.topic.grade < 5).length;
    expect(lower).toBeGreaterThanOrEqual(2);
    expect(s.length - lower).toBeGreaterThan(lower);
    expect(s.length).toBe(session.SESSION_LEN);
  });

  it("orders weak/overdue topics first (SRS priority)", () => {
    // Make one grade-1 topic look very weak and overdue.
    const all = session.gradeTopics(content, 2);
    const weakId = all[0].id;
    const srsMap = {};
    let card = srs.defaultCard();
    card = srs.update(card, { correct: false, now: 0 });
    card.dueAt = 0; // overdue at now=BIG
    srsMap[weakId] = card;
    // All other topics are unseen (priority 1e12) - so to test the weak one comes
    // before *seen-strong* ones, seed the rest as strong.
    all.slice(1).forEach((t) => {
      let c = srs.defaultCard();
      for (let i = 0; i < 5; i++) c = srs.update(c, { correct: true, now: i });
      srsMap[t.id] = c;
    });
    const ordered = session.orderPool(all, srsMap, 100 * srs.DAY);
    expect(ordered[0].id).toBe(weakId);
  });

  it("schedules a weak objective within a mixed topic and generates that question family", () => {
    const topic = session.quizableTopics(content).find((candidate) => candidate.id === "g5-chords");
    const targetId = "harmony.cadence.choose-chords";
    const now = 100 * srs.DAY;
    const srsMap = {};
    topic.objectives.forEach((objective) => {
      let card = srs.defaultCard();
      for (let i = 0; i < 4; i++) card = srs.update(card, { correct: true, now: i });
      srsMap[objective.id] = card;
    });
    srsMap[targetId] = srs.update(srs.defaultCard(), { correct: false, now: 0 });

    const ordered = session.orderPool([topic], srsMap, now);
    expect(ordered[0].scheduledObjectiveId).toBe(targetId);
    const picks = session.assemble(ordered, 1, rng.create("objective-target"));
    expect(picks[0].q.meta.objectiveId).toBe(targetId);
  });
});

describe("session - stretch questions from the grade above", () => {
  const build = (stretch, grade = 3, length = 10) => session.build({
    content, settings: { grade }, srsMap: {}, rng: rng.create("stretch"), now: 0, length, stretch,
  });

  it("draws the asked-for share of the session from the next grade, and nothing above it", () => {
    const s = build(0.3);
    expect(s.filter((x) => x.topic.grade === 4)).toHaveLength(3);
    expect(s.filter((x) => x.stretch).map((x) => x.topic.grade)).toEqual([4, 4, 4]);
    expect(s.some((x) => x.topic.grade > 4)).toBe(false);
    expect(s.length).toBe(10);
  });

  it("assembles exactly the plain session when the share is zero", () => {
    const plain = session.build({ content, settings: { grade: 3 }, srsMap: {}, rng: rng.create("stretch"), now: 0 });
    expect(build(0).map((x) => session.qSig(x.q))).toEqual(plain.map((x) => session.qSig(x.q)));
  });

  it("always keeps a slot for the working grade", () => {
    const s = build(1, 3, 5);
    expect(s.filter((x) => x.topic.grade === 4)).toHaveLength(4);
    expect(s.some((x) => x.topic.grade <= 3)).toBe(true);
  });

  it("has nothing to stretch to at the top grade", () => {
    const top = Math.max(...session.quizableTopics(content).map((t) => t.grade));
    expect(build(0.4, top).every((x) => x.topic.grade <= top)).toBe(true);
  });
});

describe("session - answering on the staff", () => {
  const onStaff = (pick) => !!pick.q.buildTask;

  it.each([1, 2, 3, 4, 5])(
    "a new learner's Grade %i session answers at least half its questions on the staff", (grade) => {
      for (const seed of ["a", "b", "c"]) {
        const s = session.build({ content, settings: { grade }, srsMap: {}, rng: rng.create(seed), now: 0 });
        expect(s.filter(onStaff).length).toBeGreaterThanOrEqual(s.length / 2);
      }
    });

  it("alternates writing and choice objectives only among equally urgent ones", () => {
    const now = 1700000000000;
    const pool = session.gradeTopics(content, 1);
    const due = session.scheduleUnits(pool).filter((u) => !session.answersOnStaff(u)).slice(0, 2);
    const srsMap = Object.fromEntries(due.map((u) => [u.scheduledObjectiveId, Object.assign(srs.defaultCard(), { seen: 2, correct: 2, streak: 2, dueAt: now - 864e5 })]));

    const ordered = session.orderPool(pool, srsMap, now);
    const unseen = ordered.filter((u) => !srsMap[u.scheduledObjectiveId]);
    const pairs = Math.min(unseen.filter(session.answersOnStaff).length, unseen.filter((u) => !session.answersOnStaff(u)).length);
    expect(unseen.slice(0, 2 * pairs).map(session.answersOnStaff)).toEqual(Array.from({ length: 2 * pairs }, (_, i) => i % 2 === 0));
    expect(ordered.slice(-2).map((u) => u.scheduledObjectiveId).sort()).toEqual(due.map((u) => u.scheduledObjectiveId).sort());
  });
});

describe("session - domain tagging", () => {
  it("every quizable topic carries a known domain, defaulting to Theory", () => {
    const topics = session.quizableTopics(content);
    expect(topics.length).toBeGreaterThan(0);
    expect(topics.every((t) => session.DOMAINS.includes(t.domain))).toBe(true);
    const untagged = topics.find((t) => t.id === "g1-notes");
    expect(untagged.domain).toBe("Theory");
  });

  it("hand-tagged Physics/History topics keep their explicit domain", () => {
    const topics = session.quizableTopics(content);
    const byId = (id) => topics.find((t) => t.id === id);
    expect(byId("g3-quality").domain).toBe("Physics");
    expect(byId("g4-alto-clef").domain).toBe("History");
    expect(byId("g5-clefs").domain).toBe("History");
    expect(byId("g6-figured-bass").domain).toBe("History");
  });

  it("every aural topic defaults to the Aural domain", () => {
    const aural = session.auralTopics(content);
    expect(aural.length).toBeGreaterThan(0);
    expect(aural.every((t) => t.domain === "Aural")).toBe(true);
  });
});

describe("session - cognitive-load balancing", () => {
  it("isHighEffort is true only at/above the threshold", () => {
    const topic = { id: "t" };
    expect(session.isHighEffort(topic, { t: { avgMs: session.HIGH_EFFORT_MS } })).toBe(true);
    expect(session.isHighEffort(topic, { t: { avgMs: session.HIGH_EFFORT_MS - 1 } })).toBe(false);
    expect(session.isHighEffort(topic, { t: { avgMs: null } })).toBe(false);
    expect(session.isHighEffort(topic, {})).toBe(false);
  });

  it("separates two high-effort picks by swapping in the nearest low-effort one", () => {
    const mk = (id) => ({ topic: { id }, q: { prompt: id, choices: ["a", "b"], answer: "a" } });
    const picks = [mk("a"), mk("b"), mk("c"), mk("d")];
    const srsMap = {
      a: { avgMs: 30000 }, b: { avgMs: 25000 }, c: { avgMs: 2000 }, d: { avgMs: 1000 },
    };
    const out = session.loadBalance(picks, srsMap);
    expect(out.map((x) => x.topic.id)).toEqual(["a", "c", "b", "d"]);
  });

  it("leaves order untouched when no two high-effort picks are adjacent", () => {
    const mk = (id) => ({ topic: { id }, q: {} });
    const picks = [mk("a"), mk("b"), mk("c")];
    const srsMap = { a: { avgMs: 30000 }, b: { avgMs: 1000 }, c: { avgMs: 30000 } };
    const out = session.loadBalance(picks, srsMap);
    expect(out.map((x) => x.topic.id)).toEqual(["a", "b", "c"]);
  });

  it("build() separates two naturally-adjacent high-effort picks via load balancing", () => {
    // A Grade 1 session of unseen objectives follows the pool order, so marking
    // its first two high-effort puts them adjacent before balancing.
    const first = session.orderPool(session.gradeTopics(content, 1), {}, 0).slice(0, 2).map(session.cardKey);
    const srsMap = { [first[0]]: { avgMs: 30000 }, [first[1]]: { avgMs: 25000 } };
    const s = session.build({
      content, settings: { grade: 1 }, srsMap, rng: rng.create("load-domain"), now: 0,
      length: 4,
    });
    const ids = s.map((x) => x.topic.scheduledObjectiveId);
    expect(ids).toEqual(expect.arrayContaining(first));
    expect(Math.abs(ids.indexOf(first[0]) - ids.indexOf(first[1]))).toBeGreaterThan(1);
  });
});

describe("session - resilience to invalid generators", () => {
  it("skips invalid questions, logs a structured warning, and never crashes", () => {
    const warnings = [];
    session.setWarn((info) => warnings.push(info));
    const badTopic = { id: "bad", grade: 1, title: "Bad", questions: () => ({ prompt: "x", choices: ["a", "a"], answer: "a" }) };
    const out = session.assemble([badTopic], 5, rng.create(1));
    expect(out).toEqual([]); // nothing valid to include
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings[0].topicId).toBe("bad");
  });

  it("a throwing generator is contained", () => {
    const warnings = [];
    session.setWarn((info) => warnings.push(info));
    const boom = { id: "boom", grade: 1, title: "Boom", questions: () => { throw new Error("kaboom"); } };
    const good = { id: "ok", grade: 1, title: "OK", questions: (r) => ({
      prompt: "p" + r.int(0, 1e6),
      choices: ["a", "b"],
      answer: "a",
      meta: { objectiveId: "test.ok", taskKind: "recognise", strand: "notation", difficulty: 1 },
    }) };
    const out = session.assemble([boom, good], 3, rng.create(2));
    expect(out.length).toBe(3); // the good topic still fills the session
    expect(out.every((x) => x.topic.id === "ok")).toBe(true);
    expect(warnings.some((w) => w.topicId === "boom")).toBe(true);
  });

  it("returns an empty session for an empty pool", () => {
    expect(session.assemble([], 5, rng.create(1))).toEqual([]);
  });
});

describe("session - theory and aural practice stay apart", () => {
  const auralIds = new Set(session.auralTopics(content).map((t) => t.id));
  const build = (curriculum, grade, srsMap = {}) => session.build({
    content, settings: { grade }, srsMap, rng: rng.create("apart"), now: 60 * srs.DAY, curriculum,
  });

  it("a theory session holds no aural question, even with aural skills overdue", () => {
    const srsMap = {};
    session.scheduleUnits(session.gradeTopics(content, 3, "aural")).forEach((t) => {
      srsMap[session.cardKey(t)] = srs.update(undefined, { correct: false, now: 0 });
    });
    for (const curriculum of [undefined, "written"]) {
      expect(build(curriculum, 3, srsMap).some((x) => auralIds.has(x.topic.id))).toBe(false);
    }
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("a learner with no aural history gets a full Grade %i aural session", (grade) => {
    const s = build("aural", grade);
    expect(s).toHaveLength(session.SESSION_LEN);
    expect(s.every((x) => auralIds.has(x.topic.id) && x.topic.grade > 0 && x.topic.grade <= grade)).toBe(true);
    expect(s.some((x) => x.topic.grade === grade)).toBe(true);
  });

  it("asks a skill shared by two topics once while others wait", () => {
    const ids = build("aural", 3).map((x) => x.q.meta.objectiveId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("session - spaced repetition across days", () => {
  const DAY = srs.DAY;
  const start = new Date(2026, 0, 5, 19, 0).getTime();

  // Practise one session a day, answering everything correctly, and report how
  // often each objective came up and the largest box gain any card made in a day.
  function simulate({ grade, days, length }) {
    const srsMap = {};
    const exposures = {};
    let maxDailyGain = 0;
    for (let d = 0; d < days; d++) {
      const now = start + d * DAY;
      const boxesBefore = Object.fromEntries(Object.entries(srsMap).map(([k, c]) => [k, c.box]));
      const picks = session.build({
        content, settings: { grade }, srsMap, rng: rng.create("sim-" + d), now, length,
      });
      picks.forEach(({ q }, i) => {
        const id = q.meta.objectiveId;
        exposures[id] = (exposures[id] || 0) + 1;
        srsMap[id] = srs.update(srsMap[id], { correct: true, responseMs: 4000, now: now + i * 60000 });
      });
      Object.entries(srsMap).forEach(([k, c]) => {
        maxDailyGain = Math.max(maxDailyGain, c.box - (boxesBefore[k] || 0));
      });
    }
    return { srsMap, exposures, maxDailyGain };
  }

  const objectivesAt = (grade) => session.scheduleUnits(session.gradeTopics(content, grade))
    .filter((t) => t.grade === grade).map(session.cardKey);

  it("spreads a month of daily Grade 5 practice evenly over the grade's objectives", () => {
    const { exposures, maxDailyGain } = simulate({ grade: 5, days: 30, length: 10 });
    const counts = objectivesAt(5).map((id) => exposures[id] || 0);
    expect(Math.min(...counts)).toBeGreaterThan(0);
    expect(Math.max(...counts)).toBeLessThanOrEqual(3 * Math.min(...counts));
    expect(maxDailyGain).toBeLessThanOrEqual(1);
  });

  it("brings missed skills back within days while a grade is still full of unseen ones", () => {
    const srsMap = {};
    const waiting = {};
    let longest = 0, introduced = 0;
    for (let d = 0; d < 14; d++) {
      const now = start + d * DAY;
      session.build({ content, settings: { grade: 8 }, srsMap, rng: rng.create("miss-" + d), now }).forEach(({ q }, i) => {
        const id = q.meta.objectiveId;
        if (!srsMap[id]) introduced++;
        if (id in waiting) longest = Math.max(longest, d - waiting[id]);
        delete waiting[id];
        const correct = i % 4 !== 0;
        if (!correct) waiting[id] = d;
        srsMap[id] = srs.update(srsMap[id], { correct, responseMs: 4000, now: now + i * 60000 });
      });
    }
    Object.values(waiting).forEach((d) => { longest = Math.max(longest, 13 - d); });
    expect(longest).toBeLessThanOrEqual(3);
    expect(introduced).toBeGreaterThan(40);
  });

  it("does not ask a secure, not-yet-due objective while due ones are waiting", () => {
    const g5 = objectivesAt(5);
    const now = start + 40 * DAY;
    const srsMap = {};
    const secure = g5[0];
    srsMap[secure] = Object.assign(srs.defaultCard(), {
      box: 5, seen: 6, correct: 6, evidence: 6, earned: 6, lastSeen: now - DAY, dueAt: now + 15 * DAY,
    });
    g5.slice(1).forEach((id) => {
      srsMap[id] = Object.assign(srs.defaultCard(), {
        box: 5, seen: 6, correct: 6, evidence: 6, earned: 6, lastSeen: now - 20 * DAY, dueAt: now - 4 * DAY,
      });
    });
    session.scheduleUnits(session.gradeTopics(content, 4)).forEach((t) => {
      srsMap[session.cardKey(t)] = srsMap[g5[1]];
    });
    const picks = session.build({ content, settings: { grade: 5 }, srsMap, rng: rng.create("due"), now });
    expect(picks.map(({ q }) => q.meta.objectiveId)).not.toContain(secure);
  });

  it("a long single-topic sitting moves each objective up at most one box", () => {
    const topic = session.gradeTopics(content, 8).find((t) => t.grade === 8);
    const srsMap = {};
    session.buildSingle([topic], rng.create("single"), 10).forEach(({ q }, i) => {
      const id = q.meta.objectiveId;
      srsMap[id] = srs.update(srsMap[id], { correct: true, responseMs: 4000, now: start + i * 60000 });
    });
    Object.values(srsMap).forEach((card) => expect(card.box).toBeLessThanOrEqual(1));
  });

  it("introduces unseen lower-grade objectives nearest grade first", () => {
    const order = session.orderPool(session.gradeTopics(content, 8).filter((t) => t.grade < 8), {}, start);
    const grades = order.map((t) => t.grade);
    expect(grades[0]).toBe(7);
    expect(grades).toEqual(grades.slice().sort((a, b) => b - a));
  });
});

describe("session - drilling one skill", () => {
  const topicById = (id) => topics.find(content, id);

  it("objectiveUnit schedules only the named objective, and nothing for a foreign one", () => {
    const unit = session.objectiveUnit(topicById("g3-compound"), "rhythm.barlines.g3");
    expect(unit.scheduledObjectiveId).toBe("rhythm.barlines.g3");
    expect(unit.scheduledObjective.title).toMatch(/bar lines/);
    expect(session.objectiveUnit(topicById("g3-compound"), "rhythm.barlines.g1")).toBeNull();
    expect(session.unitFor(content, session.unitRef(unit)).scheduledObjectiveId).toBe("rhythm.barlines.g3");
    expect(session.unitFor(content, session.unitRef(topicById("g3-compound"))).scheduledObjectiveId).toBeUndefined();
    expect(session.unitFor(content, { topicId: "gone", objectiveId: null })).toBeNull();
    const qs = session.buildSingle([unit], rng.create("drill"), 6);
    expect(qs.every(({ q }) => q.meta.objectiveId === "rhythm.barlines.g3")).toBe(true);
  });

  it("gradeLadder adds the same skill at lower grades, capped at the learner's grade", () => {
    const unit = session.objectiveUnit(topicById("g3-compound"), "rhythm.barlines.g3");
    const ids = (maxGrade) => session.gradeLadder(content, unit, maxGrade).map((u) => u.scheduledObjectiveId);
    expect(ids(5)).toEqual(["rhythm.barlines.g1", "rhythm.barlines.g2", "rhythm.barlines.g3"]);
    expect(ids(1)).toEqual(["rhythm.barlines.g1", "rhythm.barlines.g3"]);
    const g1 = session.objectiveUnit(topicById("g1-time"), "rhythm.barlines.g1");
    expect(session.gradeLadder(content, g1, 5)).toEqual([g1]);
  });

  it("gradeLadder drills an objective shared by two topics once, and skips Initial Grade", () => {
    const tonality = topics.list(content, { curriculum: "aural", quizable: true })
      .find((t) => t.grade === 4 && (t.objectives || []).some((o) => o.id === "aural-features.tonality.g4"));
    const ladder = session.gradeLadder(content, session.objectiveUnit(tonality, "aural-features.tonality.g4"), 8);
    const ids = ladder.map((u) => u.scheduledObjectiveId);
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids).toContain("aural-features.tonality.g3");
    const pulse = topics.list(content, { curriculum: "aural", quizable: true })
      .find((t) => t.grade === 3 && (t.objectives || []).some((o) => o.id === "aural-rhythm.pulse.perform.g3"));
    const grades = session.gradeLadder(content, session.objectiveUnit(pulse, "aural-rhythm.pulse.perform.g3"), 8).map((u) => u.grade);
    expect(grades).toEqual([1, 2, 3]);
  });

  it("a ladder session draws every grade's objective and is labelled with its span", () => {
    const unit = session.objectiveUnit(topicById("g3-compound"), "rhythm.barlines.g3");
    const ladder = session.gradeLadder(content, unit, 4);
    const drawn = new Set(session.buildSingle(ladder, rng.create("ladder"), 6).map(({ q }) => q.meta.objectiveId));
    expect([...drawn].sort()).toEqual(["rhythm.barlines.g1", "rhythm.barlines.g2", "rhythm.barlines.g3"]);
    expect(session.drillLabel(ladder)).toBe(`${unit.scheduledObjective.title}, Grades 1-3`);
    expect(session.drillLabel([unit])).toBe(unit.scheduledObjective.title);
    expect(session.drillLabel([topicById("g3-compound")])).toBe(topicById("g3-compound").title);
  });
});
