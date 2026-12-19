import { describe, it, expect } from "vitest";
import data from "../src/content/data/instruments.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, notation: N, music: M } = globalThis.MTT;
const { INSTRUMENTS, FAMILY_EXTREMES } = data;
const byName = Object.fromEntries(INSTRUMENTS.map((i) => [i.name, i]));

const instOf = (q) => byName[/for the <b>([^<]+)<\/b>/.exec(q.prompt)[1]];
const kindOf = (q) => (/Which family/.test(q.prompt) ? "family" : /same family/.test(q.prompt) ? "relative" : "extreme");

describe("Grade 4 instrument questions", () => {
  const id = "terminology.instruments.passage";
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create("instruments-g4");
  const qs = Array.from({ length: 300 }, () => topic.questions.forObjective(id, r));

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
