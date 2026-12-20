import { describe as group, it, expect } from "vitest";
import describe from "../src/content/aural/describe.js";
import featuresGen from "../src/content/aural/generators/features.js";

const VALUES = featuresGen.DESCRIBE_VALUES;
const [LOUD, QUIET, CRESC, DIM, SUB_F, SUB_P] = VALUES.dynamics;
const read = (text, feature) => describe.interpret(text, VALUES[feature]);

group("describing the music - vocabulary", () => {
  it("has words for every answer a feature can have", () => {
    Object.values(VALUES).flat().forEach((label) => expect(describe.VOCABULARY[label], label).toBeDefined());
  });

  it("never gives one word to two answers of the same feature", () => {
    Object.entries(VALUES).forEach(([feature, labels]) => {
      const owner = new Map();
      labels.forEach((label) => describe.wordsOf(label).forEach((w) => {
        expect(owner.get(w), `${feature}: "${w}"`).toBeUndefined();
        owner.set(w, label);
      }));
    });
  });

  it("reads every answer's own label as that answer", () => {
    Object.values(VALUES).forEach((labels) => labels.forEach((label) => {
      expect(describe.interpret(label, labels)).toMatchObject({ status: "ok", value: label });
    }));
  });
});

group("describing the music - reading words", () => {
  it.each([
    ["loud", "dynamics", LOUD], ["Quite softly", "dynamics", QUIET], ["it got louder", "dynamics", CRESC],
    ["loud at first, then fading away", "dynamics", DIM], ["p then cresc.", "dynamics", CRESC],
    ["quiet, then suddenly loud", "dynamics", SUB_F], ["subito p", "dynamics", SUB_P], ["it suddenly got softer", "dynamics", SUB_P],
    ["smoothly joined notes", "articulation", "Smooth (legato)"], ["short and spiky", "articulation", "Detached (staccato)"],
    ["it slows down at the end", "tempo", "Getting slower"], ["it didn't change", "tempo", "Staying the same"],
    ["steady, then speeding up", "tempo", "Getting faster"], ["MINOR", "tonality", "Minor"],
    ["a sort of military march", "character", "march-like"], ["lyrical and tender", "character", "songful"],
    ["20th-century", "style", "Twentieth century"], ["modern", "style", "Twentieth century"],
    ["homophonic: a tune with chords", "texture", "A melody with chordal accompaniment"],
    ["counterpoint", "texture", "Two independent moving lines"],
    ["A B A", "structure", "ABA (ternary)"], ["AB A", "structure", "ABA (ternary)"], ["a p", "dynamics", QUIET],
    ["a march", "character", "march-like"], ["a-a-b-a", "structure", "AABA (song form)"], ["binary form", "structure", "AB (binary)"],
  ])("reads %j as the %s answer %s", (text, feature, value) => {
    expect(read(text, feature)).toMatchObject({ status: "ok", value });
  });

  it("asks which, when two answers are named and neither is the more specific", () => {
    expect(read("loud and quiet", "dynamics")).toMatchObject({ status: "unclear", reason: "ambiguous", value: null, heard: [LOUD, QUIET] });
    expect(read("f p", "dynamics").reason).toBe("ambiguous");
    expect(read("major or minor", "tonality").status).toBe("unclear");
  });

  it("asks what the music did, rather than what it did not", () => {
    expect(read("not loud", "dynamics")).toMatchObject({ status: "unclear", reason: "negated", value: null });
    expect(read("not loud but quiet", "dynamics").reason).toBe("negated");
    expect(read("it isn't fast", "tempo").status).toBe("unclear");
  });

  it("says when it does not know the words, or nothing was written", () => {
    expect(read("purple", "dynamics").status).toBe("unknown");
    expect(read("   ", "dynamics").status).toBe("empty");
  });
});

group("describing the music - marking", () => {
  const spec = (open, require) => ({
    open, require,
    categories: [
      { id: "dynamics", label: "Dynamics", values: VALUES.dynamics, answer: LOUD },
      { id: "tonality", label: "Tonality", values: VALUES.tonality, answer: "Minor" },
      { id: "texture", label: "Texture", values: VALUES.texture, answer: VALUES.texture[0] },
      { id: "articulation", label: "Articulation", values: VALUES.articulation, answer: VALUES.articulation[0] },
    ],
  });

  it("gives partial credit by category when every feature is asked for", () => {
    const m = describe.mark(spec(false, 4), { dynamics: LOUD, tonality: "Major", texture: VALUES.texture[0] });
    expect(m).toMatchObject({ right: 2, described: 3, out: 4, credit: 0.5 });
    expect(m.categories.map((c) => c.right)).toEqual([true, false, true, false]);
    expect(describe.summary(m)).toBe(`Dynamics: ${LOUD}; Tonality: Major; Texture: ${VALUES.texture[0]}`);
  });

  it("counts an open description out of what was required or described, whichever is more", () => {
    expect(describe.mark(spec(true, 3), { dynamics: LOUD, tonality: "Minor", texture: VALUES.texture[0] }).credit).toBe(1);
    expect(describe.mark(spec(true, 3), { dynamics: LOUD, tonality: "Minor" }).credit).toBeCloseTo(2 / 3);
    expect(describe.mark(spec(true, 3), { dynamics: LOUD, tonality: "Major", texture: VALUES.texture[0], articulation: VALUES.articulation[1] }).credit).toBe(0.5);
    expect(describe.mark(spec(true, 3), {}).credit).toBe(0);
  });
});
