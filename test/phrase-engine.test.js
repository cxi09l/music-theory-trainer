import { describe, it, expect } from "vitest";
import phraseEngine from "../src/content/aural/phrase-engine.js";
import performance from "../src/content/aural/performance.js";
import R from "../src/core/rng.js";
import M from "../src/music.js";

const { generatePhrase, melodicFaults, spellNote, METRES, PLANS } = phraseEngine;

const KEYS = { keys: ["C", "G", "D", "A", "F", "Bb", "Eb"], minorKeys: ["A", "E", "B", "D", "G", "C", "F#"] };
const pc = (m) => ((m % 12) + 12) % 12;

// Pitch classes of a key's scale; a minor key also admits its raised 6th
// and 7th (melodic and harmonic minor).
function keyPcs(key, mode) {
  const tonic = M.pitchClass(key);
  const steps = M.scaleOffsets(mode === "minor" ? "naturalMinor" : "major");
  const out = new Set(steps.map((s) => (tonic + s) % 12));
  if (mode === "minor") { out.add((tonic + 9) % 12); out.add((tonic + 11) % 12); }
  return out;
}

function samples(spec, n, seed) {
  const rng = R.create(seed);
  return Array.from({ length: n }, () => generatePhrase(rng, Object.assign({}, KEYS, spec)));
}

const CASES = [];
for (const metre of Object.keys(METRES)) {
  for (const cadence of Object.keys(PLANS)) {
    for (const mode of ["major", "minor"]) CASES.push({ metre, cadence, mode });
  }
}

describe("phrase engine", () => {
  it.each(CASES.map((c) => [`${c.metre} ${c.cadence} ${c.mode}`, c]))("%s: 40 phrases keep every property", (_, c) => {
    for (const bars of [4, 8]) {
      for (const p of samples(Object.assign({ bars }, c), 20, `${c.metre}-${c.cadence}-${c.mode}-${bars}`)) {
        const { beatsPerBar, beatUnit } = METRES[c.metre];
        const barLen = beatsPerBar * beatUnit;
        const tonic = M.pitchClass(p.key);
        const allowed = keyPcs(p.key, p.mode);

        // Shape: the tune fills every bar exactly.
        expect(p.melody.durations.reduce((s, d) => s + d, 0)).toBeCloseTo(bars * barLen, 6);
        let pos = 0;
        const downbeats = new Set();
        p.melody.durations.forEach((d) => { if (Math.abs(pos % barLen) < 1e-6) downbeats.add(Math.round(pos / barLen)); pos += d; });
        expect(downbeats.size).toBe(bars);

        // Key membership, and no awkward melodic interval.
        p.melody.notes.forEach((n) => expect(allowed.has(pc(n)), `${p.key} ${p.mode}: ${n}`).toBe(true));
        p.events.filter((e) => e.voice !== "melody").forEach((e) => e.notes.forEach((n) => expect(allowed.has(pc(n))).toBe(true)));
        expect(melodicFaults(p.melody.notes, tonic, p.mode)).toEqual([]);

        // Range: a comfortable treble register.
        expect(Math.min(...p.melody.notes)).toBeGreaterThanOrEqual(62);
        expect(Math.max(...p.melody.notes)).toBeLessThanOrEqual(79);

        // Tonal anchoring: it opens on the tonic chord, and the cadence is
        // the chord pair the label names.
        expect(p.chords[0].degree).toBe(1);
        const last = p.chords[bars - 1].degree;
        const before = p.chords[bars - 2].degree;
        if (c.cadence === "perfect") expect([before, last]).toEqual([5, 1]);
        if (c.cadence === "imperfect") expect(last).toBe(5);
        if (c.cadence === "interrupted") expect([before, last]).toEqual([5, 6]);
        if (c.cadence === "plagal") expect([before, last]).toEqual([4, 1]);

        // The tune's last note: the tonic over a closing tonic chord or vi,
        // a note of V at an imperfect cadence.
        const final = pc(p.melody.notes[p.melody.notes.length - 1]);
        if (c.cadence === "imperfect") expect(p.chords[bars - 1].pcs).toContain(final);
        else expect(final).toBe(tonic);

        // An eight-bar period breaks at the half-way imperfect cadence.
        if (bars === 8) expect(p.chords[3].degree).toBe(5);

        // In a minor key V is major: its 3rd is the leading note.
        if (p.mode === "minor") {
          p.chords.filter((ch) => ch.degree === 5).forEach((ch) => expect(ch.pcs).toContain((tonic + 11) % 12));
        }
      }
    }
  });

  it("honours an explicit chord plan with a 7th and an inversion", () => {
    const rng = R.create("plan");
    const plan = [1, 2, { degree: 5, seventh: true }, { degree: 1, inversion: 1 }];
    const p = generatePhrase(rng, { key: "G", mode: "major", plan, cadence: "perfect", metre: "4/4" });
    expect(p.chords.map((ch) => ch.roman)).toEqual(["I", "ii", "V", "I"]);
    expect(p.chords[2].pcs).toHaveLength(4);
    expect(pc(p.chords[3].bass)).toBe(M.pitchClass("B"));
  });

  it("is deterministic for a seed", () => {
    const a = generatePhrase(R.create("same"), Object.assign({ metre: "6/8" }, KEYS));
    const b = generatePhrase(R.create("same"), Object.assign({ metre: "6/8" }, KEYS));
    expect(b).toEqual(a);
  });
});

describe("phrase engine - written use", () => {
  const MAJORS = ["C", "G", "D", "A", "E", "B", "F#", "C#", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"];
  const MINORS = ["A", "E", "B", "F#", "C#", "G#", "D#", "A#", "D", "G", "C", "F", "Bb", "Eb", "Ab"];

  it("spells every note of a key by its scale degree, the minor's raised 6th and 7th sharpened", () => {
    const cases = MAJORS.map((key) => [key, "major", M.scale(key, "major", 4).slice(0, 7)])
      .concat(MINORS.map((key) => [key, "minor", M.scale(key, "naturalMinor", 4).slice(0, 7)]))
      .concat(MINORS.map((key) => [key, "minor", M.scale(key, "melodicMinorAsc", 4).slice(5, 7)]));
    cases.forEach(([key, mode, notes]) => notes.forEach((n) => [-24, -12, 0, 12].forEach((shift) => {
      const spelled = spellNote(M.spelledToMidi(n) + shift, key, mode);
      expect(M.spelledName(spelled), `${key} ${mode}`).toBe(M.spelledName(n));
      expect(M.spelledToMidi(spelled)).toBe(M.spelledToMidi(n) + shift);
    })));
    expect(() => spellNote(61, "C", "major")).toThrow();
  });

  it("fits its tune to given rhythms in any metre, within a given range", () => {
    const rhythms = {
      "5/8": [0.5, 0.5, 0.5, 0.5, 0.5], "7/4": [2, 1, 1, 1, 1, 1], "9/16": [0.75, 0.75, 0.75],
      "2/2": [2, 1, 0.5, 0.5], "12/8": [1.5, 1, 0.5, 1.5, 1.5], "3/4": [1 / 3, 1 / 3, 1 / 3, 1, 1],
    };
    Object.entries(rhythms).forEach(([metre, bar]) => {
      const rng = R.create(`rhythms-${metre}`);
      for (let k = 0; k < 20; k++) {
        const given = Array.from({ length: 8 }, (_, b) => (b % 4 === 3 ? [bar.reduce((x, y) => x + y, 0)] : bar));
        const p = generatePhrase(rng, Object.assign({ metre, rhythms: given, range: [43, 60], accompaniment: "march" }, KEYS));
        expect(p.bars).toBe(8);
        expect(p.melody.durations).toEqual(given.flat());
        p.melody.notes.forEach((n) => { expect(n).toBeGreaterThanOrEqual(43); expect(n).toBeLessThanOrEqual(60); });
        expect(melodicFaults(p.melody.notes, p.tonicPc, p.mode)).toEqual([]);
        const barLen = bar.reduce((x, y) => x + y, 0);
        p.events.filter((e) => e.voice !== "melody").forEach((e) => expect(Math.floor(e.at / barLen + 1e-9)).toBe(Math.floor((e.at + e.beats) / barLen - 1e-9)));
      }
    });
  });

  it("opens an eight-bar answer with the first bar's notes when asked and the rhythms match", () => {
    const rng = R.create("repeat-opening");
    const given = [[1, 1, 1, 1], [2, 2], [1, 1, 2], [4], [1, 1, 1, 1], [1, 1, 2], [2, 1, 1], [4]];
    for (let k = 0; k < 30; k++) {
      const p = generatePhrase(rng, { rhythms: given, repeatOpening: true, key: "D" });
      expect(p.melody.notes.slice(10, 14)).toEqual(p.melody.notes.slice(0, 4));
    }
  });
});

describe("performance renderer", () => {
  const score = { beatsPerBar: 3, beatUnit: 1, events: [0, 1, 2, 3, 4, 5].map((at) => ({ at, beats: 1, notes: [60], voice: "melody" })) };

  it("accents each bar's downbeat", () => {
    const r = performance.render(score, {});
    expect(r[0].vel).toBeGreaterThan(r[1].vel);
    expect(r[3].vel).toBeGreaterThan(r[4].vel);
  });

  it("stretches the beat through a ritardando and tightens it through an accelerando", () => {
    const gaps = (perf) => { const r = performance.render(score, perf); return r.slice(1).map((e, i) => e.at - r[i].at); };
    const rit = gaps({ tempo: { bpm: 100, change: "rit" } });
    const accel = gaps({ tempo: { bpm: 100, change: "accel" } });
    const steady = gaps({ tempo: { bpm: 100 } });
    expect(rit[rit.length - 1]).toBeGreaterThan(rit[0]);
    expect(accel[accel.length - 1]).toBeLessThan(accel[0]);
    steady.forEach((g) => expect(g).toBeCloseTo(0.6, 6));
  });

  it("grows louder through a crescendo and shortens staccato notes", () => {
    const flat = { beatsPerBar: 4, beatUnit: 1, events: [0, 1, 2, 3, 4, 5, 6, 7].map((at) => ({ at, beats: 1, notes: [60], voice: "melody" })) };
    const r = performance.render(flat, { dynamics: { level: "p", change: "cresc", to: "f" }, articulation: "staccato" });
    expect(r[4].vel).toBeGreaterThan(r[0].vel);
    r.forEach((e) => expect(e.sound).toBeLessThan(0.5));
  });

  it("makes a sudden change all at once, at the bar line nearest its start", () => {
    const flat = { beatsPerBar: 3, beatUnit: 1, events: Array.from({ length: 12 }, (_, at) => ({ at, beats: 1, notes: [60], voice: "melody" })) };
    const r = performance.render(flat, { dynamics: { level: "p", change: "sudden", to: "f", from: 0.4 } });
    const downbeats = r.filter((e, i) => i % 3 === 0).map((e) => e.vel);
    expect(downbeats[0]).toBe(downbeats[1]);
    expect(downbeats[2]).toBeGreaterThan(downbeats[1] * 2);
    expect(downbeats[3]).toBe(downbeats[2]);
  });
});
