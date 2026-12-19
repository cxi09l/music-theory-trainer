import { describe, it, expect } from "vitest";

const SG = globalThis.MTT.singGrade;
const HOP = SG.DEFAULTS.hopMs;

// Build detector frames for a sung phrase. Each note is [midi, beats]; one beat
// lasts `beatFrames` frames. `gap` unclear frames separate notes (a breath or
// consonant); the gap is taken from the note's own length so onsets stay on
// the beat grid.
function sing(notes, { beatFrames = 6, gap = 1, clarity = 0.9 } = {}) {
  const frames = [];
  notes.forEach(([midi, beats]) => {
    const len = Math.round(beats * beatFrames);
    for (let i = 0; i < len - gap; i++) frames.push({ midi, clarity });
    for (let i = 0; i < gap; i++) frames.push({ midi: null, clarity: 0.2 });
  });
  return frames;
}

function take(notes, target, singOpts) {
  const seg = SG.segment(sing(notes, singOpts), target.midis.length);
  return { seg, g: SG.grade(seg.notes, target) };
}

const TARGET = { midis: [60, 62, 64, 62, 60], durations: [1, 1, 2, 1, 2] };
const CORRECT = [[60, 1], [62, 1], [64, 2], [62, 1], [60, 2]];

describe("singGrade.segment", () => {
  it("recovers onsets in frame time", () => {
    const { seg } = take(CORRECT, TARGET);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 62, 64, 62, 60]);
    expect(seg.notes.map((n) => n.onsetMs)).toEqual([0, 6, 12, 24, 30].map((f) => f * HOP));
  });

  it("splits repeated notes at the re-articulation gap, not by halving", () => {
    const seg = SG.segment(sing([[60, 1], [60, 2], [62, 1]]), 3);
    expect(seg.notes.map((n) => n.onsetMs)).toEqual([0, 6 * HOP, 18 * HOP]);
  });

  it("joins a legato note with a brief dropout back together", () => {
    const frames = [
      ...Array(4).fill({ midi: 60, clarity: 0.9 }),
      { midi: null, clarity: 0.3 },
      ...Array(4).fill({ midi: 60, clarity: 0.9 }),
      ...Array(6).fill({ midi: 64, clarity: 0.9 }),
    ];
    const seg = SG.segment(frames, 2);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 64]);
    expect(seg.notes[1].onsetMs).toBe(9 * HOP);
  });

  it("discards single-frame detector blips such as octave errors", () => {
    const frames = [
      ...Array(5).fill({ midi: 60, clarity: 0.9 }),
      { midi: 72, clarity: 0.9 },
      ...Array(5).fill({ midi: 60, clarity: 0.9 }),
      ...Array(6).fill({ midi: 67, clarity: 0.9 }),
    ];
    const seg = SG.segment(frames, 2);
    expect(seg.notes.map((n) => n.midi)).toEqual([60, 67]);
  });

  it("tolerates a pickup-like late start: leading silence does not shift intervals", () => {
    const frames = [...Array(7).fill({ midi: null, clarity: 0.1 }), ...sing(CORRECT)];
    const seg = SG.segment(frames, 5);
    const g = SG.grade(seg.notes, TARGET);
    expect(g.rhythm.score).toBe(1);
  });

  it("distinguishes silence, unclear sound and a partial take", () => {
    expect(SG.segment(Array(20).fill({ midi: null, clarity: 0.1 }), 3).reason).toBe("silent");
    expect(SG.segment(Array(20).fill({ midi: null, clarity: 0.6 }), 3).reason).toBe("unclear");
    expect(SG.segment([{ midi: 60, clarity: 0.9 }, { midi: 62, clarity: 0.9 }], 3).reason).toBe("short");
  });
});

describe("singGrade.grade", () => {
  it("gives full marks to a correct phrase", () => {
    const { g } = take(CORRECT, TARGET);
    expect(g.pitch.score).toBe(1);
    expect(g.intervals.score).toBe(1);
    expect(g.rhythm.score).toBe(1);
    expect(g.finalOk).toBe(true);
    expect(g.combined).toBeCloseTo(1, 10);
    expect(g.pass).toBe(true);
    expect(g.feedback).toBe("Pitch and rhythm matched.");
  });

  it("does not penalise a uniformly slower or faster tempo", () => {
    for (const beatFrames of [4, 9]) {
      const { g } = take(CORRECT, TARGET, { beatFrames });
      expect(g.rhythm.score).toBe(1);
      expect(g.pass).toBe(true);
    }
  });

  it("never gives full credit for correct pitches in an even, wrong rhythm", () => {
    const even = CORRECT.map(([m]) => [m, 1]);
    const { g } = take(even, TARGET);
    expect(g.pitch.score).toBe(1);
    expect(g.rhythm.score).toBeLessThan(1);
    expect(g.combined).toBeLessThan(1);
    expect(g.feedback).toBe("Pitch shape matched; note 3 was cut short.");
  });

  it("fails a take whose rhythm is substantially wrong even with every pitch right", () => {
    const target = { midis: [60, 62, 64, 62, 60], durations: [2, 1, 1, 2, 2] };
    const { g } = take(CORRECT.map(([m]) => [m, 1]), target);
    expect(g.pitch.score).toBe(1);
    expect(g.rhythm.score).toBeLessThan(SG.DEFAULTS.rhythmPassFraction);
    expect(g.pass).toBe(false);
  });

  it("names a single held-too-long note while keeping pitch credit", () => {
    const target = { midis: [60, 62, 64, 65, 67], durations: [1, 1, 1, 1, 1] };
    const sungNotes = [[60, 1], [62, 2], [64, 1], [65, 1], [67, 1]];
    const { g } = take(sungNotes, target);
    expect(g.perNote[1].timing).toBe("long");
    expect(g.rhythm.matched).toBe(3);
    expect(g.feedback).toBe("Pitch shape matched; note 2 was held too long.");
    expect(g.pass).toBe(true);
  });

  it("reports pitch errors with direction when the rhythm is right", () => {
    const sungNotes = [[60, 1], [62, 1], [66, 2], [62, 1], [60, 2]];
    const { g } = take(sungNotes, TARGET);
    expect(g.rhythm.score).toBe(1);
    expect(g.perNote[2].pitch).toBe("miss");
    expect(g.feedback).toBe("Rhythm matched; note 3 was too high.");
  });

  it("keeps scheduling quality on the same side of the pass line as the verdict", () => {
    const target = { midis: [60, 64, 67, 71, 74] };
    const oneWrong = take([[60, 1], [64, 1], [69, 1], [71, 1], [74, 1]], target).g;
    expect(oneWrong.pass).toBe(true);
    expect(oneWrong.combined).toBeLessThan(SG.DEFAULTS.passFraction);
    expect(oneWrong.quality).toBeGreaterThanOrEqual(SG.DEFAULTS.passFraction);

    const even = take(CORRECT.map(([m]) => [m, 1]), { ...TARGET, durations: [2, 1, 1, 2, 2] }).g;
    expect(even.pass).toBe(false);
    expect(even.quality).toBeLessThan(SG.DEFAULTS.passFraction);
  });

  it("requires the final note to land", () => {
    const sungNotes = [[60, 1], [62, 1], [64, 2], [62, 1], [57, 2]];
    const { g } = take(sungNotes, TARGET);
    expect(g.finalOk).toBe(false);
    expect(g.pass).toBe(false);
    expect(g.feedback).toBe("Rhythm matched; note 5 was too low.");
  });

  it("ignores octave and grades pitch only when no durations are given", () => {
    const target = { midis: [60, 64, 67] };
    const { g } = take([[48, 1], [52, 1], [55, 1]], target);
    expect(g.rhythm).toBe(null);
    expect(g.pitch.score).toBe(1);
    expect(g.pass).toBe(true);
    expect(g.feedback).toBe("Pitch matched.");
  });

  describe("pitch tolerance in cents", () => {
    const target = { midis: [60, 62, 64, 62, 60] };
    const ON = [[60, 1], [62, 1], [64, 1], [62, 1], [60, 1]];

    it("by default credits nothing nearer another note", () => {
      const sungWith = (off) => SG.grade([{ midi: 60 + off, onsetMs: 0 }], { midis: [60] }).perNote[0].pitch;
      expect(sungWith(0.45)).toBe("close");
      expect(sungWith(-0.45)).toBe("close");
      expect(sungWith(0.55)).toBe("miss");
      expect(sungWith(-0.55)).toBe("miss");
    });

    it("fails a phrase sung a semitone off throughout", () => {
      const { g } = take(ON.map(([m, b]) => [m + 1, b]), target);
      expect(g.pitch.matched).toBe(0);
      expect(g.pass).toBe(false);
    });

    it("fails a minor third sung for a major one", () => {
      const { g } = take([[60, 1], [62, 1], [63, 1], [62, 1], [60, 1]], { midis: [60, 62, 64, 62, 60] });
      expect(g.perNote[2].pitch).toBe("miss");
      expect(g.feedback).toBe("Note 3 was too low.");
    });

    it("passes a slightly sharp note but says so", () => {
      const { g } = take([[60, 1], [62, 1], [64.4, 1], [62, 1], [60, 1]], target);
      expect(g.perNote[2].pitch).toBe("close");
      expect(g.pass).toBe(true);
      expect(g.feedback).toBe("Note 3 was slightly sharp.");
    });

    it("counts a note within a quarter-tone as spot on", () => {
      const { g } = take(ON.map(([m, b]) => [m - 0.2, b]), target);
      expect(g.perNote.every((p) => p.pitch === "match")).toBe(true);
      expect(g.feedback).toBe("Pitch matched.");
    });

    it("does not credit a skipped note by splitting its neighbour", () => {
      const { seg, g } = take([[60, 1], [62, 1], [64, 2], [60, 1]], target);
      expect(seg.notes).toHaveLength(5);
      expect(g.perNote[3].pitch).toBe("miss");
    });

    it("passes a whole phrase an octave down", () => {
      const { g } = take(ON.map(([m, b]) => [m - 12, b]), target);
      expect(g.pass).toBe(true);
    });

    it("fails a phrase whose notes jump between octaves", () => {
      const { g } = take([[60, 1], [62, 1], [52, 1], [62, 1], [60, 1]], target);
      expect(g.pitch.score).toBe(1);
      expect(g.pass).toBe(false);
      expect(g.feedback).toBe("Note 3 was in the wrong octave.");
    });
  });

  it("scores nothing when nothing was detected", () => {
    const g = SG.grade(null, TARGET);
    expect(g.pass).toBe(false);
    expect(g.pitch.score).toBe(0);
    expect(g.rhythm).toBe(null);
  });
});

describe("interval tolerance", () => {
  const sing = (midis) => SG.grade(midis.map((midi, i) => ({ midi, onsetMs: i * 500 })), { midis: [60, 64] });

  it("credits an interval sung under three-quarters of a semitone out", () => {
    expect(sing([60, 63.3]).intervals.matched).toBe(1);
  });

  it("does not credit a minor third sung for a major one", () => {
    expect(sing([60, 63]).intervals.matched).toBe(0);
  });
});

describe("gradePhrases", () => {
  const phrases = (...correct) => correct.map((c) => ({ correct: c, quality: c ? 1 : 0 }));

  it("passes when enough phrases are correct, including the last", () => {
    const r = SG.gradePhrases(phrases(true, false, true, true, true), 5);
    expect(r.correct).toBe(4);
    expect(r.pass).toBe(true);
    expect(r.quality).toBeCloseTo(0.8);
  });

  it("fails when the last phrase is wrong, however many others are right", () => {
    expect(SG.gradePhrases(phrases(true, true, true, true, false), 5).pass).toBe(false);
  });

  it("fails when too few phrases are correct", () => {
    expect(SG.gradePhrases(phrases(true, false, false, true, true), 5).pass).toBe(false);
  });

  it("fails an unfinished sequence and averages quality over every phrase", () => {
    const r = SG.gradePhrases(phrases(true, true, true, true), 5);
    expect(r.pass).toBe(false);
    expect(r.quality).toBeCloseTo(0.8);
  });
});
