import { describe, it, expect } from "vitest";
import teach from "../src/core/teach.js";
import termsData from "../src/content/data/terms.js";
import signsData from "../src/content/data/signs.js";

const { content, notation: N, rng, validate, state, storage } = globalThis.MTT;
const grades = content.grades.map((g) => g.grade);
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

describe("a grade's intro", () => {
  it.each(grades)("covers every topic, skill, term and sign new at Grade %i once", (grade) => {
    const chapters = teach.chapters(content, grade);
    const topics = content.grades.find((g) => g.grade === grade).topics;
    expect(chapters.map((c) => c.topic.id)).toEqual(topics.map((t) => t.id));

    const steps = chapters.flatMap((c) => c.steps);
    const covered = steps.flatMap((s) => s.covers);
    expect(new Set(covered).size).toBe(covered.length);
    const skills = new Set(steps.map((s) => s.objectiveId || s.covers[0]));
    expect([...skills].sort()).toEqual(topics.flatMap((t) => (t.questions ? t.objectives.map((o) => o.id) : [t.id])).sort());

    const words = steps.flatMap((s) => (s.words || []).map((w) => w.name.toLowerCase())).sort();
    const introduced = termsData.TERMS.filter((t) => t.lvl === grade).map((t) => t.term)
      .concat(signsData.SIGNS.filter((s) => s.lvl === grade).map((s) => s.name));
    expect(words).toEqual(introduced.map((w) => w.toLowerCase()).sort());
  });

  it.each(grades)("teaches something at every Grade %i step and asks a valid question on it", (grade) => {
    const r = rng.create("teach");
    teach.chapters(content, grade).forEach((c) => c.steps.forEach((s) => {
      expect(s.lesson || s.words, s.title).toBeTruthy();
      expect((s.words || []).length, s.title).toBeLessThanOrEqual(6);
      if (!c.topic.questions) return expect(s.check).toBeNull();
      const q = s.check(r);
      expect(validate.validateQuestion(q).errors, s.title).toEqual([]);
      expect(q.meta.objectiveId).toBe(s.objectiveId);
    }));
  });

  it("asks about the words the step taught", () => {
    const r = rng.create("words");
    const step = teach.chapter(content, "g4-terms").steps[0];
    for (let i = 0; i < 40; i++) {
      const q = step.check(r);
      const asked = N.plainText(q.prompt + " " + q.answer + " " + q.explanation).toLowerCase();
      expect(step.words.some((w) => asked.includes(w.name.toLowerCase()) && asked.includes(w.meaning.toLowerCase())), asked).toBe(true);
    }
  });

  it("recaps a skill that builds on a lower grade", () => {
    const steps = teach.chapter(content, "g4-intervals").steps;
    expect(steps[0].recap()).toMatchObject({ grade: 3, title: "Construct intervals by quality" });
    expect(teach.chapter(content, "g4-alto-clef").steps[0].recap()).toBeNull();
  });
});

describe("progress through an intro", () => {
  const chapters = teach.chapters(content, 4);
  const all = (list) => Object.fromEntries(list.flatMap((c) => c.steps.flatMap((s) => s.covers.map((id) => [id, 1]))));

  it("goes on from the first step left", () => {
    expect(teach.progress(chapters, {})).toMatchObject({ done: 0, next: chapters[0] });
    const taught = { ...all(chapters.slice(0, 1)), [chapters[1].steps[0].covers[0]]: 1 };
    expect(teach.progress(chapters, taught).next).toBe(chapters[1]);
    expect(teach.nextStep(chapters[1], taught)).toBe(1);
    expect(teach.progress(chapters, all(chapters)).next).toBeNull();
  });

  it("moves to later chapters before coming back for ones passed over", () => {
    expect(teach.nextChapter(chapters, chapters[2].topic.id, {})).toBe(chapters[3]);
    expect(teach.nextChapter(chapters, chapters[2].topic.id, all(chapters.slice(2)))).toBe(chapters[0]);
    expect(teach.nextChapter(chapters, chapters[2].topic.id, all(chapters))).toBeNull();
  });

  it("counts a word list as taught once every group in it has been", () => {
    const { topic, steps } = teach.chapter(content, "g4-terms");
    const terms = steps.filter((s) => s.objectiveId === "terminology.terms.g4").flatMap((s) => s.covers);
    const taught = Object.fromEntries(terms.map((id) => [id, 1]));
    expect(teach.isTaught(content, topic, "terminology.terms.g4", taught)).toBe(true);
    delete taught[terms[0]];
    expect(teach.isTaught(content, topic, "terminology.terms.g4", taught)).toBe(false);
  });

  it("is kept through a backup and never counts as practice", () => {
    const store = state.create({ storage: memory(), now: () => 5 });
    store.markTaught(["notation.clef.alto"]);
    store.hideIntro(4);
    const saved = storage.migrate(JSON.parse(store.exportJSON()));
    expect(saved).toMatchObject({ taught: { "notation.clef.alto": 5 }, introsHidden: [4], srs: {}, totalAnswered: 0, streak: 0 });
    expect(storage.normalize({ taught: { a: "<b>", b: 2 }, introsHidden: [4, 4, 99, "x"] })).toMatchObject({ taught: { b: 2 }, introsHidden: [4] });
  });
});
