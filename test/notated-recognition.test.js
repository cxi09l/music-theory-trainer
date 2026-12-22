import { describe, it, expect } from "vitest";
import { staffSpecsIn as staves } from "./staff-specs.js";
import { ownForm, pcOf } from "./choice-checks.js";

const { content, rng, music: M } = globalThis.MTT;

const topic = (id) => content.grades.flatMap((g) => g.topics).find((t) => t.id === id);

function sample(id, n, keep) {
  const r = rng.create("notated-" + id);
  const t = topic(id);
  const out = [];
  for (let i = 0; i < n; i++) {
    const q = ownForm(() => t.questions(r));
    if (!keep || keep(q)) out.push(q);
  }
  return out;
}

const above = (a, b) => M.interval(a, b).name;
const semis = (a, b) => M.spelledToMidi(b) - M.spelledToMidi(a);
const ascii = (name) => name.replace("♭", "b").replace("♯", "#");
const pcAbove = (from, to) => (pcOf(to) - pcOf(from) + 12) % 12;

describe("Grade 1-4 key signatures are also read from the staff", () => {
  it.each(["g1-keys", "g2-keys", "g3-keys", "g4-key-signatures"])("%s: a drawn signature names its key", (id) => {
    const read = sample(id, 300, (q) => q.prompt.startsWith("Which <b>"));
    expect(read.length).toBeGreaterThan(15);
    for (const q of read) {
      const [sig] = staves(q.prompt).map((s) => s.keySignature);
      const [tonic, mode] = q.answer.split(" ");
      expect(M.keySignature(ascii(tonic), mode).count).toBe(sig.count);
    }
  });
});

describe("Grade 3 octave transposition", () => {
  it("compares a bass-clef rewrite with its treble original", () => {
    const r = rng.create("notated-octave");
    const qs = Array.from({ length: 120 }, () => ownForm(() => topic("g3-notation").questions.forObjective("notation.transpose.octave", r)))
      .filter((q) => q.prompt.includes("rewritten in the bass clef"));
    expect(qs.length).toBeGreaterThan(30);
    for (const q of qs) {
      const [treble, bass] = staves(q.prompt);
      const shifts = treble.notes.map((n, i) => M.diatonic(bass.notes[i]) - M.diatonic(n));
      const uniform = shifts.every((s) => s === shifts[0]);
      if (!uniform) expect(q.answer).toMatch(/a note has changed/);
      else expect(q.answer).toBe({ "-7": "the same melody an octave lower", "-14": "the same melody two octaves lower", 0: "the same melody at the same pitch" }[shifts[0]]);
    }
  });
});

describe("Grade 4 chromatic scale on the staff", () => {
  // Independent reading of a written chromatic scale.
  function verdict(notes) {
    const steps = notes.slice(1).map((n, i) => Math.abs(semis(notes[i], n)));
    if (steps.includes(2)) return "No - a semitone is missing";
    if (steps.includes(0)) return "No - the same pitch is written twice";
    const counts = {};
    notes.slice(0, -1).forEach((n) => { counts[n.letter] = (counts[n.letter] || 0) + 1; });
    if (Object.values(counts).some((c) => c > 2)) return "No - a letter name is used three times";
    expect(notes.length).toBe(13);
    return "Yes - it is written correctly";
  }

  it("each verdict matches the notes drawn, and every verdict is asked", () => {
    const qs = sample("g4-chromatic", 200, (q) => q.prompt.includes("chromatic scale</b>,"));
    const seen = new Set();
    for (const q of qs) {
      const [spec] = staves(q.prompt);
      expect(spec.accidentals).toBe("bar");
      expect(q.answer).toBe(verdict(spec.notes));
      seen.add(q.answer);
    }
    expect(seen.size).toBe(4);
  });
});

describe("Ornament signs", () => {
  it("Grade 4 draws the sign and never names the answer in the text alternative", () => {
    const qs = sample("g4-ornaments", 120);
    for (const q of qs) {
      const note = staves(q.prompt)[0].notes[0];
      expect(note.ornament || note.grace).toBeTruthy();
      expect(q.a11yText).not.toMatch(/trill|mordent|turn\b|acciaccatura|appoggiatura/i);
    }
  });

  it("Grade 5 realisations take their neighbours from the key signature", () => {
    const qs = sample("g5-ornaments", 120, (q) => !q.prompt.includes("written out in full"));
    for (const q of qs) {
      const [, name, mode] = q.prompt.match(/In <b>([A-G][♯♭]?) (major|minor)/);
      const inKey = new Set(M.scale(ascii(name), mode === "minor" ? "naturalMinor" : "major").map((n) => M.spelledName(n)));
      for (const name of q.answer.split("-")) expect(inKey.has(name)).toBe(true);
    }
  });
});

describe("Grade 6 melodic decoration in a two-chord fragment", () => {
  it("the marked note is never a note of the chord beneath it", () => {
    for (const q of sample("g6-non-chord", 150)) {
      const [spec] = staves(q.prompt);
      const [melody, bass] = spec.staves;
      const bar = melody.barlines[0];
      const markedAt = melody.notes.findIndex((n) => n.mark);
      expect(markedAt).toBeGreaterThanOrEqual(0);
      const root = bass.notes[markedAt <= bar ? 0 : 1][0];
      const chordLetters = [0, 2, 4].map((k) => M.fromDiatonic(M.diatonic(root) + k).letter);
      expect(chordLetters).not.toContain(melody.notes[markedAt].letter);
      const beats = (bars) => bars.reduce((t, n) => t + ({ h: 2, q: 1, 8: 0.5 }[n.duration] * (n.dots ? 1.5 : 1)), 0);
      expect(beats(melody.notes.slice(0, bar + 1))).toBe(2);
      expect(beats(melody.notes.slice(bar + 1))).toBe(2);
    }
  });
});

describe("two-part sounds play as one layered sound", () => {
  it.each(["g5-chords", "g6-non-chord", "g8-aug-sixth", "g8-secondary-dominant"])("%s", (id) => {
    const a = globalThis.MTT.audio;
    const calls = [];
    const spied = ["events", "chord", "sequenceRhythm", "after"];
    const saved = spied.map((name) => a[name]);
    spied.forEach((name) => { a[name] = (...args) => calls.push([name, args]); });
    try {
      for (const q of sample(id, 40)) {
        if (!q.audio) continue;
        calls.length = 0;
        q.audio();
        expect(calls).toHaveLength(1);
      }
    } finally {
      spied.forEach((name, i) => { a[name] = saved[i]; });
    }
  });

  it("g6: the melody fills both bars and each chord lasts its bar", () => {
    const a = globalThis.MTT.audio;
    const saved = a.events;
    let sound;
    a.events = (list) => { sound = list; };
    try {
      for (const q of sample("g6-non-chord", 30)) {
        q.audio();
        const melody = sound.slice(0, -2);
        const [first, second] = sound.slice(-2);
        expect([first.at, second.at, first.beats, second.beats]).toEqual([0, 2, 2, 2]);
        expect(melody.reduce((t, e) => t + e.beats, 0)).toBe(4);
        melody.forEach((e, i) => { if (i > 0) expect(e.at).toBe(melody[i - 1].at + melody[i - 1].beats); });
      }
    } finally {
      a.events = saved;
    }
  });
});

describe("Grade 7-8 chromatic chords in a key", () => {
  const keyOf = (q) => {
    const [, t, mode] = q.prompt.match(/In <b>([A-G][♯♭]?) (major|minor)<\/b>/);
    return { tonic: M.parseSpelled(ascii(t), 4), mode };
  };

  it("g7: a drawn chord's intervals match the chord named", () => {
    const qs = sample("g7-chromatic", 150, (q) => q.prompt.includes("which chord is this"));
    for (const q of qs) {
      const notes = staves(q.prompt)[0].notes[0];
      const { tonic } = keyOf(q);
      const fromBass = notes.slice(1).map((n) => above(notes[0], n));
      if (q.answer === "diminished 7th") {
        expect(fromBass).toEqual(["minor 3rd", "diminished 5th", "diminished 7th"]);
        expect(pcAbove(notes[0], tonic)).toBe(1);
      } else if (q.answer === "Neapolitan 6th") {
        expect(fromBass).toEqual(["minor 3rd", "minor 6th"]);
        expect(pcAbove(tonic, notes[2])).toBe(1);
      } else if (q.answer === "dominant 7th") {
        expect(fromBass).toEqual(["major 3rd", "perfect 5th", "minor 7th"]);
      } else {
        expect(fromBass[2]).toBe("minor 7th");
      }
    }
  });

  it("g8: augmented 6ths stand on the flattened submediant and span an augmented 6th", () => {
    const qs = sample("g8-aug-sixth", 150, (q) => q.prompt.includes("which chord is this"));
    const seen = new Set();
    for (const q of qs) {
      const notes = staves(q.prompt)[0].notes[0];
      const { tonic } = keyOf(q);
      expect(pcAbove(tonic, notes[0])).toBe(8);
      const outer = above(notes[0], notes[notes.length - 1]);
      expect(outer).toBe(q.answer === "dominant 7th" ? "minor 7th" : "augmented 6th");
      const inner = notes.slice(1, -1).map((n) => above(notes[0], n));
      expect(inner).toEqual({
        "Italian 6th": ["major 3rd"], "French 6th": ["major 3rd", "augmented 4th"],
        "German 6th": ["major 3rd", "perfect 5th"], "dominant 7th": ["major 3rd", "perfect 5th"],
      }[q.answer]);
      seen.add(q.answer);
    }
    expect(seen.size).toBe(4);
  });

  it("g8: a secondary dominant's root is a perfect 5th above the chord it tonicises", () => {
    const degrees = { ii: 2, iii: 3, IV: 4, V: 5, vi: 6 };
    const qs = sample("g8-secondary-dominant", 150, (q) => q.prompt.includes("Label it"));
    for (const q of qs) {
      const notes = staves(q.prompt)[0].notes[0];
      const { tonic } = keyOf(q);
      const target = M.scale(M.spelledName(tonic, { unicode: false }), "major")[degrees[q.answer.split("/")[1]] - 1];
      expect(pcAbove(target, notes[0])).toBe(7);
      expect(notes.slice(1).map((n) => above(notes[0], n))).toEqual(["major 3rd", "perfect 5th", "minor 7th"]);
    }
  });

  it("'which notes' forms never leave the answer as the only chord of its size", () => {
    for (const id of ["g7-chromatic", "g8-aug-sixth"]) {
      for (const q of sample(id, 150, (x) => x.prompt.includes("which notes form"))) {
        const size = (s) => s.split("-").length;
        expect(q.choices.filter((c) => size(c) === size(q.answer)).length).toBeGreaterThan(1);
      }
    }
  });
});
