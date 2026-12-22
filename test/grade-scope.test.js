import { describe, expect, it } from "vitest";
import { families, isOwnForm } from "./choice-checks.js";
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
// cannot pass by finding nothing to check. (Questions in an exam form have
// their own check, in exam-question-types.test.js.) Every objective is checked against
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


// Drills weighted toward what their grade adds, and the dimension they draw.
const WEIGHTED = [
  ["keys.signature.major.g2", "keys"],
  ["keys.signature.minor.g2", "keys"],
  ["keys.signature.major.g3", "keys"],
  ["keys.signature.minor.g3", "keys"],
  ["keys.signature.g4", "keys"],
  ["keys.identify.g5", "keys"],
  ["keys.signature.construct.g3", "keys"],
  ["keys.signature.construct.g4", "keys"],
  ["keys.signature.construct.g5", "keys"],
  ["keys.scale-degree.names", "keys"],
  ["keys.scale.construct.harmonic-minor.g2", "keys"],
  ["keys.scale.construct.minor.g3", "keys"],
  ["keys.minor-scale.melodic-descending", "keys"],
  ["keys.minor-scale.forms", "keys"],
  ["intervals.number.g2", "keys"],
  ["intervals.number.construct.g2", "keys"],
  ["keys.scale.check.g2", "keys"],
  ["keys.scale.check.g3", "keys"],
  ["keys.scale.check.g4", "keys"],
  ["keys.scale.check.g5", "keys"],
  ["rhythm.note-values.demisemiquaver", "values"],
  ["rhythm.note-values.breve", "values"],
  ["intervals.quality.identify.g3", "keys"],
  ["intervals.quality.construct.g3", "keys"],
  ["harmony.primary-triads.function", "keys"],
  ["harmony.chord.function-inversion", "keys"],
  ["keys.degree-number.g2", "keys"],
  ["keys.degree-number.g3", "keys"],
  ["harmony.tonic-triad.identify.g2", "keys"],
  ["harmony.tonic-triad.construct.g2", "keys"],
  ["harmony.tonic-triad.identify.g3", "keys"],
  ["harmony.tonic-triad.construct.g3", "keys"],
  ["harmony.primary-triads.construct", "keys"],
  ["harmony.chord.construct-inversion", "keys"],
  ["notation.rewrite.same-pitch.g2", "keys"],
  ["notation.rewrite.octave.g3", "keys"],
  ["rhythm.upbeat.barlines.g3", "timeSignatures"],
  ["rhythm.upbeat.complete.g3", "timeSignatures"],
  ["notation.rewrite.clef.g4", "keys"],
  ["notation.rewrite.clef.g5", "keys"],
  ["rhythm.beaming.g5", "timeSignatures"],
  ["rhythm.time-signature.simple.g2", "timeSignatures"],
  ["rhythm.metre.simple-compound", "timeSignatures"],
  ["rhythm.metre.simple-compound.g4", "timeSignatures"],
  ["intervals.quality.identify.g4", "intervals"],
  ["intervals.quality.construct.g4", "intervals"],
  ["intervals.quality.g5", "intervals"],
  ["intervals.inversion", "intervals"],
  ["intervals.compound", "intervals"],
  ["intervals.construct.g5", "intervals"],
  ["rhythm.note-values.g2", "values"],
];

const ONLY_ADDED = "set only in what the grade adds, as its title says; the earlier grades' drills cover the rest";
const RHYTHM_CARRIER = "the metre is the setting the grade's new value or tuplet is written in, not what is asked";
const MELODY_CARRIER = "the melody keeps to crotchet-beat simple time so that its pitches are the only thing asked";
const KEY_OF_INTERVAL = "the key follows from the interval drawn: an augmented 2nd, say, needs a harmonic minor key";
const CADENCE = "cadences are set only in the scope's cadence keys, C, G, D and F major, none of them new at Grade 5";
const EXTRACT = "an extract revises the whole grade, as the paper's music-in-context section does";
// Drills that sample a dimension their grade adds to without leaning toward
// the additions, by dimension, with the reason.
const EXEMPT = {
  "keys.relative.g2": { keys: "every pair joins a major key to a minor one, and Grade 2 adds every minor key" },
  "rhythm.barlines.g2": { timeSignatures: ONLY_ADDED },
  "rhythm.barlines.g3": { timeSignatures: ONLY_ADDED },
  "rhythm.barlines.g4": { timeSignatures: ONLY_ADDED },
  "rhythm.barlines.g5": { timeSignatures: ONLY_ADDED },
  "rhythm.beaming.g3": { timeSignatures: ONLY_ADDED },
  "rhythm.beaming.g4": {
    timeSignatures: "6/16, 9/16 and 12/16 are the only metres Grade 4 adds whose beaming is settled, so it beams only those",
  },
  "rhythm.metre.irregular": { timeSignatures: ONLY_ADDED },
  "rhythm.tuplet.construct.triplet": { timeSignatures: RHYTHM_CARRIER },
  "rhythm.tuplet.construct.duplet": { timeSignatures: RHYTHM_CARRIER },
  "rhythm.tuplet.construct.irregular": { timeSignatures: RHYTHM_CARRIER },
  "rhythm.note-values.construct.g3": { timeSignatures: RHYTHM_CARRIER },
  "rhythm.note-values.construct.g4": { timeSignatures: RHYTHM_CARRIER },
  "notation.rewrite.same-pitch.g2": { timeSignatures: MELODY_CARRIER },
  "notation.rewrite.octave.g3": { timeSignatures: MELODY_CARRIER },
  "notation.rewrite.clef.g4": { timeSignatures: MELODY_CARRIER },
  "notation.rewrite.clef.g5": { timeSignatures: MELODY_CARRIER },
  "notation.transpose.melody": { timeSignatures: MELODY_CARRIER },
  "intervals.quality.identify.g4": { keys: KEY_OF_INTERVAL },
  "intervals.quality.construct.g4": { keys: KEY_OF_INTERVAL },
  "terminology.ornaments.sign": { keys: "the key only sets the notes an ornament borrows, and the drill covers every Grade 5 key evenly" },
  "harmony.cadence.identify": { keys: CADENCE },
  "harmony.cadence.choose-chords": { keys: CADENCE },
  "analysis.extract.g2": { keys: EXTRACT },
  "analysis.extract.g3": { keys: EXTRACT },
  "analysis.extract.g4": { keys: EXTRACT },
  "analysis.extract.g5": { keys: EXTRACT },
};

describe("Grades 1-5 written questions keep to their grade's scope", () => {
  it.each(written.map((family) => [family.id, family]))("%s", (id, family) => {
    const scope = WRITTEN_SCOPE[family.grade];
    const allowed = Object.fromEntries(Object.entries(FACTS).map(([fact, f]) => [fact, new Set(f.allowed(scope))]));
    sample(family).forEach((q) => {
      const named = namedValues(q);
      Object.entries(named).forEach(([fact, values]) => values.forEach((value) => {
        if (!allowed[fact].has(value)) expect.fail(`${id} names ${fact} "${value}", outside Grade ${family.grade}`);
      }));
      if (isOwnForm(q)) (USES[id] || []).forEach((fact) => expect(named[fact].length, `${id} names no ${fact}`).toBeGreaterThan(0));
    });
  });

  it("declares only real objectives and facts", () => {
    Object.entries(USES).forEach(([id, facts]) => {
      expect(byId.has(id), id).toBe(true);
      facts.forEach((fact) => expect(FACTS, fact).toHaveProperty(fact));
    });
  });
});

// The value a question is built on, as the scope table spells it, and the
// values of that dimension a scope holds.
const DRAW = {
  keys: (q) => { const k = keyOf(q); return k && `${k.key} ${k.mode}`; },
  timeSignatures: metreOf,
  intervals: (q) => q.meta && FACTS.intervals.meta(q.meta)[0],
  values: (q) => q.meta && q.meta.value,
};
const IN_SCOPE = {
  keys: FACTS.keys.allowed,
  timeSignatures: FACTS.timeSignatures.allowed,
  intervals: FACTS.intervals.allowed,
  values: (scope) => [...scope.noteValues, ...scope.rests],
};
const drawsOf = (family, dimension) => sample(family).map(DRAW[dimension]).filter(Boolean);
const isWeighted = (id, dimension) => WEIGHTED.some(([w, d]) => w === id && d === dimension);

describe("drills mostly ask what their grade adds", () => {
  it.each(WEIGHTED)("%s draws its %s mostly from the grade's additions", (id, dimension) => {
    const family = byId.get(id);
    const added = new Set(IN_SCOPE[dimension](WRITTEN_SCOPE[family.grade].added));
    const draws = drawsOf(family, dimension);
    const share = draws.filter((value) => added.has(value)).length / draws.length;
    expect(share, `${id}: ${Math.round(share * 100)}% from Grade ${family.grade}'s additions`).toBeGreaterThanOrEqual(MIN_ADDED_SHARE);
  });

  // A grade that adds every value it draws on (Grade 1, or Grade 3's named
  // intervals) has nothing earlier to revise.
  it.each(written.map((family) => [family.id, family]))("%s is weighted or exempt wherever its grade adds", (id, family) => {
    const scope = WRITTEN_SCOPE[family.grade];
    Object.keys(DRAW).forEach((dimension) => {
      if (!drawsOf(family, dimension).length) return;
      if (IN_SCOPE[dimension](scope.added).length === IN_SCOPE[dimension](scope).length) return;
      const exemption = EXEMPT[id] && EXEMPT[id][dimension];
      expect(isWeighted(id, dimension) !== !!exemption, `${id} ${dimension}: weighted or exempt, not both or neither`).toBe(true);
    });
  });

  it("names only real drills and dimensions", () => {
    WEIGHTED.forEach(([id, dimension]) => { expect(byId.has(id), id).toBe(true); expect(DRAW, dimension).toHaveProperty(dimension); });
    Object.entries(EXEMPT).forEach(([id, reasons]) => {
      expect(byId.has(id), id).toBe(true);
      Object.keys(reasons).forEach((dimension) => expect(DRAW, dimension).toHaveProperty(dimension));
    });
  });
});

describe("rhythm calculations stay at the paper's scale", () => {
  const rhythm = written.filter((family) => family.id.startsWith("rhythm.") && family.taskKind !== "construct");
  it.each(rhythm.map((family) => [family.id, family]))(`%s counts no further than ${MAX_COUNT}`, (id, family) => {
    sample(family).forEach((q) => q.choices.filter((c) => /^\d+$/.test(c))
      .forEach((c) => expect(Number(c), `${id}: "${c}"`).toBeLessThanOrEqual(MAX_COUNT)));
  });
});
