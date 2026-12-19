import { describe, expect, it } from "vitest";
import { families } from "./choice-checks.js";
import { FACTS, keyOf, metreOf, namedValues } from "./scope-checks.js";

const { content, rng, curriculum } = globalThis.MTT;
const { WRITTEN_SCOPE, ENRICHMENT_FAMILIES } = curriculum;

const SAMPLES = 150;
const MIN_ADDED_SHARE = 0.5;
// The largest count a rhythm calculation asks for or offers: a breve holds
// 16 quavers, and the written paper goes no further.
const MAX_COUNT = 16;

const written = content.grades.filter((group) => group.grade <= 5)
  .flatMap((group) => families([group]).map((family) => ({ ...family, grade: group.grade })))
  .filter((family) => !ENRICHMENT_FAMILIES.includes(family.id));
const byId = new Map(written.map((family) => [family.id, family]));

const samples = new Map();
function sample(family) {
  if (!samples.has(family.id)) {
    const r = rng.create(`grade-scope-${family.id}`);
    samples.set(family.id, Array.from({ length: SAMPLES }, () => family.topic.questions.forObjective(family.id, r)));
  }
  return samples.get(family.id);
}

// The facts an objective's every question must name, so that its scope check
// cannot pass by finding nothing to check. Every objective is checked against
// every fact it does name, declared here or not.
const USES = {
  "intervals.number.g1": ["intervalNumbers", "keys"],
  "intervals.number.g2": ["intervalNumbers", "keys"],
  "intervals.quality.identify.g3": ["intervals", "keys"],
  "intervals.quality.construct.g3": ["intervals", "keys"],
  "intervals.quality.identify.g4": ["intervals", "keys"],
  "intervals.quality.construct.g4": ["intervals", "keys"],
  "intervals.quality.g5": ["intervals"],
  "intervals.inversion": ["intervals"],
  "intervals.compound": ["intervals"],
  "intervals.construct.g5": ["intervals"],
  "keys.signature.g1": ["keys"],
  "keys.signature.major.g2": ["keys"],
  "keys.signature.minor.g2": ["keys"],
  "keys.signature.major.g3": ["keys"],
  "keys.signature.minor.g3": ["keys"],
  "keys.signature.g4": ["keys"],
  "keys.identify.g5": ["keys"],
  "keys.scale-degree.names": ["keys"],
  "rhythm.note-values.g1": ["noteValues"],
  "rhythm.note-values.g2": ["noteValues"],
  "rhythm.note-values.demisemiquaver": ["noteValues"],
  "rhythm.note-values.breve": ["noteValues"],
  "rhythm.note-values.double-dotted": ["noteValues"],
  "rhythm.time-signature.simple.g1": ["timeSignatures"],
  "rhythm.time-signature.simple.g2": ["timeSignatures"],
  "rhythm.metre.simple-compound": ["timeSignatures"],
  "rhythm.metre.simple-compound.g4": ["timeSignatures"],
  "rhythm.tuplet.triplet": ["tuplets"],
  "rhythm.tuplet.duplet": ["tuplets"],
  "harmony.primary-triads.function": ["keys"],
  "harmony.chord.function-inversion": ["chords", "inversions", "keys"],
  "harmony.cadence.identify": ["cadences", "cadenceKeys"],
  "harmony.cadence.choose-chords": ["chords", "cadenceKeys"],
  "notation.clefs.four": ["clefs"],
  "notation.transpose.instrument": ["transposingKeys"],
  "notation.transpose.melody": ["transposingKeys"],
};

// Facts an objective names outside its grade, left out of its check.
// Each entry fails once the objective keeps to that fact, so the list cannot
// go stale.
const KNOWN_GAPS = {
  "analysis.extract.g1": ["noteValues", "rests"],
  "analysis.extract.g2": ["noteValues", "rests", "keys"],
  "analysis.extract.g3": ["rests"],
  "analysis.extract.g4": ["rests"],
  "analysis.extract.g5": ["rests"],
};

// Drills weighted toward what their grade adds, and the fact they draw from.
const WEIGHTED = [
  ["keys.signature.major.g2", "keys"],
  ["keys.signature.major.g3", "keys"],
  ["keys.signature.minor.g3", "keys"],
  ["keys.signature.g4", "keys"],
  ["keys.identify.g5", "keys"],
  ["keys.scale-degree.names", "keys"],
  ["intervals.number.g2", "keys"],
  ["harmony.primary-triads.function", "keys"],
  ["harmony.chord.function-inversion", "keys"],
  ["rhythm.time-signature.simple.g2", "timeSignatures"],
  ["rhythm.metre.simple-compound", "timeSignatures"],
  ["rhythm.metre.simple-compound.g4", "timeSignatures"],
  ["intervals.quality.identify.g4", "intervals"],
  ["intervals.quality.construct.g4", "intervals"],
  ["intervals.quality.g5", "intervals"],
  ["intervals.inversion", "intervals"],
  ["intervals.compound", "intervals"],
  ["intervals.construct.g5", "intervals"],
];

describe("Grades 1-5 written questions keep to their grade's scope", () => {
  it.each(written.map((family) => [family.id, family]))("%s", (id, family) => {
    const scope = WRITTEN_SCOPE[family.grade];
    const allowed = Object.fromEntries(Object.entries(FACTS).map(([fact, f]) => [fact, new Set(f.allowed(scope))]));
    const gaps = KNOWN_GAPS[id] || [];
    const outside = new Set();
    sample(family).map(namedValues).forEach((named) => {
      Object.entries(named).forEach(([fact, values]) => values.forEach((value) => {
        if (allowed[fact].has(value)) return;
        outside.add(fact);
        if (!gaps.includes(fact)) expect.fail(`${id} names ${fact} "${value}", outside Grade ${family.grade}`);
      }));
      (USES[id] || []).forEach((fact) => expect(named[fact].length, `${id} names no ${fact}`).toBeGreaterThan(0));
    });
    gaps.forEach((fact) => expect(outside.has(fact), `${id} keeps its ${fact} in scope; drop it from KNOWN_GAPS`).toBe(true));
  });

  it("declares only real objectives and facts", () => {
    Object.entries({ ...USES, ...KNOWN_GAPS }).forEach(([id, facts]) => {
      expect(byId.has(id), id).toBe(true);
      facts.forEach((fact) => expect(FACTS, fact).toHaveProperty(fact));
    });
  });
});

// The value a question is built on, as the scope table spells it.
const DRAW = {
  keys: (q) => { const k = keyOf(q); return k && `${k.key} ${k.mode}`; },
  timeSignatures: metreOf,
  intervals: (q) => q.meta && FACTS.intervals.meta(q.meta)[0],
};

describe("drills mostly ask what their grade adds", () => {
  it.each(WEIGHTED)("%s draws its %s mostly from the grade's additions", (id, fact) => {
    const family = byId.get(id);
    const added = new Set(FACTS[fact].allowed(WRITTEN_SCOPE[family.grade].added));
    const draws = sample(family).map(DRAW[fact]).filter(Boolean);
    const share = draws.filter((value) => added.has(value)).length / draws.length;
    expect(share, `${id}: ${Math.round(share * 100)}% from Grade ${family.grade}'s additions`).toBeGreaterThanOrEqual(MIN_ADDED_SHARE);
  });
});

describe("rhythm calculations stay at the paper's scale", () => {
  const rhythm = written.filter((family) => family.id.startsWith("rhythm.") && family.taskKind !== "construct");
  it.each(rhythm.map((family) => [family.id, family]))(`%s counts no further than ${MAX_COUNT}`, (id, family) => {
    sample(family).forEach((q) => q.choices.filter((c) => /^\d+$/.test(c))
      .forEach((c) => expect(Number(c), `${id}: "${c}"`).toBeLessThanOrEqual(MAX_COUNT)));
  });
});
