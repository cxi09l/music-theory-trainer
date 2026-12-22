import { describe, it, expect } from "vitest";
import data from "../src/content/data/instruments.js";
import { families, ownForm } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";
import terminology from "../src/content/generators/terminology.js";

const { rng, validate, content, notation: N, music: M } = globalThis.MTT;
const { INSTRUMENTS, FAMILY_EXTREMES } = data;
const byName = Object.fromEntries(INSTRUMENTS.map((i) => [i.name, i]));

const instOf = (q) => byName[/for the <b>([^<]+)<\/b>/.exec(q.prompt)[1]];
const kindOf = (q) => (/Which family/.test(q.prompt) ? "family" : /same family/.test(q.prompt) ? "relative" : "extreme");

describe("Grade 4 instrument questions", () => {
  const id = "terminology.instruments.passage";
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create("instruments-g4");
  const qs = Array.from({ length: 300 }, () => ownForm(() => topic.questions.forObjective(id, r)));

  it("asks about the passage's instrument and answers from its family", () => {
    qs.forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const inst = instOf(q);
      const [spec] = staffSpecsIn(q.prompt);
      expect(spec.clef).toBe(inst.clef);
      spec.notes.forEach((n) => expect(Math.abs(M.diatonic(n) - N.middleLine(inst.clef))).toBeLessThanOrEqual(3));
      const others = q.choices.filter((c) => c !== q.answer);
      switch (kindOf(q)) {
        case "family":
          expect(q.answer).toBe(inst.family);
          break;
        case "relative":
          expect(byName[q.answer].family).toBe(inst.family);
          expect(q.answer).not.toBe(inst.name);
          others.forEach((c) => expect(byName[c].family).not.toBe(inst.family));
          break;
        default:
          expect(q.answer).toBe(FAMILY_EXTREMES[inst.family][/sounds <b>(highest|lowest)<\/b>/.exec(q.prompt)[1]]);
          q.choices.forEach((c) => expect(byName[c].family).toBe(inst.family));
      }
    });
  });

  it("covers every kind of question and every family but percussion", () => {
    expect(new Set(qs.map(kindOf))).toEqual(new Set(["family", "relative", "extreme"]));
    expect(new Set(qs.map((q) => instOf(q).family))).toEqual(new Set(["strings", "woodwind", "brass"]));
  });

  it("names extremes that are members of their family", () => {
    Object.entries(FAMILY_EXTREMES).forEach(([family, e]) => {
      expect(byName[e.highest].family).toBe(family);
      expect(byName[e.lowest].family).toBe(family);
    });
  });
});

describe("Grade 4 percussion pitch", () => {
  const id = "terminology.instruments.percussion";
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create("percussion-g4");
  const qs = Array.from({ length: 200 }, () => topic.questions.forObjective(id, r));
  const named = (q) => byName[/<b>([^<]+)<\/b>/.exec(q.prompt)[1]];

  it("asks only about the Grade 4 percussion and answers from each one's pitch", () => {
    const g4 = new Set(INSTRUMENTS.filter((i) => i.lvl === 4 && i.family === "percussion").map((i) => i.name));
    qs.forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      if (q.prompt.startsWith("Does the")) {
        expect(g4.has(named(q).name)).toBe(true);
        expect(q.answer).toBe(`${named(q).pitch} pitch`);
      } else {
        const want = /<b>(\w+) pitch<\/b>/.exec(q.prompt)[1];
        q.choices.forEach((c) => {
          expect(g4.has(c), c).toBe(true);
          expect(byName[c].pitch === want, c).toBe(c === q.answer);
        });
      }
    });
    expect(new Set(qs.map((q) => q.answer))).toEqual(new Set([...g4, "definite pitch", "indefinite pitch"]));
  });
});

describe("instrument ranges", () => {
  // The Grade 5 additions stay out of range questions: the harp, piano,
  // marimba and celesta span almost any phrase, so none is ever a wrong
  // choice; tuned percussion ranges vary with the model; the piccolo and
  // celesta sound an octave from their part; and the cor anglais would have
  // to join the passage set, which Grade 4 shares and so must keep to its list.
  it("cover only instruments a Grade 4 passage can be written for", () => {
    const passage = new Set(terminology.PASSAGE_INSTRUMENTS.map((i) => i.name));
    Object.keys(data.SOUNDING_RANGES).forEach((name) => expect(passage.has(name), name).toBe(true));
  });
});
