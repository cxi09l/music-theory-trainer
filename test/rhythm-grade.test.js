import { describe, it, expect } from "vitest";

const { rhythmGrade } = globalThis.MTT;
const { detectOnsets, gradeClap, gradeTaps, scoreAccents, strongByVelocity, toIOIs } = rhythmGrade;

// Build a synthetic energy envelope: a flat noise floor with sharp triangular
// spikes at the given onset times (ms), spaced hopMs apart.
function envelopeWithOnsets(onsetMs, opts) {
  opts = opts || {};
  const hopMs = opts.hopMs || 16;
  const durationMs = opts.durationMs || (Math.max.apply(null, onsetMs) + 300);
  const noise = opts.noise != null ? opts.noise : 0.004;
  const peak = opts.peak != null ? opts.peak : 1.0;
  const spikeFrames = opts.spikeFrames != null ? opts.spikeFrames : 3;
  const n = Math.ceil(durationMs / hopMs);
  const frames = new Array(n).fill(noise);
  for (const t of onsetMs) {
    const c = Math.round(t / hopMs);
    for (let d = -spikeFrames; d <= spikeFrames; d++) {
      const i = c + d;
      if (i < 0 || i >= n) continue;
      const v = peak * (1 - Math.abs(d) / (spikeFrames + 1));
      if (v > frames[i]) frames[i] = v;
    }
  }
  return { frames, hopMs };
}

describe("toIOIs", () => {
  it("returns successive differences", () => {
    expect(toIOIs([0, 100, 250, 400])).toEqual([100, 150, 150]);
  });
  it("empty for fewer than two timestamps", () => {
    expect(toIOIs([5])).toEqual([]);
    expect(toIOIs([])).toEqual([]);
  });
});

describe("detectOnsets", () => {
  it("finds one onset per spike, near the true time", () => {
    const truth = [100, 500, 900, 1300];
    const { frames, hopMs } = envelopeWithOnsets(truth);
    const onsets = detectOnsets(frames, { hopMs });
    expect(onsets.length).toBe(truth.length);
    onsets.forEach((o, i) => expect(Math.abs(o - truth[i])).toBeLessThanOrEqual(hopMs * 2));
  });

  it("returns nothing for pure silence", () => {
    const frames = new Array(120).fill(0.003);
    expect(detectOnsets(frames, { hopMs: 16 })).toEqual([]);
  });

  it("keeps unaccented claps a tenth as loud as the accented downbeats", () => {
    const accented = envelopeWithOnsets([100, 900], { peak: 1.0, durationMs: 1800 });
    const soft = envelopeWithOnsets([300, 500, 700, 1100, 1300, 1500], { peak: 0.1, durationMs: 1800 });
    const frames = accented.frames.map((v, i) => Math.max(v, soft.frames[i]));
    expect(detectOnsets(frames, { hopMs: 16 })).toHaveLength(8);
  });

  it("empty input yields empty output", () => {
    expect(detectOnsets([], {})).toEqual([]);
  });

  it("refractory period suppresses a decay ripple", () => {
    // A single clap with a small secondary bump 30ms later (below refractory).
    const { frames, hopMs } = envelopeWithOnsets([200]);
    const rippleFrame = Math.round(230 / hopMs);
    frames[rippleFrame] = Math.max(frames[rippleFrame], 0.5);
    const onsets = detectOnsets(frames, { hopMs, refractoryMs: 90 });
    expect(onsets.length).toBe(1);
  });

  it("resolves well-separated claps even when close to the refractory gap", () => {
    const truth = [200, 400, 600];
    const { frames, hopMs } = envelopeWithOnsets(truth);
    const onsets = detectOnsets(frames, { hopMs, refractoryMs: 120 });
    expect(onsets.length).toBe(3);
  });
});

describe("gradeClap", () => {
  it("passes an exact rhythm reproduction", () => {
    const target = [500, 500, 500]; // four even claps
    const onsets = [0, 500, 1000, 1500];
    const r = gradeClap(target, onsets);
    expect(r.countOk).toBe(true);
    expect(r.score).toBe(1);
    expect(r.pass).toBe(true);
  });

  it("is tempo-independent: same rhythm clapped faster still passes", () => {
    const target = [500, 250, 250]; // long-short-short
    const onsets = [0, 400, 600, 800]; // same ratios, faster
    const r = gradeClap(target, onsets);
    expect(r.pass).toBe(true);
  });

  it("fails a wrong rhythm (even claps against long-short-short)", () => {
    const target = [500, 250, 250];
    const onsets = [0, 400, 800, 1200]; // all equal gaps
    const r = gradeClap(target, onsets);
    expect(r.pass).toBe(false);
    expect(r.score).toBeLessThan(0.75);
  });

  it("penalises an extra clap and never passes on wrong count", () => {
    const target = [500, 500, 500];
    const onsets = [0, 500, 1000, 1500, 2000]; // one clap too many
    const r = gradeClap(target, onsets);
    expect(r.countOk).toBe(false);
    expect(r.pass).toBe(false);
    expect(r.feedback).toMatch(/too many/i);
  });

  it("reports no claps detected", () => {
    const r = gradeClap([500, 500], []);
    expect(r.detectedOnsets).toBe(0);
    expect(r.feedback).toMatch(/no claps/i);
    expect(r.pass).toBe(false);
  });

  it("end-to-end: detect then grade a synthetic clap-back", () => {
    const target = [600, 300, 300]; // crotchet, two quavers (ms)
    const { frames, hopMs } = envelopeWithOnsets([120, 720, 1020, 1320]);
    const onsets = detectOnsets(frames, { hopMs });
    const r = gradeClap(target, onsets);
    expect(r.pass).toBe(true);
  });
});

describe("scoreAccents", () => {
  it("scores 1 when accents fall exactly on every downbeat", () => {
    // beatsPerBar 2, accent on taps 0,2,4,...
    const accents = [true, false, true, false, true, false];
    expect(scoreAccents(accents, 2)).toBe(1);
  });
  it("tolerates a phase offset (accent starting on the second tap)", () => {
    const accents = [false, true, false, true, false, true];
    expect(scoreAccents(accents, 2)).toBe(1);
  });
  it("returns 0 when nothing was accented", () => {
    expect(scoreAccents([false, false, false, false], 2)).toBe(0);
  });
  it("scores poorly for random accents", () => {
    const accents = [true, true, false, true, true, false];
    expect(scoreAccents(accents, 3)).toBeLessThan(1);
  });
  it("does not let unaccented taps carry a lone accent", () => {
    const accents = Array.from({ length: 16 }, (_, i) => i === 0);
    expect(scoreAccents(accents, 4)).toBeCloseTo(0.4, 5);
  });
  it("fails a two-beat accent pattern in 3/4", () => {
    const accents = Array.from({ length: 12 }, (_, i) => i % 2 === 0);
    expect(scoreAccents(accents, 3)).toBeCloseTo(0.4, 5);
  });
});

describe("gradeTaps", () => {
  function evenTaps(period, count, accentEvery) {
    const taps = [];
    const accents = [];
    for (let i = 0; i < count; i++) {
      taps.push(i * period);
      accents.push(accentEvery ? i % accentEvery === 0 : false);
    }
    return { taps, accents };
  }

  it("passes a steady, on-tempo, correctly-accented pulse", () => {
    const { taps, accents } = evenTaps(600, 8, 2);
    const r = gradeTaps({ taps, accents, targetBeatMs: 600, beatsPerBar: 2 });
    expect(r.tempoStability).toBeGreaterThan(0.9);
    expect(r.tempoAccuracy).toBeGreaterThan(0.9);
    expect(r.accent).toBe(1);
    expect(r.pass).toBe(true);
    expect(Math.round(r.bpm)).toBe(100);
  });

  it("fails an erratic pulse on tempo stability", () => {
    const taps = [0, 600, 700, 1500, 1550, 2400];
    const r = gradeTaps({ taps, targetBeatMs: 600 });
    expect(r.tempoStability).toBeLessThan(0.5);
    expect(r.pass).toBe(false);
    expect(r.feedback).toMatch(/uneven/i);
  });

  it("marks tempo inaccurate when tapping a different speed", () => {
    const { taps } = evenTaps(300, 8); // twice as fast as target
    const r = gradeTaps({ taps, targetBeatMs: 600 });
    expect(r.tempoStability).toBeGreaterThan(0.9); // steady, just wrong speed
    expect(r.tempoAccuracy).toBe(0);
    expect(r.pass).toBe(false);
  });

  it("requires enough taps", () => {
    const r = gradeTaps({ taps: [0, 600] });
    expect(r.pass).toBe(false);
    expect(r.feedback).toMatch(/not enough/i);
  });

  it("grades stability alone when no target or accents are given", () => {
    const { taps } = evenTaps(500, 6);
    const r = gradeTaps({ taps });
    expect(r.tempoAccuracy).toBeNull();
    expect(r.accent).toBeNull();
    expect(r.pass).toBe(true);
  });

  it("fails when the strong beat is never accented but graded", () => {
    const { taps, accents } = evenTaps(600, 8, 0); // accentEvery 0 -> no accents
    const r = gradeTaps({ taps, accents, targetBeatMs: 600, beatsPerBar: 2 });
    expect(r.accent).toBe(0);
    expect(r.pass).toBe(false);
  });

  describe("accents against the played pulse", () => {
    const BEAT = 600;
    const START = 40;
    function tapAlong(beatsPerBar, bars, accentOn, shiftMs = 0) {
      const taps = [];
      const accents = [];
      for (let i = 0; i < beatsPerBar * bars; i++) {
        taps.push(START + i * BEAT + shiftMs);
        accents.push(accentOn(i));
      }
      return { taps, accents };
    }
    function grade(beatsPerBar, attempt) {
      return gradeTaps({ ...attempt, targetBeatMs: BEAT, startMs: START, beatsPerBar });
    }

    it.each([2, 3, 4])("passes downbeat accents in %i/4, slightly behind the beat", (bpb) => {
      const r = grade(bpb, tapAlong(bpb, 4, (i) => i % bpb === 0, 70));
      expect(r.accent).toBe(1);
      expect(r.phase).toBeCloseTo(70 / BEAT, 5);
      expect(r.pass).toBe(true);
    });

    it("passes one missed downbeat in four bars of 4/4", () => {
      const r = grade(4, tapAlong(4, 4, (i) => i % 4 === 0 && i !== 8));
      expect(r.ok.accent).toBe(true);
      expect(r.pass).toBe(true);
    });

    it.each([2, 3, 4])("fails a single accent in %i/4", (bpb) => {
      const r = grade(bpb, tapAlong(bpb, 4, (i) => i === 0));
      expect(r.ok.accent).toBe(false);
      expect(r.pass).toBe(false);
    });

    it.each([3, 4])("fails accenting every other beat in %i/4", (bpb) => {
      const r = grade(bpb, tapAlong(bpb, 4, (i) => i % 2 === 0));
      expect(r.ok.accent).toBe(false);
      expect(r.pass).toBe(false);
    });

    it("fails accents on the second beat of each bar", () => {
      const r = grade(2, tapAlong(2, 4, (i) => i % 2 === 1));
      expect(r.accent).toBe(0);
      expect(r.pass).toBe(false);
    });

    it("judges accents by the beat they land on, not the tap count", () => {
      const attempt = tapAlong(3, 4, (i) => i % 3 === 0);
      const late = { taps: attempt.taps.slice(1), accents: attempt.accents.slice(1) };
      expect(grade(3, late).accent).toBe(1);
    });

    it("fails taps half a beat off the pulse", () => {
      const r = grade(2, tapAlong(2, 4, (i) => i % 2 === 0, BEAT / 2));
      expect(Math.abs(r.phase)).toBeCloseTo(0.5, 5);
      expect(r.ok.phase).toBe(false);
      expect(r.pass).toBe(false);
      expect(r.feedback).toMatch(/between the beats/);
    });

    it("needs at least two bars before grading accents", () => {
      const r = grade(4, tapAlong(4, 1.75, (i) => i % 4 === 0));
      expect(r.tapCount).toBe(7);
      expect(r.accent).toBe(0);
      expect(r.pass).toBe(false);
      expect(r.feedback).toMatch(/two bars/);
    });
  });
});

describe("strongByVelocity", () => {
  it("marks the harder taps strong", () => {
    expect(strongByVelocity([80, 50, 52, 49, 78, 51, 53, 50])).toEqual([true, false, false, false, true, false, false, false]);
  });

  it("is not thrown by one ghost tap far below the rest", () => {
    const v = [80, 50, 52, 8, 78, 51, 53, 50, 82, 49, 52, 51];
    expect(strongByVelocity(v)).toEqual(v.map((x) => x > 70));
  });

  it("splits an even strong-weak alternation", () => {
    expect(strongByVelocity([84, 30, 80, 28, 82, 31])).toEqual([true, false, true, false, true, false]);
  });

  it("finds no strong taps in an even touch", () => {
    expect(strongByVelocity([60, 64, 58, 66, 61, 63, 59, 65])).toEqual(Array(8).fill(false));
  });

  it("leaves taps without a velocity unmarked", () => {
    expect(strongByVelocity([null, 80, 50, null, 50, 52])).toEqual([false, true, false, false, false, false]);
  });
});

describe("grading tolerances", () => {
  const onsetsFrom = (iois) => iois.reduce((acc, d) => acc.concat(acc[acc.length - 1] + d), [0]);

  it("gradeClap credits a gap within 28% of its scaled target and not beyond", () => {
    const target = [400, 400, 400, 400];
    expect(gradeClap(target, onsetsFrom([400, 400, 400, 500])).matched).toBe(4);
    expect(gradeClap(target, onsetsFrom([400, 400, 400, 600])).matched).toBe(3);
  });

  it("gradeTaps accepts a little unevenness but not much", () => {
    const wobbly = (d) => onsetsFrom([0, 1, 2, 3, 4, 5, 6, 7].map((i) => 600 * (i % 2 ? 1 + d : 1 - d)));
    expect(gradeTaps({ taps: wobbly(0.07) }).ok.stability).toBe(true);
    expect(gradeTaps({ taps: wobbly(0.11) }).ok.stability).toBe(false);
  });

  it("gradeTaps accepts a tempo 12% off the target but not 15%", () => {
    const at = (period) => ({ taps: onsetsFrom(Array(8).fill(period)), targetBeatMs: 600 });
    expect(gradeTaps(at(600 * 1.12)).ok.tempo).toBe(true);
    expect(gradeTaps(at(600 * 1.15)).ok.tempo).toBe(false);
  });
});
