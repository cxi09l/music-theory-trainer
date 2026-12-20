import { describe, it, expect } from "vitest";
import harmony from "../src/content/aural/generators/harmony.js";
import { pcOf } from "./choice-checks.js";
import { keyOf } from "./scope-checks.js";

const { content, rng, music: M, curriculum } = globalThis.MTT;
const VOCABULARY = curriculum.LISTENING.find((t) => t.id === "aural-harmony.cadential-progression.g8").params.chords;

const CADENCE_TYPES = ["perfect", "imperfect", "interrupted", "plagal"];

// "ii°b (supertonic, first inversion) - Va (dominant, root position) - ..."
// -> [{ roman, degree, seventh, position }, ...]
function parseProgression(label) {
  return label.split(" - ").map((part) => {
    const m = /^([IViv]+°?)(7?)([abc]) \(/.exec(part);
    expect(m, part).toBeTruthy();
    return { roman: m[1] + m[2], degree: M.romanDegree(m[1]), seventh: m[2] === "7", position: m[3] };
  });
}

const isDominant = (c) => c.degree === 5 && c.position === "a";
const isRoot = (c, degree) => c.degree === degree && !c.seventh && c.position === "a";

// The cadence the last two chords form, by the root-position definitions.
function cadenceFormed(chords) {
  const [x, y] = chords.slice(-2);
  if (isDominant(x) && isRoot(y, 1)) return "perfect";
  if (isDominant(x) && isRoot(y, 6)) return "interrupted";
  if (isRoot(x, 4) && isRoot(y, 1)) return "plagal";
  if (isRoot(y, 5)) return "imperfect";
  return null;
}

const bassPc = (key, mode, degree, inversion) => pcOf(M.triad(key, mode, degree, inversion)[0]);

function checkProgression(q, seen) {
  const { key, mode } = keyOf(q);
  const chords = parseProgression(q.answer);
  expect(chords).toHaveLength(3);
  seen.modes.add(mode);

  chords.forEach((c, i) => {
    seen.chords.add(`${["I", "II", "III", "IV", "V", "VI", "VII"][c.degree - 1]}${c.seventh ? "7" : ""}${c.position}`);
    if (c.degree !== 5) expect(c.roman).toBe(M.romanNumeral(key, mode, c.degree));
    if (mode === "minor" && c.degree === 2) expect(c.position, `${key} minor: ${q.answer}`).toBe("b");
    if (c.degree === 1 && c.position === "c") {
      const next = chords[i + 1];
      expect(next && isDominant(next), `Ic must resolve to V: ${q.answer}`).toBe(true);
      expect(bassPc(key, mode, 1, 2)).toBe(bassPc(key, mode, 5, 0));
    }
  });

  const type = cadenceFormed(chords);
  expect(type, q.answer).toBeTruthy();
  seen.types.add(type);
  const gloss = /<\/b> - ([^.]*)\./.exec(q.explanation)[1];
  expect(gloss, q.answer).toContain(`${type} cadence`);
  CADENCE_TYPES.filter((t) => t !== type).forEach((t) => expect(gloss, q.answer).not.toMatch(new RegExp(`\\b${t} cadence`)));
  expect(q.choices).toContain(q.answer);
  return type;
}

describe("Grade 8 cadential progressions", () => {
  const topic = content.auralGrades.find((ag) => ag.grade === 8).topics.find((t) => t.id === "g8-aural-chords");

  for (const [name, build] of [
    ["practice question", (r) => ({ chords: topic.questions(r) })],
    ["exam cadence and chords", (r) => harmony.g8CadenceAndChords(r)],
  ]) {
    it(`${name}: idiomatic positions, a true cadence gloss, both modes, exactly the spec vocabulary, and real music too`, () => {
      const r = rng.create(`g8-cadential-${name}`);
      const seen = { modes: new Set(), chords: new Set(), types: new Set() };
      const real = new Set();
      for (let i = 0; i < 300; i++) {
        const { cadence, chords } = build(r);
        const type = checkProgression(chords, seen);
        if (chords.meta.stimulus.source === "excerpt") real.add(chords.meta.stimulus.excerptId);
        if (cadence) expect(cadence.answer.toLowerCase()).toMatch(new RegExp(`^${type} cadence`));
      }
      expect([...seen.modes].sort()).toEqual(["major", "minor"]);
      expect([...seen.types].sort()).toEqual([...CADENCE_TYPES].sort());
      expect([...seen.chords].sort()).toEqual([...VOCABULARY].sort());
      expect(real.size).toBeGreaterThan(5);
    });
  }
});
