import { describe, it, expect } from "vitest";
import { families } from "./choice-checks.js";

const { diagnose, content, rng } = globalThis.MTT;

const ids = (q, picked) => (diagnose.diagnose(q, picked) || { ids: [] }).ids;

describe("diagnose - one case per misconception", () => {
  // [misconception, question, an answer it explains, a wrong answer it does not]
  const CASES = [
    ["interval-quality", { answer: "major 6th", meta: { type: "interval" } }, "minor 6th", "major 3rd"],
    ["interval-enharmonic", { answer: "augmented 4th", meta: { type: "interval" } }, "diminished 5th", "perfect 4th"],
    ["interval-letter-count", { answer: "major 6th", meta: { type: "interval" } }, "major 3rd", "minor 6th"],
    ["interval-exclusive-count", { answer: "3rd", meta: { type: "intervalNumber", number: 3, semitones: 4 } }, "2nd", "6th"],
    ["interval-semitone-count", { answer: "3rd", meta: { type: "intervalNumber", number: 3, semitones: 4 } }, "4th", "2nd"],
    ["keysig-direction", { answer: "2 sharps", meta: { type: "keysig" } }, "2 flats", "3 sharps"],
    ["keysig-count", { answer: "3 sharps", meta: { type: "keysig" } }, "2 sharps", "5 sharps"],
    ["relative-parallel", { answer: "none", meta: { type: "keysig", key: "A", mode: "minor" } }, "3 sharps", "1 sharp"],
    ["relative-parallel", { answer: "A minor", meta: { type: "keyRead", key: "A", mode: "minor" } }, "C minor", "E minor"],
    ["keysig-last-accidental", { answer: "B♭ major", meta: { type: "keyRead", key: "Bb", mode: "major" } }, "E♭ major", "F major"],
    ["keysig-last-accidental", { answer: "D major", meta: { type: "keyRead", key: "D", mode: "major" } }, "C♯ major", "A major"],
    ["timesig-top-bottom", { answer: "3", meta: { type: "timesig", sig: "3/4", ask: "beats" } }, "4", "2"],
    ["timesig-top-bottom", { answer: "crotchet", meta: { type: "timesig", sig: "2/4", ask: "unit" } }, "minim", "quaver"],
    ["compound-grouping", { answer: "compound duple", meta: { type: "metre", sig: "6/8" } }, "simple duple", "compound triple"],
    ["compound-top-number", { answer: "simple triple", meta: { type: "metre", sig: "3/4" } }, "compound triple", "simple duple"],
    ["value-halving", { answer: "4", meta: { type: "noteValue", ask: "count", n: 4, big: "minim", small: "quavers" } }, "8", "3"],
    ["value-halving", { answer: "minim", meta: { type: "noteValue", ask: "long" } }, "crotchet", "quaver"],
    ["dot-ignored", { answer: "6", meta: { type: "dotted", ask: "count", plain: 4 } }, "4", "12"],
    ["dot-ignored", { answer: "dotted minim", meta: { type: "dotted", ask: "name", base: "minim", plain: 4 } }, "minim", "dotted crotchet"],
    ["dot-doubles", { answer: "6", meta: { type: "dotted", ask: "count", plain: 4 } }, "8", "4"],
    ["double-dot-one-dot", { answer: "7", meta: { type: "doubleDotted", plain: 4 } }, "6", "8"],
    ["double-dot-halves", { answer: "7", meta: { type: "doubleDotted", plain: 4 } }, "8", "6"],
    ["accidental-ignored", { answer: "G", meta: { type: "enharmonic", from: "F𝄪" } }, "F", "F♯"],
    ["double-accidental-single", { answer: "G", meta: { type: "enharmonic", from: "F𝄪" } }, "F♯", "F"],
    ["clef-anchor", { answer: "C", meta: { type: "clefRead", clef: "treble", letter: "C", octave: 5, otherClefs: ["bass"] } }, "E", "D"],
    ["clef-anchor", { answer: "C", meta: { type: "clefRead", clef: "alto", letter: "C", octave: 4, otherClefs: ["treble", "bass"] } }, "B", "G"],
    ["transposer-direction", { answer: "D", meta: { type: "transposer", instrument: "B♭ clarinet", concert: "C", number: 2, quality: "major" } }, "B♭", "E"],
    ["root-vs-bass", { answer: "I, second inversion", meta: { type: "chordId", numeral: "I", inversion: 2, bassNumeral: "V" } }, "V", "IV"],
    ["inversion-bass", { answer: "I, second inversion", meta: { type: "chordId", numeral: "I", inversion: 2, bassNumeral: "V" } }, "I", "ii"],
    ["cadence-identity", { answer: "perfect", meta: { type: "cadence" } }, "plagal", "Picardy"],
    ["modulation-destination", { answer: "G major", meta: { type: "modulation", form: "accidental", accidental: "F♯", raised: true } }, "F major", "nonsense"],
    ["dominant-subdominant", { answer: "G major", meta: { type: "modulation", form: "relation", dominant: "G major", subdominant: "F major" } }, "F major", "A minor"],
  ];

  it("covers every misconception in the catalogue", () => {
    expect(new Set(CASES.map(([id]) => id))).toEqual(new Set(Object.keys(diagnose.MISCONCEPTIONS)));
  });

  it.each(CASES.map((c) => [`${c[0]}: ${c[2]} for ${c[1].answer}`, ...c]))("%s", (_, id, q, explained, other) => {
    expect(ids(q, explained)).toContain(id);
    expect(ids(q, other)).not.toContain(id);
  });

  it("never diagnoses the right answer", () => {
    CASES.forEach(([, q]) => expect(diagnose.diagnose(q, q.answer)).toBeNull());
  });
});

describe("diagnose - wording", () => {
  it("returns null when nothing specific can be inferred", () => {
    expect(diagnose.diagnose({ answer: "x" }, "y")).toBeNull();
    expect(diagnose.feedback({ answer: "x", meta: { type: "interval" } }, "y")).toBeNull();
  });

  it("gives the actual semitone gap between two qualities of the same number", () => {
    const iv = (answer) => ({ answer, meta: { type: "interval" } });
    expect(diagnose.feedback(iv("augmented 5th"), "diminished 5th")).toMatch(/differ by 2 semitones/);
    expect(diagnose.feedback(iv("major 6th"), "minor 6th")).toMatch(/differ by a semitone/);
    expect(diagnose.feedback(iv("augmented 4th"), "diminished 5th")).toMatch(/6 semitones/);
  });

  it("uses 'an' before vowel-initial interval names", () => {
    const fb = diagnose.feedback({ answer: "augmented 4th", meta: { type: "interval" } }, "perfect 4th");
    expect(fb).toMatch(/an <b>augmented 4th<\/b>/);
    expect(fb).not.toMatch(/\ba <b>augmented/);
  });

  it("only says the count was right when it was", () => {
    const keysig = (answer) => ({ answer, meta: { type: "keysig" } });
    expect(diagnose.feedback(keysig("3 flats"), "2 sharps")).not.toMatch(/counted correctly/);
    expect(diagnose.feedback(keysig("3 flats"), "2 sharps")).toMatch(/<b>3<\/b>/);
    expect(diagnose.feedback(keysig("2 flats"), "2 sharps")).toMatch(/counted correctly/);
  });

  it("offers every slip, hedged, when more than one fits the answer", () => {
    // D minor (1 flat) answered with D major's 2 sharps: parallel major, or the wrong way round the circle.
    const d = diagnose.diagnose({ answer: "1 flat", meta: { type: "keysig", key: "D", mode: "minor" } }, "2 sharps");
    expect(d.ids).toEqual(["relative-parallel", "keysig-direction"]);
    expect(d.html).toMatch(/^This answer could come from more than one slip/);
    expect(d.html.match(/<li>You may have/g)).toHaveLength(2);
  });

  it("drops a tag whose misconception does not produce the picked answer", () => {
    const q = { answer: "3", meta: { type: "timesig", sig: "3/4", ask: "beats", distractors: { 2: "timesig-top-bottom" } } };
    expect(diagnose.diagnose(q, "2")).toBeNull();
  });

  it("parses interval names including octave/unison", () => {
    expect(diagnose.parseIntervalName("octave")).toEqual({ quality: "perfect", number: 8 });
    expect(diagnose.parseIntervalName("minor 6th")).toEqual({ quality: "minor", number: 6 });
  });
});

describe("diagnose - repeated slips", () => {
  const log = [
    { id: "dot-ignored", objectiveId: "rhythm.note-values.g2" },
    { id: "clef-anchor", objectiveId: "notation.note.read" },
    { id: "dot-ignored", objectiveId: "rhythm.note-values.double-dotted" },
    { id: "unknown-id", objectiveId: "x" },
    { id: "unknown-id", objectiveId: "x" },
  ];

  it("lists only known misconceptions seen at least twice, with the newest objective", () => {
    const p = diagnose.patterns(log);
    expect(p.map((x) => [x.id, x.count, x.objectiveId])).toEqual([["dot-ignored", 2, "rhythm.note-values.g2"]]);
    expect(p[0].label).toBe(diagnose.MISCONCEPTIONS["dot-ignored"].label);
  });

  it("adds the general rule once a slip repeats", () => {
    expect(diagnose.repeatNote("dot-ignored", 1)).toBeNull();
    expect(diagnose.repeatNote("dot-ignored", 3)).toMatch(/3 times/);
    expect(diagnose.repeatNote("dot-ignored", 3)).toContain(diagnose.MISCONCEPTIONS["dot-ignored"].rule);
  });
});

describe("diagnose - against the generated corpus", () => {
  const SAMPLES = 300;
  const written = families(content.grades);
  const objectiveIds = written.map((f) => f.id);
  const reached = new Set();
  const results = written.map((f) => {
    const r = rng.create("diagnose-" + f.id);
    return [f.id, Array.from({ length: SAMPLES }, () => f.topic.questions.forObjective(f.id, r))];
  });

  it.each(results)("%s: tags only wrong choices that their misconception explains", (id, questions) => {
    questions.forEach((q) => {
      const tags = (q.meta && q.meta.distractors) || {};
      Object.entries(tags).forEach(([choice, tag]) => {
        expect(q.choices, `${id}: tagged ${choice}`).toContain(choice);
        expect(choice).not.toBe(q.answer);
        expect(ids(q, choice), `${id}: ${choice} for ${q.answer}`).toContain(tag);
      });
      (q.choices || []).filter((c) => c !== q.answer).forEach((c) => {
        const d = diagnose.diagnose(q, c);
        if (!d) return;
        d.ids.forEach((x) => reached.add(x));
        expect(d.html, `${id}: ${c}`).toMatch(/^(You may|This answer could come from more than one slip)/);
        expect(d.html).not.toMatch(/undefined|NaN|null/);
        objectiveIds.forEach((o) => expect(d.html).not.toContain(o));
      });
    });
  });

  it("reaches every misconception from real questions", () => {
    expect([...Object.keys(diagnose.MISCONCEPTIONS)].filter((x) => !reached.has(x))).toEqual([]);
  });

  it("never names an objective id in a label or rule", () => {
    Object.values(diagnose.MISCONCEPTIONS).forEach((m) => {
      objectiveIds.forEach((o) => {
        expect(m.label).not.toContain(o);
        expect(m.rule).not.toContain(o);
      });
    });
  });
});
