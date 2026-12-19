import { describe, it, expect } from "vitest";
import data from "../src/content/data/instruments.js";
import { families } from "./choice-checks.js";

const { rng, validate, content } = globalThis.MTT;
const { INSTRUMENTS, INSTRUMENT_GRADES, VOICES, FAMILIES, FAMILY_SOUND, LIKE_SOUNDS } = data;
const byName = Object.fromEntries(INSTRUMENTS.map((i) => [i.name, i]));
const sorted = (list) => [...list].sort((a, b) => a.localeCompare(b));

// The Instruments row of the specification's Grades 4 and 5 columns.
const SPEC_INSTRUMENTS = {
  4: ["violin", "viola", "cello", "double bass", "flute", "oboe", "clarinet", "bassoon", "trumpet", "horn", "trombone",
    "tuba", "timpani", "side drum", "bass drum", "cymbals"],
  5: ["harp", "piccolo", "cor anglais", "piano", "triangle", "tambourine", "castanets", "tam-tam", "xylophone",
    "marimba", "glockenspiel", "vibraphone", "celesta", "tubular bells"],
};

describe("instrument lists follow the specification", () => {
  it.each([4, 5])("Grade %i instruments are exactly the specification's", (grade) => {
    expect(sorted(INSTRUMENTS.filter((i) => i.lvl === grade).map((i) => i.name))).toEqual(sorted(SPEC_INSTRUMENTS[grade]));
  });

  it("places every instrument in one grade", () => {
    const placed = Object.values(INSTRUMENT_GRADES).flat();
    expect(sorted(placed)).toEqual(sorted(INSTRUMENTS.map((i) => i.name)));
    expect(new Set(placed).size).toBe(placed.length);
  });

  it("gives percussion a pitch and every pitched part a clef or two staves", () => {
    INSTRUMENTS.forEach((i) => {
      expect(!!i.pitch, i.name).toBe(i.family === "percussion");
      if (i.pitch !== "indefinite") expect(!!(i.clef || i.staves), i.name).toBe(true);
    });
  });
});

describe("Grade 5 instruments and voices", () => {
  const id = "terminology.instruments-voices";
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create("instruments-g5");
  const qs = Array.from({ length: 1500 }, () => topic.questions.forObjective(id, r));
  const named = (q) => /<b>([^<]+)<\/b>/.exec(q.prompt)[1];
  const rank = (name) => VOICES.findIndex((v) => v.name === name);

  it("answers every kind of question correctly", () => {
    qs.forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      if (q.prompt.startsWith("Which family")) {
        expect(q.answer).toBe(byName[named(q)].family);
        expect(FAMILIES).toContain(q.answer);
      } else if (q.prompt.startsWith("How does")) {
        const inst = byName[named(q)];
        expect(q.answer).toBe(inst.sound || FAMILY_SOUND[inst.family]);
        const like = LIKE_SOUNDS.filter((group) => group.includes(q.answer)).flat();
        q.choices.filter((c) => c !== q.answer).forEach((c) => expect(like, c).not.toContain(c));
      } else if (q.prompt.startsWith("Which clef")) {
        expect(q.answer).toBe(byName[named(q)].clef);
      } else if (/two staves/.test(q.prompt)) {
        q.choices.forEach((c) => expect(!!byName[c].staves, c).toBe(c === q.answer));
      } else if (/transposing/.test(q.prompt)) {
        q.choices.forEach((c) => {
          expect(!!byName[c].transposes, c).toBe(c === q.answer);
          expect(byName[c].octave, c).toBeFalsy();
        });
      } else if (/^Does the/.test(q.prompt)) {
        expect(q.answer).toBe(`${byName[named(q)].pitch} pitch`);
      } else if (/percussion instruments/.test(q.prompt)) {
        const want = /<b>(\w+) pitch<\/b>/.exec(q.prompt)[1];
        q.choices.forEach((c) => expect(byName[c].pitch === want, c).toBe(c === q.answer));
      } else if (/Which of these voices/.test(q.prompt)) {
        const ranks = q.choices.map(rank);
        const want = /lowest/.test(q.prompt) ? Math.max(...ranks) : Math.min(...ranks);
        expect(rank(q.answer)).toBe(want);
      }
    });
  });

  it("reaches every Grade 5 instrument and every voice type", () => {
    const seen = new Set(qs.flatMap((q) => [named(q), q.answer]));
    SPEC_INSTRUMENTS[5].forEach((name) => expect(seen.has(name), name).toBe(true));
    VOICES.forEach((v) => expect(seen.has(v.name), v.name).toBe(true));
  });
});
