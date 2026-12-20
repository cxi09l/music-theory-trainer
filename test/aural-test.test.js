import { describe, it, expect } from "vitest";
import fc from "fast-check";
import plainData from "../src/content/aural/excerpts-data.js";

const { content, auralTest, storage, state, validate } = globalThis.MTT;
const exam = content.auralExam;
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

const fakeStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

const P = "performing";
const L = "listening";
const D = "describing";

// Piano Practical Grades qualification specification 2025-26, aural tests
// pp. 45-52: each test's parts as [category, playings, further chance], with
// "together" where the playings run on from each other in one hearing.
const SPEC = {
  0: { A: [[P, 1, null]], B: [[P, 1, null], [P, 1, null]], C: [[P, 1, null]], D: [[D, 1, null]] },
  1: { A: [[P, 1, null], [L, 0, null]], B: [[P, 1, null]], C: [[L, 2, "replay", "together"]], D: [[D, 1, null]] },
  4: { A: [[P, 2, "attempt", "together"]], B: [[P, 1, null]], C: [[D, 1, null], [P, 2, null], [L, 0, null]] },
  6: { A: [[P, 2, "attempt"]], B: [[P, 1, "attempt"]], C: [[L, 2, null]], D: [[D, 1, null], [P, 2, null], [L, 0, null]] },
  7: { A: [[P, 2, "attempt"]], B: [[P, 1, "attempt"]], C: [[L, 2, null], [L, 1, null], [L, 1, null]], D: [[D, 1, null], [P, 2, null], [L, 0, null]] },
  8: { A: [[P, 2, "attempt"], [L, 2, null], [L, 1, null]], B: [[P, 1, "attempt"]], C: [[L, 1, null], [L, 1, null]], D: [[D, 1, null]] },
};
SPEC[2] = SPEC[3] = SPEC[1];
SPEC[5] = SPEC[4];

// The features each grade names, first then second (pp. 45-52).
const BASIC = ["dynamics", "articulation", "tempo", "tonality"];
const FEATURES = {
  0: [["dynamics", "articulation"]],
  1: [["dynamics"], ["articulation"]],
  2: [["dynamics", "articulation"], ["tempo"]],
  3: [["dynamics", "articulation", "tempo"], ["tonality"]],
  4: [BASIC, ["character"]],
  5: [BASIC.concat(["character"]), ["style"]],
  6: [["texture", "structure"], BASIC.concat(["character", "style", "texture", "structure"])],
};

const shape = (tests) => Object.fromEntries(tests.map((t) => [t.id, t.parts.map((p) => [p.category, p.plays, p.again].concat(p.together ? ["together"] : []))]));
const sig = (tests) => tests.map((t) => t.parts.map((p) => p.items.map((q) => q.prompt + "¦" + q.answer).join("|")).join("/")).join(";");
const featurePart = (tests) => tests.flatMap((t) => t.parts).find((p) => p.features);
const excerptById = new Map(plainData.EXCERPTS.map((ex) => [ex.id, ex]));
const roman = (label) => label.split(" (")[0].replace(/[abc]$/, "").replace(/7$/, "").toUpperCase();

describe("aural test blueprint", () => {
  it.each(exam.grades())("Grade %i gives the specification's tests and limits", (grade) => {
    expect(shape(exam.build(grade, 1).tests)).toEqual(SPEC[grade]);
  });

  it("covers Initial to Grade 8", () => {
    expect(exam.grades()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it.each(exam.grades())("Grade %i builds valid questions, the same for the same seed", (grade) => {
    SEEDS.forEach((seed) => {
      const { tests, seed: used } = exam.build(grade, seed);
      expect(used).toBe(seed);
      tests.flatMap((t) => t.parts).forEach((p) => {
        expect(p.items.length).toBeGreaterThan(0);
        expect(exam.CATEGORIES).toContain(p.category);
        p.items.forEach((q) => {
          expect(validate.validateQuestion(q).errors).toEqual([]);
          expect(q.meta.objectiveId).toMatch(new RegExp(`\\.g${grade === 8 && /metre-six-eight|cadence-chords/.test(q.meta.objectiveId) ? 7 : "\\d"}$`));
          expect(q.meta.topicId).toBeTruthy();
          if (!q.micTask && p.plays > 0) expect(typeof p.audio).toBe("function");
        });
      });
      expect(sig(exam.build(grade, seed).tests)).toBe(sig(tests));
    });
  });

  it.each(Object.keys(FEATURES).map(Number))("Grade %i asks about the features its syllabus names", (grade) => {
    SEEDS.forEach((seed) => {
      const part = featurePart(exam.build(grade, seed).tests);
      const lists = FEATURES[grade];
      expect(part.features).toHaveLength(lists.length);
      part.features.forEach((f, i) => expect(lists[i]).toContain(f));
      expect(new Set(part.features).size).toBe(part.features.length);
      if (grade < 4) expect(part.items).toHaveLength(part.features.length);
      else {
        expect(part.items).toHaveLength(1);
        expect(part.items[0].describe).toMatchObject({ open: false, require: part.features.length });
        expect(part.items[0].describe.categories.map((c) => c.id)).toEqual(part.features);
      }
    });
  });

  it("asks Initial to Grade 3 dynamics questions only in the terms their grade names", () => {
    const allowed = { 0: ["Loud (forte)", "Quiet (piano)"] };
    [1, 2, 3].forEach((g) => { allowed[g] = ["Loud (forte)", "Quiet (piano)", "Sudden", "Gradual"]; });
    [0, 1, 2, 3].forEach((grade) => {
      const answers = new Set();
      for (let seed = 1; seed <= 120; seed++) {
        const part = featurePart(exam.build(grade, seed).tests);
        const i = part.features.indexOf("dynamics");
        if (i === -1) continue;
        part.items[i].choices.forEach((c) => expect(allowed[grade]).toContain(c));
        answers.add(part.items[i].answer);
      }
      expect(answers).toEqual(new Set(allowed[grade]));
    });
  });

  it("Grade 7 asks about two different features of the eight", () => {
    SEEDS.forEach((seed) => {
      const { features } = featurePart(exam.build(7, seed).tests);
      expect(features).toHaveLength(2);
      expect(features[0]).not.toBe(features[1]);
      features.forEach((f) => expect(Object.keys(exam.FEATURE_NAMES)).toContain(f));
    });
  });

  it("asks the time of the pulse just clapped, and of the rhythm just clapped back", () => {
    [1, 2, 3, 4, 5, 6, 7].forEach((grade) => SEEDS.slice(0, 12).forEach((seed) => {
      const parts = exam.build(grade, seed).tests.flatMap((t) => t.parts);
      parts.forEach((p, i) => {
        if (p.task !== "Say the time") return;
        const before = parts[i - 1].items[0].micTask;
        const metre = before.type === "pulse" ? `${before.beatsPerBar}/4` : before.metre;
        const names = { "2/4": "Two time", "3/4": "Three time", "4/4": "Four time", "6/8": "6/8 time" };
        expect(p.items[0].answer).toBe(names[metre]);
        if (grade < 7) expect(metre).not.toBe("6/8");
      });
    }));
  });

  it("names the chords that formed the cadence just heard", () => {
    const ends = { Perfect: ["V", "I"], Imperfect: [null, "V"], Interrupted: ["V", "VI"], Plagal: ["IV", "I"] };
    [7, 8].forEach((grade) => SEEDS.forEach((seed) => {
      const parts = exam.build(grade, seed).tests.flatMap((t) => t.parts);
      const at = parts.findIndex((p) => p.task === "Name the cadence");
      const kind = parts[at].items[0].answer.split(" ")[0];
      const chords = parts[at + 1].items[0].answer.split(" - ").map(roman);
      const [penult, last] = ends[kind];
      expect(chords[chords.length - 1]).toBe(last);
      if (penult) expect(chords[chords.length - 2]).toBe(penult);
    }));
  });

  it("keeps a set of sung echoes in one key, starting from the note given", () => {
    [1, 2, 3].forEach((grade) => SEEDS.forEach((seed) => {
      const q = exam.build(grade, seed).tests[1].parts[0].items[0];
      const root = q.lead.chord[0] % 12;
      const major = q.lead.chord[1] - q.lead.chord[0] === 4;
      const scale = (major ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11]).map((s) => (root + s) % 12);
      expect(q.micTask.phrases[0].targets[0].midi).toBe(q.lead.note);
      q.micTask.phrases.forEach((ph) => ph.targets.forEach((t) => expect(scale).toContain(t.midi % 12)));
    }));
  });

  // Each grade's features test needs real pieces that answer several features
  // at once (scripts/excerpts: TEST_PIECES from Grade 4, which also need a
  // clap-back extract from the same score, and RICH for Grade 8).
  it.each([[4, 12, 2], [5, 25, 3], [8, 30, 2]])("Grade %i's describing parts play at least %i different real pieces, from %i periods",
    (grade, minPieces, minPeriods) => {
      const files = new Set();
      const periods = new Set();
      for (let seed = 1; seed <= 150; seed++) {
        const parts = exam.build(grade, seed).tests.flatMap((t) => t.parts).filter((p) => p.category === D);
        for (const q of parts.flatMap((p) => p.items)) {
          const source = excerptById.get(q.meta.stimulus.excerptId);
          if (!source) continue;
          files.add(source.provenance.file);
          if (source.facts.period) periods.add(source.facts.period.name);
        }
      }
      expect(files.size).toBeGreaterThanOrEqual(minPieces);
      expect(periods.size).toBeGreaterThanOrEqual(minPeriods);
    });

  it("asks Grade 5's style question about Baroque music in at least one in seven sittings", () => {
    const periods = {};
    let asked = 0;
    for (let seed = 1; seed <= 300; seed++) {
      for (const p of exam.build(5, seed).tests.flatMap((t) => t.parts)) {
        if (!(p.features || []).includes("style")) continue;
        const source = excerptById.get(p.items[0].meta.stimulus.excerptId);
        if (!source) continue;
        asked++;
        periods[source.facts.period.name] = (periods[source.facts.period.name] || 0) + 1;
      }
    }
    expect(Object.keys(periods).sort()).toEqual(["Baroque", "Classical", "Romantic", "Twentieth century"]);
    expect(periods.Baroque / asked).toBeGreaterThan(1 / 7);
  });

  // pp. 48-52: test A from Grade 4 may be sung or played; every other pitch
  // answer is sung.
  it("lets only test A from Grade 4 be played back instead of sung", () => {
    const playable = [];
    exam.grades().forEach((grade) => exam.build(grade, 5).tests.forEach((t) => t.parts.forEach((p) => p.items.forEach((q) => {
      if (!q.micTask) return;
      const mayPlay = !!q.micTask.mayPlay;
      if (mayPlay) playable.push(`${grade}${t.id}`);
      expect(/or play/i.test(p.task), `${grade}${t.id} ${p.task}`).toBe(mayPlay);
      expect(/or play/i.test(q.prompt), `${grade}${t.id} prompt`).toBe(mayPlay);
      if (mayPlay) expect(q.micTask.key, `${grade}${t.id} key`).toMatch(/ (major|minor)$/);
    }))));
    expect(playable).toEqual(["4A", "5A", "6A", "7A", "8A"]);
  });

  it("gives the key chord or a count-in before every part marked to have one", () => {
    exam.grades().forEach((grade) => exam.build(grade, 3).tests.flatMap((t) => t.parts).filter((p) => p.lead).forEach((p) => {
      expect(p.items.some((q) => q.lead)).toBe(true);
    }));
  });
});

describe("aural test marking", () => {
  const { tests } = exam.build(5, 4);
  const all = (credit) => tests.map((t) => t.parts.map((p) => p.items.map(() => ({ given: "x", credit, self: false }))));

  it("estimates a mark out of 18 with the specification's bands", () => {
    expect(auralTest.score(tests, all(1))).toMatchObject({ mark: 18, band: "Distinction" });
    expect(auralTest.score(tests, all(0))).toMatchObject({ mark: 0, band: "Below Pass" });
    expect(auralTest.score(tests, [])).toMatchObject({ mark: 0 });
    expect([18, 17, 16, 15, 14, 12, 11, 0].map((m) => auralTest.bandOf(m).name))
      .toEqual(["Distinction", "Distinction", "Merit", "Merit", "Pass", "Pass", "Below Pass", "Below Pass"]);
    expect(auralTest.BANDS.map((b) => [b.min, b.max])).toEqual([[17, 18], [15, 16], [12, 14], [0, 11]]);
  });

  it("counts each test equally, an unanswered test earning none of its share", () => {
    const responses = [];
    responses[0] = [[{ given: "x", credit: 1, self: false }]];
    const s = auralTest.score(tests, responses);
    expect(s.mark).toBe(18 / tests.length);
    expect(s.tests.map((t) => [t.id, t.marks, t.outOf])).toEqual([["A", 6, 6], ["B", 0, 6], ["C", 0, 6]]);
  });

  it("gives each test's mark in half marks, adding up to the mark", () => {
    const g1 = exam.build(1, 4).tests;
    const half = (credit) => g1.map((t) => t.parts.map((p) => p.items.map(() => ({ given: "x", credit, self: false }))));
    const s = auralTest.score(g1, half(0.5));
    expect(s.mark).toBe(9);
    expect(s.tests.map((t) => t.outOf)).toEqual([4.5, 4.5, 4.5, 4.5]);
    expect(s.tests.reduce((n, t) => n + t.marks, 0)).toBe(9);
    s.tests.forEach((t) => expect([2, 2.5]).toContain(t.marks));
  });

  it("shares any mark out among three or four tests without passing a test's share", () => {
    fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 3, maxLength: 4 }), (credits) => {
      const outOf = credits.map(() => 18 / credits.length);
      const exact = credits.map((c, i) => c * outOf[i]);
      const mark = Math.round(exact.reduce((a, b) => a + b, 0));
      const rows = auralTest.apportion(mark, exact, outOf);
      expect(rows.reduce((a, b) => a + b, 0)).toBe(mark);
      rows.forEach((r, i) => {
        expect(r * 2).toBe(Math.round(r * 2));
        expect(r).toBeLessThanOrEqual(outOf[i]);
        expect(Math.abs(r - exact[i])).toBeLessThanOrEqual(1);
      });
    }));
  });

  it("credits a chosen answer whole or not at all, and a sung take by its quality", () => {
    const q = { answer: "Yes", choices: ["Yes", "No"] };
    expect(auralTest.chose(q, "Yes").credit).toBe(1);
    expect(auralTest.chose(q, "No").credit).toBe(0);
    expect(auralTest.performed(q, "No", "4 of 5", 0.8)).toMatchObject({ credit: 0.8, self: false });
    expect(auralTest.selfReported(q, "Yes")).toMatchObject({ credit: 1, self: true });
  });

  it("records every question with the chances used, plain text only", () => {
    const chances = tests.map((t) => t.parts.map(() => ({ plays: 2, again: true })));
    const rec = auralTest.record({ grade: 5, seed: 4, startedAt: 1, finishedAt: 2 }, tests, all(1), chances);
    expect(rec).toMatchObject({ grade: 5, seed: 4, mark: 18, band: "Distinction" });
    expect(rec.items.length).toBe(tests.flatMap((t) => t.parts).reduce((n, p) => n + p.items.length, 0));
    rec.items.forEach((it) => {
      expect(it).toMatchObject({ plays: 2, again: true, credit: 1 });
      expect(it.prompt).not.toMatch(/<[a-z]/);
    });
  });
});

describe("aural test storage", () => {
  const { tests } = exam.build(2, 9);
  const rec = auralTest.record({ grade: 2, seed: 9, startedAt: 1, finishedAt: 2 }, tests, [], []);

  it("keeps a sound record and refuses an unusable one", () => {
    expect(storage.normalizeAuralTest(rec)).toEqual(rec);
    expect(storage.normalizeAuralTest(null)).toBeNull();
    expect(storage.normalizeAuralTest(Object.assign({}, rec, { grade: 12 }))).toBeNull();
    const odd = storage.normalizeAuralTest(Object.assign({}, rec, { mark: 99, items: [{ credit: 7, category: "nope" }], tests: [{ id: "A", marks: 9, outOf: 4.5 }, "x"] }));
    expect(odd).toMatchObject({ mark: 18, band: "Distinction", tests: [{ id: "A", title: "", marks: 4.5, outOf: 4.5 }] });
    expect(odd.items[0]).toMatchObject({ credit: 1, category: "listening" });
    expect(storage.normalizeAuralTest(Object.assign({}, rec, { tests: undefined })).tests).toEqual([]);
  });

  it("stores results apart from the SRS, newest first, and keeps them through a reload", () => {
    const store = fakeStore();
    const s = state.create({ storage: store });
    s.recordAuralTest(rec);
    s.recordAuralTest(Object.assign({}, rec, { seed: 10 }));
    expect(s.get().auralTests.map((r) => r.seed)).toEqual([10, 9]);
    expect(s.get().srs).toEqual({});
    expect(storage.holdsProgress(s.get())).toBe(true);
    expect(state.create({ storage: store }).get().auralTests).toHaveLength(2);
  });
});
