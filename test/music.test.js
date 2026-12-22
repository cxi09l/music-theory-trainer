import { describe, it, expect } from "vitest";

const M = globalThis.MTT.music;

describe("music - note <-> MIDI", () => {
  it("parses scientific pitch names", () => {
    expect(M.noteToMidi("C4")).toBe(60);
    expect(M.noteToMidi("A4")).toBe(69);
    expect(M.noteToMidi("Eb4")).toBe(63);
    expect(M.noteToMidi("F#5")).toBe(78);
    expect(M.noteToMidi("C♯4")).toBe(61);
    expect(M.noteToMidi("C")).toBe(60); // defaults to octave 4
    expect(M.noteToMidi("C-1")).toBe(0);
  });

  it.each(["", "#", "b", "♯", "♭", "##", "bb", "♯♯", "♭♭", "x", "𝄪", "𝄫"])(
    "noteToMidi reads the accidental '%s' as parseSpelled does", (acc) => {
      expect(M.noteToMidi(`G${acc}3`)).toBe(M.spelledToMidi(M.parseSpelled(`G${acc}`, 3)));
    });

  it.each(["C# b4", "C 4", "C#b4", "H4", "4", ""])("noteToMidi rejects '%s'", (name) => {
    expect(() => M.noteToMidi(name)).toThrow("Bad note name");
  });

  it("frequencies: A4 = 440, octave doubles", () => {
    expect(M.midiToFreq(69)).toBeCloseTo(440, 6);
    expect(M.midiToFreq(81) / M.midiToFreq(69)).toBeCloseTo(2, 6);
  });

  it("spelledName / parseSpelled round-trip including double accidentals", () => {
    expect(M.spelledName(M.spelled("F", 2, 4))).toBe("F𝄪");
    expect(M.spelledName(M.spelled("B", -2, 4))).toBe("B𝄫");
    const fx = M.parseSpelled("F𝄪");
    expect(fx.accidental).toBe(2);
    expect(M.parseSpelled("Bb").accidental).toBe(-1);
    expect(M.parseSpelled("C#").accidental).toBe(1);
  });

  it("spokenAccidentals reads note names aloud, from ASCII or glyphs", () => {
    expect(M.spokenAccidentals("Bb4, F#4 and A4")).toBe("B flat 4, F sharp 4 and A4");
    expect(M.spokenAccidentals("E♭ major, C𝄪 and D𝄫")).toBe("E flat major, C double sharp and D double flat");
    expect(M.spokenAccidentals("Absolute Cbefore #Ebb")).toBe("Absolute Cbefore #Ebb");
  });

  it("prettyAccidentals rewrites ASCII note names in prose but not words, tags or colours", () => {
    expect(M.prettyAccidentals("Bb major, C# minor, Ebb, F##4")).toBe("B♭ major, C♯ minor, E𝄫, F𝄪4");
    expect(M.prettyAccidentals("<b>Ab</b> to Db")).toBe("<b>A♭</b> to D♭");
    expect(M.prettyAccidentals('<span style="color:#Ebb">Absolute Cbefore</span>'))
      .toBe('<span style="color:#Ebb">Absolute Cbefore</span>');
    expect(M.prettyAccidentals("B♭ and A")).toBe("B♭ and A");
    expect(M.prettyAccidentals("Bb Eb,Ab")).toBe("B♭ E♭,A♭");
  });
});

describe("music - MIDI note names", () => {
  it("midiToName spells sharps by default and flats on request", () => {
    expect(M.midiToName(60)).toBe("C4");
    expect(M.midiToName(70)).toBe("A♯4");
    expect(M.midiToName(70, true)).toBe("B♭4");
    expect(M.midiToName(null)).toBe("–");
  });

  it("keyUsesFlats reads minor keys through their relative major", () => {
    expect(M.keyUsesFlats("D", "minor")).toBe(true);
    expect(M.keyUsesFlats("D", "major")).toBe(false);
    expect(M.keyUsesFlats("F", "major")).toBe(true);
    expect(M.keyUsesFlats("B", "minor")).toBe(false);
  });
});

describe("music - intervals", () => {
  const cases = [
    ["C", "E", "major 3rd", 4],
    ["C", "Eb", "minor 3rd", 3],
    ["C", "G", "perfect 5th", 7],
    ["C", "Gb", "diminished 5th", 6],
    ["C", "F#", "augmented 4th", 6],
    ["C", "B", "major 7th", 11],
    ["C", "Bb", "minor 7th", 10],
    ["C", "C", "perfect unison", 0],
  ];
  it.each(cases)("%s up to %s is a %s (%i semitones)", (lo, hi, name, semis) => {
    const iv = M.interval(M.parseSpelled(lo), M.parseSpelled(hi));
    expect(iv.name).toBe(name);
    expect(iv.semitones).toBe(semis);
  });

  it("classifies compound intervals and marks them compound", () => {
    const iv = M.interval(M.spelled("C", 0, 4), M.spelled("E", 0, 5));
    expect(iv.number).toBe(10);
    expect(iv.quality).toBe("major");
    expect(iv.name).toBe("major 10th");
    expect(iv.compound).toBe(true);
  });

  it("invertInterval: numbers sum to 9, quality flips", () => {
    expect(M.invertInterval(6, "minor")).toMatchObject({ number: 3, quality: "major" });
    expect(M.invertInterval(5, "perfect")).toMatchObject({ number: 4, quality: "perfect" });
    expect(M.invertInterval(2, "augmented")).toMatchObject({ number: 7, quality: "diminished" });
  });

  it.each([
    ["C", "B#", "augmented 7th"],
    ["Cbb", "Bb", "augmented 7th"],
    ["C#", "B##", "augmented 7th"],
    ["C", "Bbb", "diminished 7th"],
    ["Cbb", "C", "doubly augmented unison"],
    ["C", "F##", "doubly augmented 4th"],
    ["C", "Gbb", "doubly diminished 5th"],
    ["C#", "Ebb", "doubly diminished 3rd"],
  ])("%s up to %s within the octave is a %s", (lo, hi, name) => {
    expect(M.interval(M.parseSpelled(lo, 4), M.parseSpelled(hi, 4)).name).toBe(name);
  });

  it("measures an altered unison from its first note, matching transpose", () => {
    expect(M.interval(M.spelled("C", 0, 4), M.spelled("C", -1, 4)).name).toBe("diminished unison");
    expect(M.interval(M.spelled("C", 0, 4), M.spelled("C", 1, 4)).name).toBe("augmented unison");
    expect(M.spelledName(M.transpose(M.spelled("C", 0, 4), 1, "diminished"))).toBe(M.spelledName(M.spelled("C", -1, 4)));
  });

  it.each([["unison", "a"], ["octave", "an"], ["8th", "an"], ["11th", "an"], ["augmented 4th", "an"], ["major 3rd", "a"], ["imperfect", "an"]])(
    "aOrAn(%s) is %s", (word, art) => { expect(M.aOrAn(word)).toBe(art); });

  it("names doubly altered octaves and compound intervals", () => {
    expect(M.interval(M.spelled("C", 0, 4), M.spelled("C", -2, 5)).name).toBe("doubly diminished octave");
    expect(M.interval(M.spelled("C", 0, 4), M.spelled("B", 1, 5)).name).toBe("augmented 14th");
  });

  it("measures quality in the written direction when the pitches cross", () => {
    // B#3 sounds above Cb4, but is written a 2nd below it.
    expect(M.interval(M.spelled("B", 1, 3), M.spelled("C", -1, 4)).name).toBe("doubly diminished 2nd");
    expect(M.interval(M.spelled("C", -1, 4), M.spelled("B", 1, 3)).name).toBe("doubly diminished 2nd");
  });

  it("falls back to the semitone count past doubly augmented or diminished", () => {
    const iv = M.interval(M.spelled("C", -2, 4), M.spelled("B", 2, 4));
    expect(iv.quality).toBeNull();
    expect(iv.name).toBe("7th of 15 semitones");
  });

  it("every pair of notes with up to double accidentals is named, never with a placeholder", () => {
    const letters = ["C", "D", "E", "F", "G", "A", "B"];
    const notes = [];
    for (const octave of [4, 5]) for (const l of letters) for (let acc = -2; acc <= 2; acc++) notes.push(M.spelled(l, acc, octave));
    for (const a of notes) for (const b of notes) {
      const iv = M.interval(a, b);
      const label = `${M.spelledName(a)}${a.octave} to ${M.spelledName(b)}${b.octave}`;
      expect(iv.name, label).toMatch(/^((doubly )?(augmented|diminished)|perfect|major|minor) \S+$|^\S+ of \d+ semitones?$/);
      if (!iv.quality) continue;
      const writtenUp = b.octave * 7 + letters.indexOf(b.letter) > a.octave * 7 + letters.indexOf(a.letter);
      if (writtenUp) expect(M.intervalSemitones(iv.number, iv.quality)).toBe(iv.semitones);
    }
  });

  it("inverts doubly altered intervals", () => {
    expect(M.invertInterval(4, "doubly augmented")).toMatchObject({ number: 5, quality: "doubly diminished" });
    expect(M.invertInterval(3, "doubly diminished")).toMatchObject({ number: 6, quality: "doubly augmented" });
  });

  it("intervalSemitones counts augmented 7ths and doubly altered intervals", () => {
    expect(M.intervalSemitones(7, "augmented")).toBe(12);
    expect(M.intervalSemitones(3, "doubly diminished")).toBe(1);
  });

  it.each([[5, "minor"], [4, "major"], [3, "perfect"], [12, "minor"], [2, "wide"], [2, null], [5, null]])(
    "rejects an interval that does not exist: %s, %s", (number, quality) => {
      expect(() => M.intervalSemitones(number, quality)).toThrow("No such interval");
      expect(() => M.transpose("C", number, quality)).toThrow("No such interval");
      expect(() => M.invertInterval(number, quality)).toThrow("No such interval");
      expect(M.parseIntervalName(`${quality} ${M.ordinal(number)}`)).toBeNull();
    });

  it("parseIntervalName reads back every name interval() gives", () => {
    const low = M.spelled("C", 0, 4);
    for (let step = 0; step < 15; step++) for (let acc = -2; acc <= 2; acc++) {
      const top = M.fromDiatonic(M.diatonic(low) + step);
      const { name, number, quality } = M.interval(low, M.spelled(top.letter, acc, top.octave));
      if (quality) expect(M.parseIntervalName(name), name).toEqual({ number, quality });
    }
    expect(M.parseIntervalName("doubly major 3rd")).toBeNull();
  });

  it.each([[1, "unison"], [2, "2nd"], [3, "3rd"], [4, "4th"], [8, "octave"], [11, "11th"], [12, "12th"], [13, "13th"],
    [21, "21st"], [22, "22nd"], [23, "23rd"], [101, "101st"], [111, "111th"]])("ordinal(%s) is %s", (n, word) => {
    expect(M.ordinal(n)).toBe(word);
  });

  it("inverting twice returns the original simple interval", () => {
    for (const [n, q] of [[2, "major"], [3, "minor"], [4, "perfect"], [6, "minor"], [7, "major"]]) {
      const back = M.invertInterval(M.invertInterval(n, q).number, M.invertInterval(n, q).quality);
      expect(back).toMatchObject({ number: n, quality: q });
    }
  });
});

describe("music - transpose (roundtrip invariant)", () => {
  const combos = [[2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [5, "diminished"], [5, "perfect"], [6, "major"], [7, "minor"]];
  const roots = ["C", "D", "E", "F", "G", "A", "B"];
  it("interval(root, transpose(root, n, q)) recovers n and q (ascending)", () => {
    for (const r of roots) {
      for (const [n, q] of combos) {
        const top = M.transpose(r, n, q, 1);
        const iv = M.interval(M.parseSpelled(r), top);
        expect({ number: iv.number, quality: iv.quality }).toEqual({ number: n, quality: q });
      }
    }
  });

  it("transposing down a major 3rd from C gives Ab", () => {
    expect(M.spelledName(M.transpose("C", 3, "major", -1))).toBe("A♭");
  });
});

describe("music - scales", () => {
  it("D major is spelled D E F# G A B C# D", () => {
    expect(M.scale("D", "major").map((n) => M.spelledName(n, { unicode: false }))).toEqual(
      ["D", "E", "F#", "G", "A", "B", "C#", "D"]);
  });

  it("A harmonic minor raises the 7th (G#) creating an augmented 2nd", () => {
    const sc = M.scale("A", "harmonicMinor");
    expect(sc.map((n) => M.spelledName(n, { unicode: false }))).toEqual(
      ["A", "B", "C", "D", "E", "F", "G#", "A"]);
    const aug2 = M.interval(sc[5], sc[6]); // F up to G#
    expect(aug2).toMatchObject({ number: 2, quality: "augmented" });
  });

  it("melodic minor is written with its raised 6th and 7th going up and as the natural minor coming down", () => {
    const names = (descending) => M.scaleInDirection("E", "melodicMinor", descending).map((n) => M.spelledName(n, { unicode: false }));
    expect(names(false)).toEqual(["E", "F#", "G", "A", "B", "C#", "D#", "E"]);
    expect(names(true)).toEqual(["E", "D", "C", "B", "A", "G", "F#", "E"]);
  });

  it("every scale uses each of the seven letters once (correct enharmonic spelling)", () => {
    for (const key of ["C", "G", "D", "A", "E", "B", "F#", "Db", "Eb", "Ab"]) {
      const letters = M.scale(key, "major").slice(0, 7).map((n) => n.letter);
      expect(new Set(letters).size).toBe(7);
    }
  });
});

describe("music - key signatures", () => {
  it("counts sharps/flats correctly", () => {
    expect(M.keySignature("C", "major").count).toBe(0);
    expect(M.keySignature("G", "major")).toMatchObject({ count: 1, type: "sharp", accidentals: ["F"] });
    expect(M.keySignature("F", "major")).toMatchObject({ count: -1, type: "flat", accidentals: ["B"] });
    expect(M.keySignature("C#", "major").count).toBe(7);
    expect(M.keySignature("Cb", "major").count).toBe(-7);
  });

  it("a minor key borrows its relative major's signature", () => {
    expect(M.keySignature("A", "minor").count).toBe(0); // relative of C
    expect(M.keySignature("E", "minor").count).toBe(1); // relative of G
    expect(M.keySignature("C#", "minor").count).toBe(4); // relative of E
  });
});

describe("music - triads & enharmonics", () => {
  it("triadQuality derives the chord type", () => {
    expect(M.triadQuality(M.chordTriad("C", "major"))).toBe("major");
    expect(M.triadQuality(M.chordTriad("C", "minor"))).toBe("minor");
    expect(M.triadQuality(M.chordTriad("C", "diminished"))).toBe("diminished");
    expect(M.triadQuality(M.chordTriad("C", "augmented"))).toBe("augmented");
  });

  it("inversions move the bass note up an octave", () => {
    const root = M.triad("C", "major", 1, 0);
    const first = M.triad("C", "major", 1, 1);
    expect(M.spelledName(first[0])).toBe(M.spelledName(root[1])); // 3rd in the bass
    const midis = (notes) => notes.map(M.spelledToMidi);
    expect(midis(root)).toEqual([60, 64, 67]);
    expect(midis(first)).toEqual([64, 67, 72]);
    expect(midis(M.triad("C", "major", 1, 2))).toEqual([67, 72, 76]);
  });

  it("builds diatonic 7th chords and places chords from a tonic octave", () => {
    const midis = (notes) => notes.map(M.spelledToMidi);
    expect(midis(M.seventh("C", "major", 5))).toEqual([67, 71, 74, 77]);
    expect(M.seventh("A", "minor", 5).map((n) => M.spelledName(n))).toEqual(["E", "G♯", "B", "D"]);
    expect(midis(M.seventh("C", "major", 5, 1))).toEqual([71, 74, 77, 79]);
    expect(midis(M.triad("A", "minor", 1, 0, 3))).toEqual([57, 60, 64]);
  });

  it("names and reads Roman numerals by triad quality", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((d) => M.romanNumeral("C", "major", d)))
      .toEqual(["I", "ii", "iii", "IV", "V", "vi", "vii°"]);
    expect([1, 3, 5, 6].map((d) => M.romanNumeral("A", "minor", d))).toEqual(["i", "III+", "V", "VI"]);
    expect(["I", "ii", "V7", "vi", "vii°", "IV"].map(M.romanDegree)).toEqual([1, 2, 5, 6, 7, 4]);
    expect(() => M.romanDegree("X")).toThrow();
  });

  it("sameSound recognises enharmonic equivalents", () => {
    expect(M.sameSound(M.spelled("F", 2, 4), M.spelled("G", 0, 4))).toBe(true);
    expect(M.sameSound(M.spelled("G", 1, 4), M.spelled("A", -1, 4))).toBe(true);
    expect(M.sameSound(M.spelled("C", 0, 4), M.spelled("C", 1, 4))).toBe(false);
  });
});
