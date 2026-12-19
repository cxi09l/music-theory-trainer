/* rhythm-grade.js - pure timing analysis for the tap-the-pulse and clap-back
 * aural tasks. No Web Audio, no DOM: energy envelopes and timestamp arrays in,
 * scores out, so the scoring can be unit-tested without a real microphone.
 *
 *   detectOnsets(frames, opts)      energy envelope -> onset times (ms)
 *   gradeClap(targetIOIs, onsets)   clapped rhythm vs target inter-onset gaps
 *   gradeTaps({taps, accents, ...}) tap-along pulse: stability, tempo, phase, accent
 *   strongByVelocity(velocities)    which piano taps were played as accents
 *
 * Public surface: global `MTT.rhythmGrade`.
 */
(function (global) {
  "use strict";

  function mod(a, m) {
    return ((a % m) + m) % m;
  }

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  // Successive differences of a sorted timestamp array (the inter-onset
  // intervals). n timestamps yield n-1 intervals.
  function toIOIs(times) {
    const out = [];
    for (let i = 1; i < times.length; i++) out.push(times[i] - times[i - 1]);
    return out;
  }

  // Peak-pick onsets from an energy envelope. `frames` is a sequence of
  // non-negative energy readings (e.g. per-frame RMS) spaced `hopMs` apart. An
  // onset is a local maximum that rises sharply above the recent local baseline
  // and clears an absolute floor, with a refractory gap so one clap's decay
  // ripple can't register twice. Returns onset times in milliseconds.
  function detectOnsets(frames, opts) {
    opts = opts || {};
    const hopMs = opts.hopMs != null ? opts.hopMs : 16;
    const refractoryMs = opts.refractoryMs != null ? opts.refractoryMs : 90;
    const ratio = opts.ratio != null ? opts.ratio : 1.8;
    const windowFrames = opts.windowFrames != null ? opts.windowFrames : 8;
    const floor = opts.floor != null ? opts.floor : 0.008;
    const floorFrac = opts.floorFrac != null ? opts.floorFrac : 0.08;

    const n = frames.length;
    if (n === 0) return [];

    let globalMax = 0;
    for (let i = 0; i < n; i++) if (frames[i] > globalMax) globalMax = frames[i];
    const absFloor = Math.max(floor, globalMax * floorFrac);

    const onsets = [];
    let lastOnsetFrame = -Infinity;
    for (let i = 1; i < n; i++) {
      let sum = 0, cnt = 0;
      for (let j = Math.max(0, i - windowFrames); j < i; j++) { sum += frames[j]; cnt++; }
      const baseline = cnt ? sum / cnt : 0;
      const rising = frames[i] > frames[i - 1];
      const isLocalMax = i + 1 >= n || frames[i] >= frames[i + 1];
      const strong = frames[i] >= absFloor && frames[i] >= baseline * ratio;
      if (rising && isLocalMax && strong && (i - lastOnsetFrame) * hopMs >= refractoryMs) {
        onsets.push(i * hopMs);
        lastOnsetFrame = i;
      }
    }
    return onsets;
  }

  // Grade a clapped rhythm against target inter-onset intervals. Tempo is
  // normalised out (a correct rhythm clapped fast or slow still passes): the
  // overall speed is fitted first, then each interval is checked against its
  // scaled target within `tolerance` (a fraction of that interval). Wrong onset
  // counts are penalised and never pass.
  //
  // targetIOIs and onsetTimes may be in any consistent unit (ms recommended).
  function gradeClap(targetIOIs, onsetTimes, opts) {
    opts = opts || {};
    const tolerance = opts.tolerance != null ? opts.tolerance : 0.28;
    const passScore = opts.passScore != null ? opts.passScore : 0.75;

    const targets = targetIOIs || [];
    const onsets = (onsetTimes || []).slice().sort(function (a, b) { return a - b; });
    const detIOIs = toIOIs(onsets);
    const expected = targets.length;

    const result = {
      expectedOnsets: expected + 1,
      detectedOnsets: onsets.length,
      matched: 0,
      total: expected,
      countOk: detIOIs.length === expected,
      score: 0,
      pass: false,
      feedback: "",
    };

    if (onsets.length === 0) {
      result.feedback = "No claps detected. Try again, clapping firmly.";
      return result;
    }
    if (expected === 0 || detIOIs.length === 0) {
      result.feedback = "Only one clap detected. Clap the whole rhythm.";
      return result;
    }

    const k = Math.min(detIOIs.length, expected);
    let sumDet = 0, sumTgt = 0;
    for (let i = 0; i < k; i++) { sumDet += detIOIs[i]; sumTgt += targets[i]; }
    const scale = sumTgt > 0 ? sumDet / sumTgt : 1;

    let matched = 0;
    for (let i = 0; i < k; i++) {
      const exp = targets[i] * scale;
      if (exp > 0 && Math.abs(detIOIs[i] - exp) <= tolerance * exp) matched++;
    }
    result.matched = matched;

    // Penalise extra or missing claps by dividing hits over the larger interval
    // count, so 5 claps against a 4-clap target can never score a clean pass.
    const denom = Math.max(expected, detIOIs.length);
    result.score = denom > 0 ? matched / denom : 0;
    result.pass = result.countOk && result.score >= passScore;

    if (!result.countOk) {
      result.feedback = onsets.length > expected + 1
        ? `Too many claps (${onsets.length} for ${expected + 1}); clap only the notes you heard.`
        : `Too few claps (${onsets.length} for ${expected + 1}); clap every note.`;
    } else if (result.pass) {
      result.feedback = "Rhythm matched.";
    } else {
      result.feedback = `${matched} of ${expected} gaps in time; listen again for the long and short notes.`;
    }
    return result;
  }

  // How well the accented taps pick out the downbeats, as F1 over precision
  // (accents that were downbeats) and recall (downbeats that were accented), so
  // the many correctly unaccented taps can't carry a stray accent to a pass.
  // `beats` gives each tap's beat number in the played pulse (beat 0 is a
  // downbeat); without it taps are numbered in order and every starting phase
  // is tried. Returns 0 when no tap was accented.
  function scoreAccents(accents, beatsPerBar, beats) {
    const n = accents.length;
    if (!n || !beatsPerBar) return 0;
    let numAccents = 0;
    for (let i = 0; i < n; i++) if (accents[i]) numAccents++;
    if (numAccents === 0) return 0;

    let best = 0;
    for (let r = 0; r < (beats ? 1 : beatsPerBar); r++) {
      let hits = 0, downbeats = 0;
      for (let i = 0; i < n; i++) {
        if (mod((beats ? beats[i] : i) - r, beatsPerBar) !== 0) continue;
        downbeats++;
        if (accents[i]) hits++;
      }
      if (!hits) continue;
      const precision = hits / numAccents;
      const recall = hits / downbeats;
      best = Math.max(best, 2 * precision * recall / (precision + recall));
    }
    return best;
  }

  // Where the taps sit against a pulse whose first beat sounds at `startMs`:
  // the circular mean of each tap's offset from its nearest beat, in beats, in
  // [-0.5, 0.5), and each tap's beat number once that offset is removed.
  function alignToPulse(taps, beatMs, startMs) {
    let sx = 0, sy = 0;
    taps.forEach(function (t) {
      const a = 2 * Math.PI * (t - startMs) / beatMs;
      sx += Math.cos(a); sy += Math.sin(a);
    });
    const offset = Math.atan2(sy, sx) / (2 * Math.PI);
    const beats = taps.map(function (t) { return Math.round((t - startMs) / beatMs - offset); });
    return { offset: offset, beats: beats };
  }

  // Accent F1 needed to pass: one missed downbeat in four bars of 4/4 passes,
  // a lone accent or accenting every other beat of 4/4 does not.
  const ACCENT_PASS = 0.75;

  // Largest mean tap offset from the beat, as a fraction of a beat, that still
  // counts as tapping with the pulse. Leaves room for output latency the
  // browser doesn't report; off-beat taps sit at half a beat.
  const PHASE_TOLERANCE = 0.3;

  // Smallest jump in velocity that counts as a deliberate change of touch.
  const ACCENT_VELOCITY_GAP = 10;

  // Split piano taps into strong and normal at the widest gap between their
  // sorted velocities. At least half the beats in any metre are weak, so a split
  // that leaves under a third of the taps below it is isolating a few stray soft
  // taps rather than separating accents, and is skipped. Entries that are null
  // (taps not from the piano) come back false. All false when no qualifying gap
  // reaches ACCENT_VELOCITY_GAP.
  function strongByVelocity(velocities) {
    const played = velocities.filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; });
    let threshold = Infinity;
    let widest = ACCENT_VELOCITY_GAP - 1;
    for (let i = 1; i < played.length; i++) {
      const gap = played[i] - played[i - 1];
      if (i >= played.length / 3 && gap > widest) {
        widest = gap;
        threshold = (played[i] + played[i - 1]) / 2;
      }
    }
    return velocities.map(function (v) { return v != null && v > threshold; });
  }

  // Grade a tap-along-the-pulse attempt.
  //   input.taps         array of tap timestamps (ms)
  //   input.accents      parallel booleans: which taps were the strong beat
  //   input.targetBeatMs the played pulse's beat period (for tempo accuracy)
  //   input.startMs      when the pulse's first downbeat sounded, on the taps'
  //                      clock (for phase, and to pin accents to its downbeats)
  //   input.beatsPerBar  bar length (for accent grading)
  // Returns component scores in [0,1] (tempoStability, tempoAccuracy, accent),
  // the taps' phase offset in beats, which components passed (`ok`), an overall
  // score, and a pass flag.
  // tempoAccuracy/phase/accent are null when the needed inputs are absent.
  // Accents are only graded over at least two bars of taps, the shortest span
  // that shows the accent recurring.
  function gradeTaps(input, opts) {
    input = input || {};
    opts = opts || {};
    const stabilityTol = opts.stabilityTol != null ? opts.stabilityTol : 0.18;
    const tempoTol = opts.tempoTol != null ? opts.tempoTol : 0.22;
    const minTaps = opts.minTaps != null ? opts.minTaps : 4;
    const passStability = opts.passStability != null ? opts.passStability : 0.5;
    const phaseTol = opts.phaseTol != null ? opts.phaseTol : PHASE_TOLERANCE;
    const passAccent = opts.passAccent != null ? opts.passAccent : ACCENT_PASS;

    const taps = (input.taps || []).slice().sort(function (a, b) { return a - b; });
    const accents = input.accents || null;
    const targetBeatMs = input.targetBeatMs;
    const startMs = input.startMs;
    const beatsPerBar = input.beatsPerBar || null;

    const result = {
      tapCount: taps.length,
      meanIOI: null,
      bpm: null,
      cv: null,
      tempoStability: 0,
      tempoAccuracy: null,
      phase: null,
      accent: null,
      ok: { stability: false, tempo: true, phase: true, accent: true },
      overall: 0,
      pass: false,
      feedback: "",
    };

    const iois = toIOIs(taps);
    if (iois.length < Math.max(1, minTaps - 1)) {
      result.feedback = "Not enough taps. Tap along for the whole pulse.";
      return result;
    }

    let mean = 0;
    for (let i = 0; i < iois.length; i++) mean += iois[i];
    mean /= iois.length;
    result.meanIOI = mean;
    result.bpm = mean > 0 ? 60000 / mean : null;

    let variance = 0;
    for (let i = 0; i < iois.length; i++) variance += (iois[i] - mean) * (iois[i] - mean);
    variance /= iois.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
    result.cv = cv;
    result.tempoStability = clamp01(1 - cv / stabilityTol);

    if (targetBeatMs) {
      const err = Math.abs(mean - targetBeatMs) / targetBeatMs;
      result.tempoAccuracy = clamp01(1 - err / tempoTol);
    }

    let beats = null;
    if (targetBeatMs && startMs != null) {
      const aligned = alignToPulse(taps, targetBeatMs, startMs);
      result.phase = aligned.offset;
      beats = aligned.beats;
    }

    const gradeAccents = accents && beatsPerBar && accents.length === taps.length;
    const tooFewBars = gradeAccents && taps.length < 2 * beatsPerBar;
    if (gradeAccents) result.accent = tooFewBars ? 0 : scoreAccents(accents, beatsPerBar, beats);

    const parts = [result.tempoStability];
    if (result.tempoAccuracy != null) parts.push(result.tempoAccuracy);
    if (result.accent != null) parts.push(result.accent);
    let overall = 0;
    for (let i = 0; i < parts.length; i++) overall += parts[i];
    result.overall = overall / parts.length;

    const ok = result.ok;
    ok.stability = result.tempoStability >= passStability;
    ok.tempo = result.tempoAccuracy == null || result.tempoAccuracy >= 0.4;
    ok.phase = result.phase == null || Math.abs(result.phase) <= phaseTol;
    ok.accent = result.accent == null || result.accent >= passAccent;
    result.pass = ok.stability && ok.tempo && ok.phase && ok.accent;

    if (result.pass) {
      result.feedback = "Steady pulse, well placed.";
    } else if (!ok.stability) {
      result.feedback = "Uneven tapping. Keep the gaps between taps equal.";
    } else if (tooFewBars) {
      result.feedback = "Keep tapping for at least two bars so the strong beat can repeat.";
    } else if (!ok.phase) {
      result.feedback = "Your taps fell between the beats. Tap exactly with each beat you hear.";
    } else if (!ok.accent) {
      result.feedback = "Accent the first beat of each bar, and only that beat.";
    } else {
      result.feedback = "Close. Match the pulse tempo more exactly.";
    }
    return result;
  }

  const api = { detectOnsets, gradeClap, gradeTaps, scoreAccents, strongByVelocity, toIOIs };

  global.MTT = global.MTT || {};
  global.MTT.rhythmGrade = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
