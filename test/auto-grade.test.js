import { describe, it, expect } from "vitest";

const { autoGrade: A, analytics, content, curriculum, session, srs } = globalThis.MTT;

const ALL = { met: 20, total: 20 };
const MOST = { met: 19, total: 20 };
const run = (correct, wrong) => Array(correct).fill(1).concat(Array(wrong).fill(0));

describe("auto-grade - recent results", () => {
  it("keeps only the last WINDOW answers per grade, oldest first", () => {
    let h = {};
    for (let i = 0; i < A.WINDOW + 5; i++) h = A.record(h, 2, i % 2 === 0);
    expect(h[2]).toHaveLength(A.WINDOW);
    expect(h[2][A.WINDOW - 1]).toBe(1);
    expect(A.recent(h, 2)).toMatchObject({ answers: A.WINDOW, correct: A.WINDOW / 2, accuracy: 0.5 });
    expect(A.recent(h, 3)).toEqual({ answers: 0, correct: 0, accuracy: null });
  });

  it("record and clear leave the history they were given untouched", () => {
    const h = { 2: [1] };
    A.record(h, 2, false);
    A.clear(h, 2);
    expect(h).toEqual({ 2: [1] });
    expect(A.clear(h, 2)).toEqual({});
  });
});

describe("auto-grade - top grade", () => {
  it("is the highest grade among the topics given", () => {
    expect(A.topGrade([{ grade: 2 }, { grade: 7 }, { grade: 5 }])).toBe(7);
  });
});

describe("auto-grade - coverage", () => {
  const topics = session.quizableTopics(content);
  const skills = analytics.uniqueObjectives(topics.filter((t) => t.grade === 5)).map((o) => o.id);
  const seen = (ids) => Object.fromEntries(ids.map((id) => [id, { ...srs.defaultCard(), seen: 1 }]));

  it("counts the grade's practised skills, leaving out enrichment", () => {
    const enrichment = skills.filter((id) => curriculum.ENRICHMENT_FAMILIES.includes(id));
    expect(enrichment.length).toBeGreaterThan(0);
    const total = skills.length - enrichment.length;
    expect(A.coverage({}, topics, 5)).toEqual({ met: 0, total });
    expect(A.coverage(seen(enrichment), topics, 5)).toEqual({ met: 0, total });
    expect(A.coverage(seen(skills), topics, 5)).toEqual({ met: total, total });
    expect(A.coverage(seen(skills), topics, 4).met).toBe(0);
  });
});

describe("auto-grade - stretch share", () => {
  it("is zero until the working grade has enough answers at a good enough accuracy", () => {
    expect(A.stretchShare({ 2: run(9, 0) }, 2, 8, ALL)).toBe(0);
    expect(A.stretchShare({ 2: run(7, 3) }, 2, 8, ALL)).toBe(0);
  });

  it("rises with accuracy from STRETCH_MIN to STRETCH_MAX", () => {
    const at = (c, w) => A.stretchShare({ 2: run(c, w) }, 2, 8, ALL);
    expect(at(15, 5)).toBeCloseTo(A.STRETCH_MIN);
    expect(at(17, 3)).toBeGreaterThan(at(16, 4));
    expect(at(20, 0)).toBeCloseTo(A.STRETCH_MAX);
  });

  it("stays at STRETCH_MIN until every skill in the grade has come up", () => {
    expect(A.stretchShare({ 2: run(20, 0) }, 2, 8, MOST)).toBe(A.STRETCH_MIN);
    expect(A.stretchShare({ 2: run(9, 0) }, 2, 8, MOST)).toBe(0);
  });

  it("is zero at the top grade", () => {
    expect(A.stretchShare({ 8: run(20, 0) }, 8, 8, ALL)).toBe(0);
  });
});

describe("auto-grade - decide", () => {
  it("moves up once the next grade is reliable and the working grade is still solid", () => {
    const change = A.decide({ 2: run(18, 2), 3: run(11, 1) }, 2, 8, ALL);
    expect(change).toMatchObject({ direction: "up", from: 2, to: 3 });
    expect(change.reason).toMatch(/11 of your last 12 Grade 3/);
  });

  it("does not move up on too few or too shaky next-grade answers", () => {
    expect(A.decide({ 2: run(18, 2), 3: run(11, 0) }, 2, 8, ALL)).toBeNull();
    expect(A.decide({ 2: run(18, 2), 3: run(9, 3) }, 2, 8, ALL)).toBeNull();
  });

  it("does not move up while a skill in the working grade has yet to come up", () => {
    expect(A.decide({ 2: run(20, 0), 3: run(20, 0) }, 2, 8, MOST)).toBeNull();
  });

  it("does not move up while the working grade has slipped", () => {
    expect(A.decide({ 2: run(12, 8), 3: run(12, 0) }, 2, 8, ALL)).toBeNull();
  });

  it("never moves past the top grade", () => {
    expect(A.decide({ 8: run(20, 0), 9: run(20, 0) }, 8, 8, ALL)).toBeNull();
  });

  it("moves down after a run of poor answers at the working grade", () => {
    const change = A.decide({ 3: run(5, 7) }, 3, 8, ALL);
    expect(change).toMatchObject({ direction: "down", from: 3, to: 2 });
    expect(change.reason).toMatch(/5 of your last 12 Grade 3/);
    expect(A.decide({ 3: run(4, 7) }, 3, 8, ALL)).toBeNull();
    expect(A.decide({ 1: run(0, 20) }, 1, 8, ALL)).toBeNull();
  });

  it("does not bounce straight back up after a step down", () => {
    const h = { 2: run(16, 4), 3: run(5, 7) };
    expect(A.decide(h, 3, 8, ALL)).toMatchObject({ direction: "down", to: 2 });
    expect(A.decide(h, 2, 8, ALL)).toBeNull();
  });
});
