import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import excerpts from "../src/content/aural/excerpts.js";
import extractGen from "../src/content/generators/extract.js";
import realExtracts from "../src/content/generators/extract-real.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, music: M, curriculum } = globalThis.MTT;
const SCOPE = curriculum.WRITTEN_SCOPE;
const SETS = 150;
const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;
const byId = new Map(excerpts.matching("metre").map((ex) => [ex.id, ex]));

const drawn = new Map();
function setsOf(grade) {
  if (!drawn.has(grade)) {
    const r = rng.create(`real-extract-${grade}`);
    drawn.set(grade, Array.from({ length: SETS }, () => extractGen.extractQuestion(r, grade)));
  }
  return drawn.get(grade);
}
const realSets = (grade) => setsOf(grade).filter((q) => q.meta.excerpt);

const head = (c) => (Array.isArray(c) ? c[0] : c);

// A stave's notes as struck notes, [onset in corpus ticks, MIDI number], tied
// continuations joined to the note they continue.
function struck(staves) {
  const notes = staves.flatMap((s) => s.notes);
  const out = [];
  let at = 0;
  let tied = false;
  notes.forEach((c) => {
    const n = head(c);
    if (!n.rest && !tied) out.push([at, M.spelledToMidi(n)]);
    tied = !!n.tieToNext;
    at += RM.valueTicks(n.duration, n.dots) / TICK;
  });
  return out;
}

// The excerpt's voice over the first eight bars, the lowest note of each
// onset, as [onset, MIDI number].
function source(ex, voice) {
  const end = realExtracts.BARS * RM.metre(ex.metre).bar / TICK;
  const lowest = new Map();
  excerpts.events(ex).filter((e) => e.voice === voice).forEach((e) => {
    const at = Math.round(e.at * excerpts.TPQ);
    if (at < end && (!lowest.has(at) || e.notes[0] < lowest.get(at))) lowest.set(at, e.notes[0]);
  });
  return [...lowest].sort((a, b) => a[0] - b[0]);
}

describe.each([1, 2, 3, 4, 5])("Grade %i real extracts", (grade) => {
  const sets = realSets(grade);

  it("make up a share of the grade's sets, from more than one excerpt", () => {
    expect(sets.length).toBeGreaterThan(SETS * (grade < 4 ? 0.4 : 0.1));
    expect(new Set(sets.map((q) => q.meta.excerpt)).size).toBeGreaterThan(3);
  });

  it("print the excerpt's own rhythm and intervals, moved to a key of the grade", () => {
    sets.forEach((q) => {
      const ex = byId.get(q.meta.excerpt);
      const systems = staffSpecsIn(q.prompt);
      const lines = q.meta.kind === "piano" ? [["melody", 0], ["bass", 1]] : [["melody", 0]];
      expect(ex.metre).toBe(systems[0].timeSignature || systems[0].staves[0].timeSignature);
      expect(SCOPE[grade][q.meta.mode === "minor" ? "minorKeys" : "majorKeys"]).toContain(q.meta.key);
      lines.forEach(([voice, k]) => {
        const printed = struck(systems.map((sys) => (sys.staves ? sys.staves[k] : sys)));
        const heard = source(ex, voice);
        expect(printed.map(([at]) => at), q.meta.excerpt).toEqual(heard.map(([at]) => at));
        const shift = printed[0][1] - heard[0][1];
        expect(printed.map(([, p]) => p - shift), `${q.meta.excerpt} ${voice}`).toEqual(heard.map(([, p]) => p));
      });
    });
  });

  it("say the music is real, and credit it only once the set is finished", () => {
    sets.forEach((q) => {
      const ex = byId.get(q.meta.excerpt);
      expect(q.prompt).toContain("real piece");
      expect(q.a11yText).toContain("real piece");
      expect(q.explanation).toContain(`${ex.composer} (${ex.lifespan}): ${ex.work}.`);
      expect(q.explanation).toContain("From the <a href=");
      if (ex.provenance.analysis) expect(q.explanation).toContain("When in Rome");
      [q.prompt, ...q.extract.parts.flatMap((p) => [p.prompt, p.explanation])].forEach((text) => {
        expect(text).not.toContain(ex.composer);
        expect(text).not.toContain("excerpt-credit");
        expect(text).not.toContain("transposed to");
      });
    });
  });

  it("ask nothing that reads the phrase engine's plan", () => {
    sets.forEach((q) => q.extract.parts.forEach((p) => expect(["phrase", "cadence", "halves"]).not.toContain(p.kind)));
  });
});

// The fewest excerpts each grade must be able to print, so that a change to
// the corpus or the eligibility rules cannot quietly empty a pool.
const FEWEST = [[1, "melody", 15], [2, "melody", 20], [3, "melody", 24], [4, "melody", 24], [5, "piano", 6]];

describe("real extracts", () => {
  it.each(FEWEST)("have a Grade %i %s pool of at least %i that print", (grade, kind, fewest) => {
    const r = rng.create(`real-pool-${grade}`);
    const printed = new Set(Array.from({ length: 600 }, () => realExtracts.build(r, grade, kind)).filter(Boolean).map((b) => b.excerpt.id));
    expect(realExtracts.candidates(grade, kind).length).toBeGreaterThanOrEqual(fewest);
    expect(printed.size).toBeGreaterThanOrEqual(fewest);
  });

  it("leave a composed set without a credit or a claim to be real", () => {
    const composed = setsOf(3).filter((q) => !q.meta.excerpt);
    expect(composed.length).toBeGreaterThan(0);
    composed.forEach((q) => {
      expect(q.explanation).toBeUndefined();
      expect(q.prompt).not.toContain("real piece");
    });
  });

  it("print only melody and piano extracts, never a named instrument's passage", () => {
    [4, 5].forEach((grade) => realSets(grade).forEach((q) => expect(q.meta.kind).not.toBe("passage")));
  });

  it("are built the same from the same seed", () => {
    const run = () => {
      const r = rng.create("real-extract-repeat");
      return Array.from({ length: 30 }, () => extractGen.extractQuestion(r, 3)).map((q) => q.prompt + JSON.stringify(q.extract.parts));
    };
    expect(run()).toEqual(run());
  });

  it("are left out at a grade that lacks an excerpt's metre or note values", () => {
    [1, 2, 3, 4, 5].forEach((grade) => ["melody", "piano"].forEach((kind) => realExtracts.candidates(grade, kind).forEach((c) => {
      expect(SCOPE[grade].timeSignatures).toContain(c.ex.metre);
      c.bars.flat(2).forEach((e) => expect(SCOPE[grade][e.rest ? "rests" : "noteValues"]).toContain(RM.valueName(e)));
    })));
  });
});
