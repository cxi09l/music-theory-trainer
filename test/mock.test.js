import { describe, it, expect } from "vitest";

const { mock, content, session, storage, state, quizResume } = globalThis.MTT;
const ENRICHMENT = globalThis.MTT.curriculum.ENRICHMENT_FAMILIES;

const fakeStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const GRADES = [1, 2, 3, 4, 5];
const sig = (p) => p.items.map((i) => i.objectiveId + "¦" + i.q.prompt);

describe("mock papers", () => {
  it("cover the grades that have an extract set", () => {
    expect(mock.grades(content)).toEqual(GRADES);
    expect(mock.paper(content, 6, 1)).toBeNull();
  });

  it("rebuild the same paper from the same seed", () => {
    GRADES.forEach((g) => {
      expect(sig(mock.paper(content, g, 99))).toEqual(sig(mock.paper(content, g, 99)));
      expect(sig(mock.paper(content, g, 99))).not.toEqual(sig(mock.paper(content, g, 100)));
    });
  });

  describe.each(GRADES)("Grade %i", (grade) => {
    const papers = [1, 2, 3, 4, 5, 6].map((seed) => mock.paper(content, grade, seed));
    const units = session.scheduleUnits(session.quizableTopics(content).filter((t) => t.grade === grade));

    it("asks each section in order, then one extract set", () => {
      papers.forEach((p) => {
        const sections = p.items.map((i) => i.section);
        expect(sections.pop()).toBe("extract");
        expect(p.items[p.items.length - 1].q.extract.parts.length).toBeGreaterThan(1);
        expect(sections).toHaveLength(mock.SECTIONS.length * mock.PER_SECTION);
        expect(sections.map((s) => mock.SECTIONS.indexOf(s))).toEqual(sections.map((s) => mock.SECTIONS.indexOf(s)).sort((a, b) => a - b));
      });
    });

    it("takes distinct objectives of this grade only, never enrichment", () => {
      const own = new Set(units.map((u) => u.scheduledObjectiveId));
      papers.forEach((p) => {
        const ids = p.items.map((i) => i.objectiveId);
        expect(new Set(ids).size).toBe(ids.length);
        ids.forEach((id) => {
          expect(own.has(id)).toBe(true);
          expect(ENRICHMENT).not.toContain(id);
        });
      });
    });

    it("mixes staff-writing and choice questions within a section that has both", () => {
      papers.forEach((p) => {
        mock.SECTIONS.forEach((s) => {
          const pool = units.filter((u) => u.scheduledObjective.strand === s && !u.scheduledObjectiveId.startsWith("analysis."));
          const kinds = new Set(pool.map((u) => session.answersOnStaff(u)));
          if (kinds.size < 2 || pool.length < 2) return;
          const asked = p.items.filter((i) => i.section === s).map((i) => !!i.q.buildTask);
          expect(new Set(asked).size).toBe(2);
        });
      });
    });

    it("gives a mark per question and per extract part", () => {
      const p = papers[0];
      const parts = p.items[p.items.length - 1].q.extract.parts.length;
      expect(mock.score(p, []).marks).toBe(p.items.length - 1 + parts);
    });
  });
});

describe("mock marking and records", () => {
  const p = mock.paper(content, 2, 7);
  const extractAt = p.items.length - 1;
  const responses = p.items.map((item, i) => {
    if (i === extractAt) return { earned: 2, picks: item.q.extract.parts.map(() => null) };
    return i % 2 ? { earned: 1, picks: [mock.answersOf(item.q)[0]] } : null;
  });

  it("totals the marks by section and overall", () => {
    const total = mock.score(p, responses);
    const expected = responses.reduce((n, r) => n + (r ? r.earned : 0), 0);
    expect(total.earned).toBe(expected);
    expect(total.sections.map((s) => s.section)).toEqual(mock.SECTIONS.concat("extract"));
    expect(total.sections.reduce((n, s) => n + s.earned, 0)).toBe(expected);
  });

  it("records blanks for unanswered questions and the answers for review", () => {
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 30, timedOut: true });
    expect(rec).toMatchObject({ seed: p.seed, grade: 2, limitMin: 30, timedOut: true, marks: mock.score(p, []).marks });
    expect(rec.items[0].picks).toEqual([null]);
    expect(rec.items[1].picks).toEqual(rec.items[1].answers);
    expect(rec.items[extractAt].answers).toHaveLength(p.items[extractAt].q.extract.parts.length);
    expect(mock.matches(mock.paper(content, 2, p.seed), rec)).toBe(true);
    const changed = JSON.parse(JSON.stringify(rec));
    changed.items[0].answers = ["something else"];
    expect(mock.matches(mock.paper(content, 2, p.seed), changed)).toBe(false);
  });

  it("are stored apart from practice: no SRS card, no answer count", () => {
    const store = state.create({ storage: fakeStore(), now: () => 5 });
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 0 });
    store.recordMock(rec);
    expect(store.get().mocks).toHaveLength(1);
    expect(store.get().mocks[0]).toEqual(storage.normalizeMock(rec));
    expect(store.get().srs).toEqual({});
    expect(store.get().totalAnswered).toBe(0);
  });

  it("keeps the newest records, normalised", () => {
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 0 });
    const many = Array.from({ length: storage.MOCK_LOG_MAX + 3 }, () => rec);
    const out = storage.normalize({ mocks: [{ grade: 2 }, { seed: 1, grade: 99, items: [] }, "x"].concat(many) }).mocks;
    expect(out).toHaveLength(storage.MOCK_LOG_MAX);
    const bad = storage.normalize({ mocks: [Object.assign({}, rec, { earned: -4, items: [{ picks: [3, null], answers: [null] }] })] }).mocks[0];
    expect(bad.earned).toBe(0);
    expect(bad.items[0]).toMatchObject({ picks: ["3", null], answers: [""], objectiveId: "" });
  });

  it("saves a sitting under its own resume key", () => {
    const store = fakeStore();
    const slot = quizResume.slot(quizResume.MOCK_KEY);
    slot.save({ savedAt: 10, idx: 3 }, store);
    expect(quizResume.load(store, 10)).toBeNull();
    expect(slot.load(store, 10)).toEqual({ savedAt: 10, idx: 3 });
    slot.clear(store);
    expect(slot.load(store, 10)).toBeNull();
  });
});
