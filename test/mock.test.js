import { describe, it, expect } from "vitest";
import extractGen from "../src/content/generators/extract.js";

const { mock, content, notation, session, storage, state, quizResume, rng } = globalThis.MTT;
const ENRICHMENT = globalThis.MTT.curriculum.ENRICHMENT_FAMILIES;

const fakeStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const GRADES = [1, 2, 3, 4, 5];
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const sig = (p) => p.items.map((i) => i.objectiveId + "¦" + i.q.prompt);
const extractOf = (p) => p.items[p.items.length - 1];
const claimed = (p) => new Set(extractOf(p).q.extract.parts.map((x) => mock.partTopic(x.kind)).filter(Boolean));
const sum = (list) => list.reduce((a, b) => a + b, 0);
const allRight = (p) => p.items.map((item) => ({ earned: item.marks, picks: mock.answersOf(item.q) }));

const gradeUnits = (grade) => session.scheduleUnits(session.quizableTopics(content).filter((t) => t.grade === grade))
  .filter((u) => !ENRICHMENT.includes(u.scheduledObjectiveId) && !u.scheduledObjectiveId.startsWith("analysis."));

describe("mock blueprint", () => {
  // Qualification specification: section titles p. 26, marks and bands p. 25, timing p. 10.
  const LOWER = [["Rhythm", 15], ["Pitch and transposition", 15], ["Keys and scales", 15], ["Intervals", 10],
    ["Tonic triads", 10], ["Terms and signs", 5], ["Music in context", 5]];
  const UPPER = [["Rhythm", 10], ["Pitch and transposition", 10], ["Keys and scales", 15], ["Intervals", 10],
    ["Triads and chords", 10], ["Terms, signs and instruments", 10], ["Music in context", 10]];

  it.each([[1, LOWER, 90], [2, LOWER, 90], [3, LOWER, 90], [4, UPPER, 120], [5, UPPER, 120]])(
    "Grade %i matches the specification", (grade, sections, minutes) => {
      const plan = mock.BLUEPRINT[grade];
      expect(plan.sections.map((s) => [s.title, s.marks])).toEqual(sections);
      expect(sum(plan.sections.map((s) => s.marks))).toBe(mock.TOTAL_MARKS);
      expect(mock.TOTAL_MARKS).toBe(75);
      expect(plan.minutes).toBe(minutes);
      expect(plan.sections[plan.sections.length - 1].id).toBe(mock.EXTRACT);
      expect(plan.bands.map((b) => [b.name, b.min, b.max])).toEqual([
        ["Distinction", 65, 75], ["Merit", 60, 64], ["Pass", 50, 59], ["Below Pass", 0, 49],
      ]);
    });

  it("bands a total at every boundary", () => {
    const at = (n) => mock.bandOf(3, n).name;
    expect([75, 65, 64, 60, 59, 50, 49, 0].map(at))
      .toEqual(["Distinction", "Distinction", "Merit", "Merit", "Pass", "Pass", "Below Pass", "Below Pass"]);
  });

  it("names only question families and extract part kinds that exist, and classifies every part kind", () => {
    const units = session.scheduleUnits(session.quizableTopics(content));
    const families = new Set(units.map((u) => u.scheduledObjectiveId));
    const kinds = new Set();
    units.filter((u) => u.scheduledObjectiveId.startsWith("analysis.extract.")).forEach((u) => {
      for (let seed = 0; seed < 300; seed++) {
        u.questions.forObjective(u.scheduledObjectiveId, rng.create(seed)).extract.parts.forEach((x) => kinds.add(x.kind));
      }
    });
    const listed = Object.values(mock.TOPICS).flatMap((t) => t.parts).concat(mock.CONTEXT_PARTS);
    Object.values(mock.TOPICS).flatMap((t) => t.families).forEach((id) => expect(families.has(id), id).toBe(true));
    expect([...listed].sort()).toEqual([...kinds].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});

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
    const plan = mock.BLUEPRINT[grade];
    const papers = SEEDS.map((seed) => mock.paper(content, grade, seed));
    const units = gradeUnits(grade);
    const freeTopics = (p, sectionId) => new Set(units.filter((u) => u.scheduledObjective.strand === sectionId)
      .map((u) => mock.topicOf(u.scheduledObjectiveId)).filter((t) => !claimed(p).has(t)));

    it("asks every section in blueprint order, then one extract set", () => {
      const order = plan.sections.map((s) => s.id);
      papers.forEach((p) => {
        const sections = p.items.map((i) => i.section);
        expect(sections[sections.length - 1]).toBe(mock.EXTRACT);
        expect(sections.filter((s) => s === mock.EXTRACT)).toHaveLength(1);
        expect(extractOf(p).q.extract.parts.length).toBeGreaterThan(1);
        expect(sections.map((s) => order.indexOf(s))).toEqual(sections.map((s) => order.indexOf(s)).sort((a, b) => a - b));
        order.forEach((s) => expect(sections, s).toContain(s));
      });
    });

    it("asks one-mark choice questions in keys, intervals and terms, and five-mark questions elsewhere", () => {
      papers.forEach((p) => {
        p.items.filter((i) => i.section !== mock.EXTRACT).forEach((i) => {
          const oneMark = ["keys", "intervals", "terminology"].includes(i.section) && !i.q.buildTask;
          expect(i.value, i.objectiveId).toBe(oneMark ? 1 : 5);
        });
        expect(p.items.filter((i) => i.section === "terminology")).toHaveLength(grade >= 4 ? 10 : 5);
        const extract = extractOf(p);
        const sectionMarks = plan.sections.find((s) => s.id === mock.EXTRACT).marks;
        expect(extract.marks).toBe(extractGen.SECTION[grade].formats.length);
        expect(extract.marks).toBe(grade >= 4 ? 10 : 5);
        expect(extract.value).toBe(sectionMarks);
        expect(mock.screens(p).filter((x) => x.item === p.items.length - 1)).toHaveLength(extract.marks);
      });
    });

    it("tests nothing twice in the terms section, by term, sign or meaning", () => {
      const plain = (html) => html.toLowerCase().replace(/<[^>]+>/g, "");
      papers.forEach((p) => {
        const asked = p.items.filter((i) => i.section === "terminology").map((i) => i.q);
        const subjects = asked.flatMap((q) => [...new Set(q.meta.about)]);
        expect(new Set(subjects).size).toBe(subjects.length);
        const answers = asked.map((q) => plain(q.answer));
        asked.forEach((q, k) => {
          const named = /^(?:which term means|what does) (.+?)(?: \([^)]*\.\) mean)?\?$/.exec(plain(q.prompt));
          if (named) answers.forEach((a, m) => { if (m !== k) expect(a, `seed ${p.seed}`).not.toBe(named[1]); });
        });
      });
    });

    it("never prints the key signature, scale or interval that a staff question asks for", () => {
      const names = (notes) => notes.map((n) => `${n.letter}${n.accidental}`).join(" ");
      papers.forEach((p) => {
        const printed = p.items.filter((i) => !i.q.buildTask).flatMap(({ q }) => {
          const words = [q.prompt].concat(q.extract ? q.extract.parts.flatMap((x) => [x.prompt, x.answer]) : q.answer).map((x) => notation.plainText(x, true)).join(" ");
          return notation.staffSpecs(q.prompt).map((spec) => ({ words, spec, notes: names((spec.notes || []).filter((n) => n.letter)) }));
        });
        p.items.filter((i) => i.q.buildTask).forEach(({ q, objectiveId }) => {
          const { check, target } = q.buildTask;
          const at = `seed ${p.seed} ${objectiveId}`;
          if (check && check.check === "signature") {
            expect(printed.filter((x) => x.spec.keySignature && x.words.includes(check.label)).map((x) => x.words), at).toEqual([]);
          }
          if (/^(keys\.scale|intervals)\./.test(objectiveId)) {
            const ways = target.length > 2 ? [target, target.slice().reverse()] : [target];
            ways.forEach((notes) => expect(printed.map((x) => x.notes), at).not.toContain(names(notes)));
          }
        });
      });
    });

    it("asks a section on a topic per five marks where it can, sharing the extract's only when short", () => {
      plan.sections.filter((s) => s.id !== mock.EXTRACT).forEach((s) => {
        const pool = new Set(units.filter((u) => u.scheduledObjective.strand === s.id).map((u) => mock.topicOf(u.scheduledObjectiveId)));
        const wanted = s.oneMark ? Math.min(s.marks / 5, pool.size) : 1;
        papers.forEach((p) => {
          const own = [...pool].filter((t) => !claimed(p).has(t)).length;
          const topics = new Set(p.items.filter((i) => i.section === s.id).map((i) => mock.topicOf(i.objectiveId)));
          const shared = [...topics].filter((t) => claimed(p).has(t)).length;
          expect(shared, s.id).toBeLessThanOrEqual(Math.max(0, wanted - own));
          expect(topics.size, s.id).toBeGreaterThanOrEqual(Math.min(wanted, own + shared));
        });
      });
    });

    it("keeps each topic to one section, and never repeats a question", () => {
      const own = new Set(units.map((u) => u.scheduledObjectiveId));
      papers.forEach((p) => {
        const asked = p.items.filter((i) => i.section !== mock.EXTRACT);
        const sectionOf = new Map();
        asked.forEach((i) => {
          const t = mock.topicOf(i.objectiveId);
          expect(sectionOf.get(t) || i.section, t).toBe(i.section);
          sectionOf.set(t, i.section);
          expect(own.has(i.objectiveId)).toBe(true);
          expect(ENRICHMENT).not.toContain(i.objectiveId);
        });
        const sigs = p.items.map((i) => i.q.answer + "¦" + i.q.prompt);
        expect(new Set(sigs).size).toBe(sigs.length);
      });
    });

    it("stores every question of a paper", () => {
      papers.forEach((p) => {
        const rec = mock.record(p, allRight(p), { startedAt: 1, finishedAt: 2, limitMin: 0 });
        const stored = storage.normalizeMock(rec);
        expect(stored.items).toHaveLength(p.items.length);
        expect(mock.tally(grade, stored.items).earned).toBe(75);
      });
    });

    it("asks a section's free topics before repeating any of them", () => {
      papers.forEach((p) => {
        plan.sections.filter((s) => s.id !== mock.EXTRACT).forEach((s) => {
          const topics = p.items.filter((i) => i.section === s.id).map((i) => mock.topicOf(i.objectiveId));
          const distinct = new Set(topics).size;
          expect(distinct).toBeGreaterThanOrEqual(Math.min(topics.length, freeTopics(p, s.id).size));
        });
      });
    });

    it("mixes staff-writing and choice questions within a section that can", () => {
      papers.forEach((p) => {
        plan.sections.forEach((s) => {
          const pool = units.filter((u) => u.scheduledObjective.strand === s.id && !claimed(p).has(mock.topicOf(u.scheduledObjectiveId)));
          const asked = p.items.filter((i) => i.section === s.id);
          if (new Set(pool.map((u) => session.answersOnStaff(u))).size < 2 || asked.length < 2) return;
          expect(new Set(asked.map((i) => !!i.q.buildTask)).size).toBe(2);
        });
      });
    });

    it("shares each section's real marks between its questions", () => {
      papers.forEach((p) => {
        plan.sections.forEach((s) => {
          const inSection = p.items.filter((i) => i.section === s.id);
          expect(sum(inSection.map((i) => i.value))).toBeCloseTo(s.marks, 9);
        });
        expect(mock.score(p, allRight(p))).toMatchObject({ earned: 75, marks: 75, band: "Distinction" });
        expect(mock.score(p, [])).toMatchObject({ earned: 0, marks: 75, band: "Below Pass" });
      });
    });
  });

  it("shares a topic with the extract when it claims all of a section's", () => {
    const forced = (questions) => Object.assign((r) => questions(r), {
      forObjective(id, r) {
        const q = questions.forObjective(id, r);
        const [a, b, ...rest] = q.extract.parts;
        return { ...q, extract: { parts: [{ ...a, kind: "tempo" }, { ...b, kind: "articulation" }, ...rest] } };
      },
    });
    const fake = Object.assign({}, content, {
      grades: content.grades.map((g) => (g.grade !== 1 ? g : Object.assign({}, g, {
        topics: g.topics.map((t) => (t.id === "g1-melody" ? Object.assign({}, t, { questions: forced(t.questions) }) : t)),
      }))),
    });
    SEEDS.slice(0, 10).forEach((seed) => {
      const p = mock.paper(fake, 1, seed);
      const terms = p.items.filter((i) => i.section === "terminology");
      expect(terms).toHaveLength(5);
      terms.forEach((i) => expect(i.value).toBe(1));
      expect(extractOf(p).marks).toBe(5);
    });
  });
});

describe("mock marking and records", () => {
  const p = mock.paper(content, 2, 7);
  const extractAt = p.items.length - 1;
  const parts = p.items[extractAt].q.extract.parts.length;
  const responses = p.items.map((item, i) => {
    if (i === extractAt) return { earned: 2, picks: item.q.extract.parts.map(() => null) };
    return i % 2 ? { earned: 1, picks: [mock.answersOf(item.q)[0]] } : null;
  });

  it("takes one mark for a wrong term, and five for a wrong staff answer", () => {
    const lose = (find) => {
      const k = p.items.findIndex(find);
      return mock.score(p, allRight(p).map((r, i) => (i === k ? { earned: 0, picks: [null] } : r))).earned;
    };
    expect(lose((i) => i.section === "terminology")).toBe(74);
    expect(lose((i) => i.q.buildTask)).toBe(70);
  });

  it("scores each section by the worth of its right answers, out of 75", () => {
    const total = mock.score(p, responses);
    expect(total.sections.map((s) => s.section)).toEqual(mock.BLUEPRINT[2].sections.map((s) => s.id));
    total.sections.forEach((s) => {
      const idx = p.items.map((it, i) => i).filter((i) => p.items[i].section === s.section);
      const got = sum(idx.map((i) => (responses[i] ? p.items[i].value * responses[i].earned / p.items[i].marks : 0)));
      expect(s.earned).toBeCloseTo(got, 9);
    });
    expect(total.sections.find((s) => s.section === mock.EXTRACT).earned).toBeCloseTo(5 * 2 / parts, 9);
    expect(total.marks).toBe(75);
    expect(total.earned).toBe(Math.round(sum(total.sections.map((s) => s.earned))));
    expect(total.band).toBe(mock.bandOf(2, total.earned).name);
  });

  it("records each answer with its section and worth, enough to mark it again", () => {
    const rec = mock.record(p, responses, { startedAt: 1, finishedAt: 2, limitMin: 90, timedOut: true });
    expect(rec).toMatchObject({ seed: p.seed, grade: 2, limitMin: 90, timedOut: true, marks: 75, earned: mock.score(p, responses).earned });
    expect(rec.items[0].picks).toEqual([null]);
    expect(rec.items[1].picks).toEqual(rec.items[1].answers);
    expect(rec.items.map((it) => it.section)).toEqual(p.items.map((it) => it.section));
    expect(rec.items[extractAt].answers).toHaveLength(parts);
    expect(mock.tally(2, storage.normalizeMock(rec).items)).toEqual(mock.score(p, responses));
    expect(mock.isBanded(storage.normalizeMock(rec))).toBe(true);
    expect(mock.matches(mock.paper(content, 2, p.seed), rec)).toBe(true);
    const changed = JSON.parse(JSON.stringify(rec));
    changed.items[0].answers = ["something else"];
    expect(mock.matches(mock.paper(content, 2, p.seed), changed)).toBe(false);
  });

  it("loads a record marked one mark per question as unbanded", () => {
    const old = {
      seed: 5, grade: 2, startedAt: 1, finishedAt: 2, limitMin: 30, timedOut: false, earned: 9, marks: 17,
      items: [{ objectiveId: "keys.relative.g2", topicId: "g2-keys", marks: 1, earned: 1, picks: ["A minor"], answers: ["A minor"] }],
    };
    const rec = storage.normalize({ mocks: [old] }).mocks[0];
    expect(rec).toMatchObject({ earned: 9, marks: 17, limitMin: 30 });
    expect(rec.items[0]).toMatchObject({ section: "", value: 0, marks: 1, earned: 1 });
    expect(mock.isBanded(rec)).toBe(false);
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
    const bad = storage.normalize({ mocks: [Object.assign({}, rec, {
      earned: -4, items: [{ picks: [3, null], answers: [null], value: 1e9, section: 4 }],
    })] }).mocks[0];
    expect(bad.earned).toBe(0);
    expect(bad.items[0]).toMatchObject({ picks: ["3", null], answers: [""], objectiveId: "", value: 75, section: "4" });
  });

  it("lays the paper out as a screen per question and per extract part", () => {
    const screens = mock.screens(p);
    expect(screens).toHaveLength(p.items.length - 1 + parts);
    expect(screens.slice(-parts).map((s) => [s.item, s.part, s.parts])).toEqual(Array.from({ length: parts }, (_, k) => [extractAt, k, parts]));
    expect(screens.filter((s) => mock.answered(s, responses)).map((s) => s.item)).toEqual(
      p.items.map((it, i) => i).filter((i) => i % 2 && i !== extractAt));
  });

  it("saves a sitting under its own resume key", () => {
    const store = fakeStore();
    const slot = quizResume.slot(quizResume.MOCK_KEY);
    slot.save({ savedAt: 10, at: 3 }, store);
    expect(quizResume.load(store, 10)).toBeNull();
    expect(slot.load(store, 10)).toEqual({ savedAt: 10, at: 3 });
    slot.clear(store);
    expect(slot.load(store, 10)).toBeNull();
  });
});
