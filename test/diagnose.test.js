import { describe, it, expect } from "vitest";

const { diagnose } = globalThis.MTT;

describe("diagnose - diagnostic feedback", () => {
  it("explains a same-number, wrong-quality interval mistake", () => {
    const q = { answer: "major 6th", meta: { type: "interval", number: 6, quality: "major" } };
    const fb = diagnose.feedback(q, "minor 6th");
    expect(fb).toMatch(/quality/i);
    expect(fb).toMatch(/major 6th/);
  });

  it("explains a wrong-number, right-quality interval mistake", () => {
    const q = { answer: "major 6th", meta: { type: "interval", number: 6, quality: "major" } };
    const fb = diagnose.feedback(q, "major 3rd");
    expect(fb).toMatch(/number|size/i);
  });

  it("explains a key-signature sharp/flat direction confusion", () => {
    const q = { answer: "2 sharps", meta: { type: "keysig" } };
    const fb = diagnose.feedback(q, "2 flats");
    expect(fb).toMatch(/direction|circle of fifths/i);
  });

  it("gives inversion guidance for the bass note", () => {
    const q = { answer: "first inversion", meta: { type: "inversion" } };
    expect(diagnose.feedback(q, "root position")).toMatch(/bass/i);
  });

  it("returns null when nothing specific can be inferred", () => {
    expect(diagnose.feedback({ answer: "x" }, "y")).toBeNull();
    expect(diagnose.feedback({ answer: "x", meta: { type: "interval", number: 6, quality: "major" } }, "x")).toBeNull();
  });

  it("parses interval names including octave/unison", () => {
    expect(diagnose.parseIntervalName("octave")).toEqual({ quality: "perfect", number: 8 });
    expect(diagnose.parseIntervalName("minor 6th")).toEqual({ quality: "minor", number: 6 });
  });
});

describe("diagnose - musically precise wording", () => {
  const iv = (answer) => ({ answer, meta: { type: "interval" } });

  it("gives the actual semitone gap between two qualities of the same number", () => {
    expect(diagnose.feedback(iv("augmented 5th"), "diminished 5th")).toMatch(/differ by 2 semitones/);
    expect(diagnose.feedback(iv("major 6th"), "minor 6th")).toMatch(/differ by a semitone/);
  });

  it("calls an augmented 4th vs diminished 5th the same sound spelled differently", () => {
    const fb = diagnose.feedback(iv("augmented 4th"), "diminished 5th");
    expect(fb).toMatch(/same sound/i);
    expect(fb).toMatch(/6 semitones/);
  });

  it("uses 'an' before vowel-initial interval names", () => {
    const fb = diagnose.feedback(iv("augmented 4th"), "major 4th");
    expect(fb).toMatch(/an <b>augmented 4th<\/b>/);
    expect(fb).not.toMatch(/\ba <b>augmented/);
  });

  it("only says 'right number' for a key signature when the count matches", () => {
    const keysig = (answer) => ({ answer, meta: { type: "keysig" } });
    expect(diagnose.feedback(keysig("3 flats"), "2 sharps")).not.toMatch(/right number/);
    expect(diagnose.feedback(keysig("3 flats"), "2 sharps")).toMatch(/<b>3<\/b>/);
    expect(diagnose.feedback(keysig("2 flats"), "2 sharps")).toMatch(/right number/);
  });
});
