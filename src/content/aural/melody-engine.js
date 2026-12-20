/* content/aural/melody-engine.js - a seeded, spec-constrained melodic stimulus
 * engine.
 *
 * The aural tasks that sing, compare or describe a phrase draw it from here
 * rather than from a fixed bank, which learners would memorise long before
 * the skill is trained: seeded RNG in, a schema-valid melody out, constrained
 * by a per-grade spec that mirrors the exam-board requirements (key set, mode, range in scale
 * degrees, rhythm palette, maximum leap, start/end anchoring).
 *
 * Everything is threaded through the passed rng, so validate-content and the
 * generator tests keep their determinism guarantees.
 *
 * A `spec` looks like:
 *   {
 *     keys: ["C", "G", "F"],            // major key centres; one is chosen per call
 *     minorKeys: ["A", "E", "D"],       // optional; the key is drawn from here
 *                                        // instead of `keys` whenever the mode
 *                                        // resolves to minor, so a spec can offer
 *                                        // different major and minor key centres
 *                                        // (e.g. flat majors without their
 *                                        // out-of-range parallel minors).
 *     mode: "major" | "minor" | "either",
 *     range: { above: 2, below: 0 },    // scale degrees relative to the tonic
 *     bars: 2, beatsPerBar: 4,
 *     rhythmPalette: [[1,1,1,1], [2,1,1]], // per-bar duration patterns (beats)
 *     rhythms: [[1, 0.5, 0.5], [2]],    // optional: the rhythm bar by bar,
 *                                        // in place of rhythmPalette
 *     maxLeap: 2,                       // largest jump, in scale degrees;
 *                                        // smaller leaps are likelier, and
 *                                        // none is a tritone
 *     startsOn: "tonic" | "mediant" | "dominant" | "free" | ["tonic","mediant"],
 *     endsOn: "tonic" | "free",
 *     leap: { from: -3, to: 0, chance: 0.5 }, // optional: the ONE exception to
 *                                        // maxLeap allowed - a jump straight
 *                                        // from degree `from` to degree `to`
 *                                        // whenever the walk lands on `from`.
 *   }
 *
 * generateMelody returns:
 *   { key, mode, tonicMidi, notes: [midi...], durations: [beats...],
 *     degrees: [scaleDegree...], bars, beatsPerBar }
 * where notes.length === durations.length === degrees.length.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";

const MAJOR_STEPS = M.scaleOffsets("major");
const MINOR_STEPS = M.scaleOffsets("naturalMinor");
const START_DEGREE = { tonic: 0, mediant: 2, dominant: 4 };

// Semitone offset of an integer scale degree (0 = tonic) in the given mode,
// for any degree including negatives and those beyond one octave.
function degreeSemitone(deg, mode) {
  const steps = mode === "minor" ? MINOR_STEPS : MAJOR_STEPS;
  const oct = Math.floor(deg / 7);
  const idx = ((deg % 7) + 7) % 7;
  return oct * 12 + steps[idx];
}

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

const LEAP_SIZES = [2, 3, 4, 5, 6, 7];

function isTritone(a, b, mode) {
  return Math.abs(degreeSemitone(b, mode) - degreeSemitone(a, mode)) % 12 === 6;
}

function startDegree(startsOn, rng, min, max) {
  const choice = Array.isArray(startsOn) ? rng.pick(startsOn) : (startsOn || "tonic");
  if (choice === "free") return rng.int(min, max);
  return START_DEGREE[choice] != null ? START_DEGREE[choice] : 0;
}

// A constrained random walk over scale degrees. Mostly stepwise, with the
// occasional leap up to maxLeap that then steps back the other way (a natural
// melodic tendency), bounded by the range, starting on the requested degree
// and - when endsOn is "tonic" - steered so the phrase can still reach the
// tonic in the notes that remain without ever exceeding maxLeap.
//
// spec.leap adds a single named exception to maxLeap: whenever the walk is
// sitting exactly on degree `leap.from`, the next note may jump straight to
// `leap.to` instead of moving by the usual step/leap rule (e.g. the rising
// dominant-to-tonic 4th permitted in exam-board grade 5+ sight-singing, where
// every other interval must be a step).
function walkDegrees(rng, n, spec, mode) {
  const below = (spec.range && spec.range.below) || 0;
  const above = (spec.range && spec.range.above != null) ? spec.range.above : 2;
  const min = -below, max = above;
  const maxLeap = spec.maxLeap || 1;
  const endTonic = spec.endsOn !== "free";
  const leap = spec.leap;

  const degs = [clamp(startDegree(spec.startsOn, rng, min, max), min, max)];
  for (let i = 1; i < n; i++) {
    if (endTonic && i === n - 1) { degs.push(0); break; } // land on the tonic
    const prev = degs[i - 1];
    if (leap && prev === leap.from) {
      // Once sitting on the leap's departure point, a stepwise move away
      // from it is only safe if the tonic remains reachable afterwards
      // (within maxLeap per remaining note); otherwise the leap - the only
      // way left to close the distance - must fire now rather than being
      // left to chance.
      const remaining = (n - 1) - i;
      const bestStep = prev + Math.sign(0 - prev);
      const mustLeap = endTonic && Math.abs(bestStep) > remaining * maxLeap;
      if (mustLeap || rng.bool(leap.chance != null ? leap.chance : 0.4)) {
        degs.push(clamp(leap.to, min, max));
        continue;
      }
    }
    const lastMove = i >= 2 ? degs[i - 1] - degs[i - 2] : 0;
    let move;
    if (Math.abs(lastMove) >= 2) {
      move = -Math.sign(lastMove); // step back after a leap
    } else {
      const canLeap = maxLeap >= 2 && rng.bool(0.25);
      const size = canLeap ? rng.pickWeighted(LEAP_SIZES.slice(0, maxLeap - 1), (s) => 1 / (s - 1)) : 1;
      move = (rng.bool() ? 1 : -1) * size;
    }
    let next = clamp(prev + move, min, max);
    if (next === prev) next = clamp(prev + (rng.bool() ? 1 : -1), min, max);
    // Reachability: with R steps left to reach the tonic, the note must stay
    // within R*maxLeap of it, or the closing step would have to be a bigger
    // leap than allowed. Pull it back toward the tonic when it strays too far
    // - unless it has landed exactly on the leap exception's departure
    // point, which is allowed to sit outside that bound since the named
    // leap (not a stepwise close) can cover the remaining distance.
    if (endTonic && !(leap && next === leap.from)) {
      const bound = ((n - 1) - i) * maxLeap;
      if (next > bound) next = bound;
      else if (next < -bound) next = -bound;
    }
    // A step toward the tonic never forms a tritone, and keeps the tonic
    // reachable whenever the bound above did.
    if (isTritone(prev, next, mode)) next = prev - Math.sign(prev);
    degs.push(next);
  }
  return degs;
}

// Pick a rhythm: the spec's own bar-by-bar rhythms, or one per-bar pattern per
// bar, concatenated. When neither is given, fall back to an isochronous bar of
// crotchets.
function chooseRhythm(rng, spec) {
  if (spec.rhythms) return spec.rhythms.flat();
  const bars = spec.bars || 1;
  const beatsPerBar = spec.beatsPerBar || 4;
  const palette = (spec.rhythmPalette && spec.rhythmPalette.length)
    ? spec.rhythmPalette
    : [Array(beatsPerBar).fill(1)];
  const durations = [];
  for (let b = 0; b < bars; b++) durations.push(...rng.pick(palette));
  return durations;
}

// Shift the whole phrase by octaves so it sits within a comfortable singing
// register (roughly G3-G5), keeping every note's pitch class and the melody's
// shape intact.
function fitRegister(notes) {
  const LOW = 55, HIGH = 79; // G3 .. G5
  const out = notes.slice();
  let guard = 0;
  while (Math.max(...out) > HIGH && guard++ < 4) for (let i = 0; i < out.length; i++) out[i] -= 12;
  guard = 0;
  while (Math.min(...out) < LOW && guard++ < 4) for (let i = 0; i < out.length; i++) out[i] += 12;
  return out;
}

function generateMelody(rng, spec) {
  const mode = spec.mode === "either" ? (rng.bool() ? "major" : "minor") : (spec.mode || "major");
  const keyList = (mode === "minor" && spec.minorKeys) ? spec.minorKeys : spec.keys;
  const key = rng.pick(keyList);
  const durations = chooseRhythm(rng, spec);
  const n = durations.length;
  const degrees = walkDegrees(rng, n, spec, mode);
  const tonicMidi = 60 + M.pitchClass(key);
  let notes = degrees.map((d) => tonicMidi + degreeSemitone(d, mode));
  notes = fitRegister(notes);
  return {
    key: key, mode: mode, tonicMidi: tonicMidi,
    notes: notes, durations: durations, degrees: degrees,
    bars: spec.rhythms ? spec.rhythms.length : (spec.bars || 1), beatsPerBar: spec.beatsPerBar || 4,
  };
}

// Produce a one-note variant of a generated melody for the spot-the-change
// task. The change sits in the first or last two notes, and is either a
// diatonic-step pitch change (up or down) or, when allowRhythm is set, a
// lengthen/shorten of one note's duration. Short phrases narrow both windows
// so they never share a note: a changed middle note of three would fit both
// "beginning" and "end".
function generateChange(rng, melody, opts) {
  opts = opts || {};
  const n = melody.notes.length;
  const position = rng.bool() ? "beginning" : "end";
  const span = Math.max(1, Math.min(2, Math.floor(n / 2)));
  const idx = position === "beginning" ? rng.int(0, span - 1) : n - 1 - rng.int(0, span - 1);

  const isRhythm = !!opts.allowRhythm && rng.bool();
  if (isRhythm) {
    const durations = melody.durations.slice();
    const longer = rng.bool();
    durations[idx] = longer ? durations[idx] * 2 : durations[idx] / 2;
    return {
      kind: "rhythm", position: position, index: idx, longer: longer,
      original: { notes: melody.notes.slice(), durations: melody.durations.slice() },
      modified: { notes: melody.notes.slice(), durations: durations },
    };
  }

  // Diatonic-step pitch change: move that note one scale degree up or down.
  const below = -3, above = 10; // generous bounds; we only shift by one degree
  let dir = rng.bool() ? 1 : -1;
  let newDeg = clamp(melody.degrees[idx] + dir, below, above);
  if (newDeg === melody.degrees[idx]) { dir = -dir; newDeg = melody.degrees[idx] + dir; }
  const offset = degreeSemitone(newDeg, melody.mode) - degreeSemitone(melody.degrees[idx], melody.mode);
  const notes = melody.notes.slice();
  notes[idx] = notes[idx] + offset;
  return {
    kind: "pitch", position: position, index: idx, direction: dir > 0 ? "up" : "down",
    original: { notes: melody.notes.slice(), durations: melody.durations.slice() },
    modified: { notes: notes, durations: melody.durations.slice() },
  };
}

// Consonant harmonic intervals, in semitones (ignoring octave doublings):
// minor/major 3rd, perfect 5th, minor/major 6th, octave. Perfect consonances
// (5th, octave/unison) are tracked separately so parallels can be forbidden.
const CONSONANT_SEMIS = [3, 4, 7, 8, 9, 12];
const PERFECT_SEMIS = new Set([0, 7, 12]);

function scalePcSet(key, mode) {
  const steps = mode === "minor" ? MINOR_STEPS : MAJOR_STEPS;
  const tonic = M.pitchClass(key);
  return new Set(steps.map((s) => (tonic + s) % 12));
}

// Build a genuinely independent companion line for a generated melody: a
// first-species-style counterpoint where every note forms a consonance with
// the melody, the companion stays diatonic, and parallel perfect 5ths/octaves
// are forbidden (so the two lines are not locked in parallel thirds).
// `direction` places it below (default) or above. `maxRange` (semitones)
// keeps the whole line within that span wherever a consonant, in-key note
// allows it.
function generateCompanion(rng, melody, opts) {
  opts = opts || {};
  const below = opts.direction !== "above";
  const pcs = scalePcSet(melody.key, melody.mode);
  const line = [];
  let prevInterval = null;
  let prevCompanion = null;
  for (let i = 0; i < melody.notes.length; i++) {
    const t = melody.notes[i];
    // Candidate companion pitches a consonant interval below (or above) that
    // are in key.
    const inKey = [];
    for (const s of CONSONANT_SEMIS) {
      const c = below ? t - s : t + s;
      if (pcs.has(((c % 12) + 12) % 12)) inKey.push({ midi: c, semi: s });
    }
    const withinRange = opts.maxRange == null ? inKey : inKey.filter((cand) =>
      Math.max(cand.midi, ...line) - Math.min(cand.midi, ...line) <= opts.maxRange);
    const cands = withinRange.length ? withinRange : inKey;
    if (!cands.length) { line.push(below ? t - 12 : t + 12); prevInterval = 12; prevCompanion = line[i]; continue; }
    const scored = cands.map(function (cand) {
      let score = rng.float(0, 1);
      // Prefer imperfect consonances (3rds/6ths) for independence and colour.
      if (!PERFECT_SEMIS.has(cand.semi)) score += 1.5;
      // Prefer contrary/oblique motion between the two lines.
      if (i > 0) {
        const tMove = Math.sign(t - melody.notes[i - 1]);
        const cMove = Math.sign(cand.midi - prevCompanion);
        if (tMove !== 0 && cMove !== 0 && tMove !== cMove) score += 1.0; // contrary
        else if (cMove === 0 || tMove === 0) score += 0.5;               // oblique
        // Forbid parallel perfect consonances (same perfect interval, similar motion).
        if (PERFECT_SEMIS.has(cand.semi) && PERFECT_SEMIS.has(prevInterval) &&
            cand.semi === prevInterval && tMove === cMove && tMove !== 0) {
          score -= 10;
        }
      }
      return { cand: cand, score: score };
    }).sort(function (a, b) { return b.score - a.score; });
    const chosen = scored[0].cand;
    line.push(chosen.midi);
    prevInterval = chosen.semi;
    prevCompanion = chosen.midi;
  }
  return line;
}

const api = {
  generateMelody: generateMelody,
  generateChange: generateChange,
  generateCompanion: generateCompanion,
  fitRegister: fitRegister,
  scalePcSet: scalePcSet,
  CONSONANT_SEMIS: CONSONANT_SEMIS,
  degreeSemitone: degreeSemitone,
};

export default api;
