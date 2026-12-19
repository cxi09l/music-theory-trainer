import { describe, it, expect } from "vitest";
import SC from "../src/staff-check.js";

const { music: M, notation: N } = globalThis.MTT;
const n = (text) => M.parseSpelled(text.slice(0, -1), Number(text.slice(-1)));
const events = (cols) => cols.map((notes) => ({ notes, duration: "q", dots: 0, rest: false, tie: false }));
const model = (extra) => Object.assign({ timeSignature: null, events: [], barlines: [], beams: [], tuplets: [], signature: [] }, extra);

describe("staff-check - key signatures", () => {
  const sig = M.keySignature("Eb", "major");
  const target = N.keySignatureNotes(sig, "treble");
  const spec = { check: "signature", target, label: "E♭ major" };

  it("accepts the signs in order at their standard places", () => {
    expect(target.map((x) => M.spelledName(x) + x.octave)).toEqual(["B♭4", "E♭5", "A♭4"]);
    expect(SC.check(spec, model({ signature: target })).correct).toBe(true);
  });

  it("marks a sign out of order, in the wrong octave, of the wrong kind, or extra", () => {
    const wrong = [target[1], { ...target[1], octave: 4 }, { ...target[2], accidental: 1 }, n("D5")];
    const r = SC.check(spec, model({ signature: wrong }));
    expect(r.correct).toBe(false);
    expect(r.marks.signs).toEqual({
      0: "the first flat is B♭",
      1: "E♭ goes an octave higher in this clef",
      2: "should be a flat",
      3: "not part of this key signature",
    });
    expect(r.message).toBe("E♭ major has 3 flats: B♭, E♭, A♭.");
  });

  it("is wrong while signs are missing", () => {
    const r = SC.check(spec, model({ signature: target.slice(0, 2) }));
    expect(r.correct).toBe(false);
    expect(r.marks.signs[2]).toBe("1 sign is missing");
  });
});

describe("staff-check - notes, chords and enharmonics", () => {
  it("checks each note in order and names the one that is wrong", () => {
    const target = [n("C4"), n("D4"), n("E4")];
    const r = SC.check({ check: "notes", target }, model({ events: events([[n("C4")], [n("D5")], [n("E4")]]) }));
    expect(r.marks.columns).toEqual({ 1: "should be D4" });
    expect(r.message).toBe("1 note is not right yet.");
  });

  it("checks a chord from the bottom up in any octave", () => {
    const target = M.triad("G", "major", 1, 1);
    const spec = { check: "chord", target };
    expect(SC.check(spec, model({ events: events([[n("B3"), n("D4"), n("G4")]]) })).correct).toBe(true);
    expect(SC.check(spec, model({ events: events([[n("B4"), n("D5"), n("G5")]]) })).correct).toBe(true);
    const root = SC.check(spec, model({ events: events([[n("G3"), n("B3"), n("D4")]]) }));
    expect(root.message).toBe("The notes are right, but B belongs at the bottom, then D, then G above it.");
    expect(SC.check(spec, model({ events: events([[n("B3"), n("D4"), n("F#4")]]) })).message).toBe("The chord needs B, D, G.");
  });

  it("wants the same pitch under another letter for an enharmonic", () => {
    const spec = { check: "enharmonic", given: n("F##4") };
    expect(SC.check(spec, model({ events: events([[n("G4")]]) })).correct).toBe(true);
    expect(SC.check(spec, model({ events: events([[n("Abb4")]]) })).correct).toBe(true);
    expect(SC.check(spec, model({ events: events([[n("F##4")]]) })).message).toMatch(/another letter/);
    expect(SC.check(spec, model({ events: events([[n("G5")]]) })).message).toMatch(/not the same pitch/);
  });

  it("hands rhythm checks to the rhythm model", () => {
    const m = model({ timeSignature: "2/4", events: [{ notes: [n("C4")], duration: "h", dots: 0, rest: false, tie: false }] });
    expect(SC.check({ check: "bar-total" }, m).correct).toBe(true);
  });
});

describe("staff-check - chromatic scales", () => {
  const scale = (text) => text.split(" ").map(n);
  const spec = { check: "chromatic", tonic: n("C4"), descending: false };
  const check = (notes, s = spec) => SC.check(s, model({ events: events(notes.map((x) => [x])) }));

  it("accepts any spelling that keeps the rules", () => {
    expect(check(scale("C4 Db4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5")).correct).toBe(true);
    expect(check(scale("C4 Db4 D4 Eb4 E4 F4 Gb4 G4 Ab4 A4 Bb4 B4 C5")).correct).toBe(true);
    const down = { check: "chromatic", tonic: n("E5"), descending: true };
    expect(check(scale("E5 D#5 D5 C#5 C5 B4 A#4 A4 G#4 G4 F#4 F4 E4"), down).correct).toBe(true);
  });

  it("marks a step that is not a semitone", () => {
    const r = check(scale("C4 Db4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5 C5"));
    expect(r.marks.columns[2]).toBe("should be a semitone above D♭4");
  });

  it("marks a letter used a third time on an inner note, never on the fixed ends", () => {
    const r = check(scale("C4 C#4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5"));
    expect(r.marks.columns).toEqual({ 1: "C is already used twice: spell this note with another letter" });
  });

  it("wants the top note spelled like the first", () => {
    const r = check(scale("C4 Db4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 B#4"));
    expect(r.marks.columns[12]).toBe("should be spelled C5, like the first note");
  });
});
