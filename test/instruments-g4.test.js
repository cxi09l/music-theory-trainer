import { describe, it, expect } from "vitest";
import data from "../src/content/data/instruments.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, notation: N, music: M } = globalThis.MTT;
const { INSTRUMENTS, FAMILY_EXTREMES } = data;
const byName = Object.fromEntries(INSTRUMENTS.map((i) => [i.name, i]));

describe("Grade 4 instrument questions", () => {
  const id = "terminology.instruments.passage";
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create("instruments-g4");
  const qs = Array.from({ length: 300 }, () => topic.questions.forObjective(id, r));

  it("asks about the passage's instrument and answers from its family", () => {
    qs.forEach((q) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const inst = byName[/for the <b>([^<]+)<\/b>/.exec(q.prompt)[1]];
      const [spec] = staffSpecsIn(q.prompt);
      expect(spec.clef).toBe(inst.clef);
      spec.notes.forEach((n) => expect(Math.abs(M.diatonic(n) - N.middleLine(inst.clef))).toBeLessThanOrEqual(3));
      if (/Which family/.test(q.prompt)) expect(q.answer).toBe(inst.family);
      else if (/same family/.test(q.prompt)) {
        expect(byName[q.answer].family).toBe(inst.family);
        expect(q.answer).not.toBe(inst.name);
        q.choices.filter((c) => c !== q.answer).forEach((c) => expect(byName[c].family).not.toBe(inst.family));
      } else {
        const end = /sounds <b>(highest|lowest)<\/b>/.exec(q.prompt)[1];
        expect(q.answer).toBe(FAMILY_EXTREMES[inst.family][end]);
        q.choices.forEach((c) => expect(byName[c].family).toBe(inst.family));
      }
    });
  });

  it("covers every kind of question and every family but percussion", () => {
    const kinds = new Set(qs.map((q) => (/Which family/.test(q.prompt) ? "family" : /same family/.test(q.prompt) ? "relative" : "extreme")));
    expect(kinds).toEqual(new Set(["family", "relative", "extreme"]));
    const fams = new Set(qs.map((q) => byName[/for the <b>([^<]+)<\/b>/.exec(q.prompt)[1]].family));
    expect(fams).toEqual(new Set(["strings", "woodwind", "brass"]));
  });

  it("names extremes that are members of their family", () => {
    Object.entries(FAMILY_EXTREMES).forEach(([family, e]) => {
      expect(byName[e.highest].family).toBe(family);
      expect(byName[e.lowest].family).toBe(family);
    });
  });
});
