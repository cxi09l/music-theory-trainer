import { describe, it, expect } from "vitest";
import excerpts from "../src/content/aural/excerpts.js";
import featuresGen from "../src/content/aural/generators/features.js";

const { content, rng } = globalThis.MTT;

// Aural topics live outside content.grades; look them up by id.
const auralTopics = (content.auralGrades || []).flatMap(function (ag) {
  return ag.topics.map(function (t) { return Object.assign({}, t, { grade: ag.grade }); });
});
function topicById(id) {
  const t = auralTopics.find((x) => x.id === id);
  expect(t, "topic " + id + " must be registered").toBeTruthy();
  return t;
}

function sample(id, n) {
  const topic = topicById(id);
  const r = rng.create("stim-" + id);
  const out = [];
  for (let i = 0; i < n; i++) out.push(topic.questions(r));
  return out;
}

describe("aural stimulus quality (issue #6) - character / structure / describe-features", () => {
  it("is deterministic: same seed => identical questions", () => {
    for (const id of ["g4-aural-character", "g6-aural-structure", "g8-aural-features"]) {
      const topic = topicById(id);
      const a = rng.create("det-" + id);
      const b = rng.create("det-" + id);
      for (let i = 0; i < 20; i++) {
        const qa = topic.questions(a);
        const qb = topic.questions(b);
        expect(qb.prompt).toBe(qa.prompt);
        expect(qb.answer).toBe(qa.answer);
        expect(qb.choices).toEqual(qa.choices);
      }
    }
  });

  it("character: answer is a known character word and all four appear over many seeds", () => {
    const NAMES = ["march-like", "playful", "songful", "solemn"];
    const seen = new Set();
    for (const q of sample("g4-aural-character", 200)) {
      expect(NAMES).toContain(q.answer);
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices)).toEqual(new Set(NAMES));
      expect(typeof q.audio).toBe("function");
      seen.add(q.answer);
    }
    expect(seen).toEqual(new Set(NAMES));
  });

  it("structure: answer names a micro-form and AB / ABA / AABA all appear", () => {
    const FORMS = ["AB (binary)", "ABA (ternary)", "AABA (song form)"];
    const seen = new Set();
    for (const q of sample("g6-aural-structure", 200)) {
      expect(FORMS).toContain(q.answer);
      expect(q.choices).toHaveLength(3);
      seen.add(q.answer);
    }
    expect(seen).toEqual(new Set(FORMS));
  });

  it("describe-features: an open description of at least three features, from real and composed music", () => {
    const seen = new Set();
    const sources = new Set();
    for (const q of sample("g8-aural-features", 200)) {
      const d = q.describe;
      expect(d.open).toBe(true);
      expect(d.require).toBe(3);
      expect(d.categories.length).toBeGreaterThanOrEqual(3);
      d.categories.forEach((c) => {
        seen.add(c.id);
        expect(c.values).toContain(c.answer);
        expect(q.answer).toContain(`${c.label}: ${c.answer}`);
      });
      sources.add(q.meta.stimulus.source);
    }
    ["dynamics", "articulation", "tempo", "tonality", "character", "style", "texture", "structure"].forEach((f) => expect(seen).toContain(f));
    expect(sources.size).toBe(2);
  });

  it("describe-features: centres every piece on the specification's examples, offered first", () => {
    const { focus, minFocus } = featuresGen.OPEN_DESCRIBE[8];
    const focusSeen = new Set();
    for (const q of sample("g8-aural-features", 200)) {
      const ids = q.describe.categories.map((c) => c.id);
      const inFocus = ids.filter((id) => focus.includes(id));
      expect(inFocus.length, ids.join(" ")).toBeGreaterThanOrEqual(minFocus);
      expect(ids.slice(0, inFocus.length)).toEqual(inFocus);
      inFocus.forEach((id) => focusSeen.add(id));
    }
    expect(focusSeen).toEqual(new Set(focus));
  });

  it("describe-features: builds generated pieces only from features one piece can carry together", () => {
    featuresGen.OPEN_DESCRIBE[8].generated.forEach((set) => set.forEach((a, i) => set.slice(i + 1).forEach((b) =>
      expect(featuresGen.generatedClash([a, b]), `${a} with ${b}`).toBe(false))));
  });
});

describe("aural dynamics questions ask what each grade's specification names", () => {
  const ANSWERS = { level: ["Loud (forte)", "Quiet (piano)"], manner: ["Sudden", "Gradual"],
    direction: ["Getting louder (crescendo)", "Getting quieter (diminuendo)"] };
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])("Grade %i", (grade) => {
    const asks = featuresGen.DYNAMICS_ASKS[grade];
    const r = rng.create(`dynamics-${grade}`);
    const offered = new Set();
    for (let i = 0; i < 120; i++) featuresGen.dynamicsQuestion(grade)(r).choices.forEach((c) => offered.add(c));
    expect(offered).toEqual(new Set(asks.flatMap((a) => ANSWERS[a])));
  });

  it("limits the Initial Grade to loud or quiet, and Grades 1-3 to loud or quiet or a sudden or gradual change", () => {
    expect(featuresGen.DYNAMICS_ASKS[0]).toEqual(["level"]);
    [1, 2, 3].forEach((g) => expect(featuresGen.DYNAMICS_ASKS[g]).toEqual(["level", "manner"]));
  });
});

describe("aural style question - a period is named only for real music", () => {
  // A composed passage cannot honestly be given a period: those questions ask
  // for a description of the device heard. Only an excerpt of real music, whose
  // composer's period is a fact, is asked about its period.
  const PERIOD_WORDS = /baroque|classical|romantic|20th|twentieth|\bperiod\b/i;
  const topic = () => topicById("g5-aural-style");
  const isExcerpt = (q) => q.meta.stimulus.source === "excerpt";

  it("keeps period labels out of composed-passage questions", () => {
    const r = rng.create("style-honesty");
    let composed = 0;
    for (let i = 0; i < 200; i++) {
      const q = topic().questions(r);
      if (isExcerpt(q)) continue;
      composed += 1;
      expect(q.prompt).not.toMatch(PERIOD_WORDS);
      expect(q.answer).not.toMatch(PERIOD_WORDS);
      for (const c of q.choices) expect(c).not.toMatch(PERIOD_WORDS);
      expect(q.prompt.toLowerCase()).toContain("description");
      expect(q.choices).toContain(q.answer);
    }
    expect(composed).toBeGreaterThan(20);
  });

  it("asks the period of a real excerpt, answered by its composer's period", () => {
    const r = rng.create("style-period");
    let real = 0;
    for (let i = 0; i < 200; i++) {
      const q = topic().questions(r);
      if (!isExcerpt(q)) continue;
      real += 1;
      const ex = excerpts.matching("period").find((e) => e.id === q.meta.stimulus.excerptId);
      expect(q.answer).toBe(ex.facts.period.name);
      expect(q.choices).toContain(q.answer);
      expect(q.prompt).not.toContain(ex.composer);
    }
    expect(real).toBeGreaterThan(20);
  });

  it("plays a real, audibly distinct device for each description", () => {
    const r = rng.create("style-devices");
    const answers = new Set();
    for (let i = 0; i < 200; i++) {
      const q = topic().questions(r);
      expect(typeof q.audio).toBe("function");
      if (!isExcerpt(q)) answers.add(q.answer);
    }
    expect(answers.size).toBe(4);
  });
});
