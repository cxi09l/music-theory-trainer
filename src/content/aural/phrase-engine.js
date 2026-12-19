/* content/aural/phrase-engine.js - harmonised phrases for contextual aural
 * questions.
 *
 * generatePhrase(rng, spec) returns a short piece: a tune over a chord
 * accompaniment, in a key and metre, that opens on the tonic chord and ends on
 * a chosen cadence. Eight-bar phrases are a period: four bars ending on an
 * imperfect cadence, answered by four ending on the chosen one. The result is
 * a score for content/aural/performance.js plus the facts a property test
 * needs to check it (key, mode, metre, chords per bar, cadence, melody).
 *
 * A `spec` looks like:
 *   {
 *     keys: ["C", "G"], minorKeys: ["A", "E"], mode: "major" | "minor" | "either",
 *     metre: "2/4" | "3/4" | "4/4" | "6/8",
 *     bars: 4 | 8,
 *     cadence: "perfect" | "imperfect" | "interrupted" | "plagal",
 *     accompaniment: "block" | "waltz" | "march" | "alberti" | "compound" | "none",
 *     plan: [1, 4, { degree: 5, seventh: true }, { degree: 1, inversion: 1 }],
 *     key: "D", mode: "minor",          // a fixed key instead of keys/minorKeys
 *     startNear: 67,                    // the tune's first note lies near this
 *   }
 * Only `keys` (or `key`) is required. A plan gives the chord of every bar and
 * replaces the stock progression for the cadence; its chords may add a 7th
 * or stand in first (1), second (2) or third (3) inversion. The accompaniment defaults to the usual pattern
 * for the metre (waltz in 3/4, a quaver lilt in 6/8, bass-chord in 2/4 and
 * 4/4).
 *
 * Minor keys take V and its leading note from the harmonic minor, and a tune
 * that climbs from the 6th to the raised 7th raises the 6th too (the melodic
 * minor), so no augmented 2nd appears in the melody.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";

const MAJOR = M.scaleOffsets("major");
const NATURAL_MINOR = M.scaleOffsets("naturalMinor");

const METRES = {
  "2/4": { beatsPerBar: 2, beatUnit: 1 },
  "3/4": { beatsPerBar: 3, beatUnit: 1 },
  "4/4": { beatsPerBar: 4, beatUnit: 1 },
  "6/8": { beatsPerBar: 2, beatUnit: 1.5 },
};

// One-bar tune rhythms per metre, in crotchet beats. Each starts with a note
// on the downbeat, so the bar's first beat is always sounded.
const RHYTHMS = {
  "2/4": [[1, 1], [0.5, 0.5, 1], [1, 0.5, 0.5], [1.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  "3/4": [[1, 1, 1], [2, 1], [1, 0.5, 0.5, 1], [1.5, 0.5, 1], [1, 2]],
  "4/4": [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [1.5, 0.5, 1, 1], [0.5, 0.5, 1, 1, 1], [1, 0.5, 0.5, 2]],
  "6/8": [[1, 0.5, 1, 0.5], [1.5, 1.5], [0.5, 0.5, 0.5, 1.5], [1.5, 1, 0.5], [1, 0.5, 0.5, 0.5, 0.5]],
};

const DEFAULT_ACCOMPANIMENT = { "2/4": "march", "3/4": "waltz", "4/4": "march", "6/8": "compound" };

// Chords per bar for a four-bar phrase ending on each cadence, as scale
// degrees (1 = tonic). The last two entries are the cadence.
const PLANS = {
  perfect: [[1, 4, 5, 1], [1, 6, 5, 1], [1, 2, 5, 1], [1, 4, 5, 1]],
  imperfect: [[1, 4, 1, 5], [1, 6, 4, 5], [1, 2, 1, 5], [1, 4, 2, 5]],
  interrupted: [[1, 4, 5, 6], [1, 2, 5, 6], [1, 6, 5, 6]],
  plagal: [[1, 5, 4, 1], [1, 6, 4, 1], [1, 2, 4, 1]],
};

const MELODY_LOW = 62, MELODY_HIGH = 79;

// Semitones above the tonic of scale degree `deg` (0-based, any octave).
function degreeOffset(deg, mode, raised) {
  const steps = mode === "minor" ? NATURAL_MINOR : MAJOR;
  const idx = ((deg % 7) + 7) % 7;
  const oct = Math.floor(deg / 7);
  let semis = steps[idx];
  if (mode === "minor" && raised && raised.has(idx)) semis += 1;
  return oct * 12 + semis;
}

// Pitch classes of the triad on a 1-based scale degree. V in a minor key is
// major (its 3rd is the raised 7th).
function chordPitchClasses(tonicPc, mode, degree, seventh) {
  const root = degree - 1;
  const raised = mode === "minor" && degree === 5 ? new Set([6]) : null;
  return (seventh ? [0, 2, 4, 6] : [0, 2, 4]).map((k) => (tonicPc + degreeOffset(root + k, mode, raised)) % 12);
}

const asChord = (c) => (typeof c === "number" ? { degree: c, seventh: false, inversion: 0 } : Object.assign({ seventh: false, inversion: 0 }, c));

function pcOf(midi) { return ((midi % 12) + 12) % 12; }

// The in-key MIDI notes between lo and hi, ascending, each tagged with its
// scale degree (0-6). In a minor key the raised 6th and 7th are included
// only when `minorRaised` is set.
function keyNotes(tonicPc, mode, lo, hi, minorRaised) {
  const out = [];
  for (let m = lo; m <= hi; m++) {
    const rel = pcOf(m - tonicPc);
    const steps = mode === "minor" ? NATURAL_MINOR : MAJOR;
    let deg = steps.indexOf(rel);
    if (deg === -1 && minorRaised && mode === "minor") {
      if (rel === 9) deg = 5;
      else if (rel === 11) deg = 6;
    } else if (deg !== -1 && minorRaised && mode === "minor" && (deg === 5 || deg === 6)) {
      deg = -1;
    }
    if (deg !== -1) out.push({ midi: m, deg });
  }
  return out;
}

// A minor key's supertonic triad is diminished, so a minor plan takes iv
// wherever a major plan takes ii.
function plannedChords(rng, cadence, bars, mode) {
  const plan = bars === 4 ? rng.pick(PLANS[cadence]) : rng.pick(PLANS.imperfect).concat(rng.pick(PLANS[cadence]));
  return mode === "minor" ? plan.map((d) => (d === 2 ? 4 : d)) : plan.slice();
}

function romanFor(key, mode, degree) {
  return mode === "minor" && degree === 5 ? "V" : M.romanNumeral(key, mode, degree);
}

// A motif opens the phrase and returns at its midpoint, the bars between
// vary, and each cadence is a note held for the whole bar.
function barRhythms(rng, metre, bars) {
  const palette = RHYTHMS[metre];
  const barLen = METRES[metre].beatsPerBar * METRES[metre].beatUnit;
  const motif = rng.pick(palette);
  const out = [];
  for (let b = 0; b < bars; b++) {
    if (b % 4 === 3) out.push([barLen]);
    else if (b % 2 === 0) out.push(motif.slice());
    else out.push(rng.pick(palette).slice());
  }
  return out;
}

// The tune: chord tones on every beat, stepwise notes between beats, ending
// on the note the cadence asks for.
function composeMelody(rng, tonicPc, mode, chords, rhythms, metre, cadence, startNear) {
  const { beatUnit } = METRES[metre];
  const plain = keyNotes(tonicPc, mode, MELODY_LOW, MELODY_HIGH, false);
  const raisedNotes = keyNotes(tonicPc, mode, MELODY_LOW, MELODY_HIGH, true);
  const notes = [];
  const durations = [];
  const chordPcs = [];
  const bars = chords.length;
  let prev = startNear == null ? null : startNear;
  rhythms.forEach(function (rhythm, b) {
    const { degree, seventh } = chords[b];
    const pcs = chordPitchClasses(tonicPc, mode, degree, seventh);
    const overDominant = mode === "minor" && degree === 5;
    const pool = overDominant ? plain.filter((n) => n.deg !== 6).concat(raisedNotes.filter((n) => n.deg === 6)) : plain;
    let pos = 0;
    rhythm.forEach(function (dur, i) {
      const onBeat = Math.abs(pos / beatUnit - Math.round(pos / beatUnit)) < 1e-6;
      const isLast = b === bars - 1 && i === rhythm.length - 1;
      const endsHalf = bars === 8 && b === 3 && i === rhythm.length - 1;
      let cands;
      if (isLast) cands = finalNotes(pool, tonicPc, mode, cadence, pcs);
      else if (endsHalf) cands = pool.filter((n) => pcs.indexOf(pcOf(n.midi)) !== -1);
      else if (onBeat) cands = pool.filter((n) => pcs.indexOf(pcOf(n.midi)) !== -1);
      else cands = pool;
      const chosen = nearest(rng, cands, prev, onBeat ? 5 : 2);
      notes.push(chosen.midi);
      durations.push(dur);
      chordPcs.push(pcs);
      prev = chosen.midi;
      pos += dur;
    });
  });
  return { notes, durations, chordPcs };
}

// The tune's last note: the tonic after V-I or IV-I; a note of the V chord
// at an imperfect cadence; the tonic over vi at an interrupted cadence, where
// the tune resolves but the harmony does not.
function finalNotes(pool, tonicPc, mode, cadence, pcs) {
  if (cadence === "imperfect") return pool.filter((n) => pcs.indexOf(pcOf(n.midi)) !== -1);
  return pool.filter((n) => pcOf(n.midi) === tonicPc);
}

// A candidate near the previous note: within `maxLeap` semitones when one
// exists, a step preferred, and never the same note twice running unless it
// is the only choice.
function nearest(rng, cands, prev, maxLeap) {
  if (prev == null) {
    const mid = cands.filter((n) => n.midi >= 64 && n.midi <= 74);
    return rng.pick(mid.length ? mid : cands);
  }
  const moved = cands.filter((n) => n.midi !== prev);
  const pool = moved.length ? moved : cands;
  const close = pool.filter((n) => Math.abs(n.midi - prev) <= maxLeap);
  const choices = close.length ? close : pool.slice().sort((a, b) => Math.abs(a.midi - prev) - Math.abs(b.midi - prev)).slice(0, 1);
  const steps = choices.filter((n) => Math.abs(n.midi - prev) <= 2);
  return rng.pick(steps.length && rng.bool(0.6) ? steps : choices);
}

// The melodic minor: a minor tune's 6th and 7th rise a semitone when the
// line climbs through them and stay natural on the way down, except where
// the natural note belongs to the chord underneath. A climb is judged by the
// next note, and the natural 7th never stands next to the raised one.
function melodicMinor(notes, chordPcs, tonicPc, mode) {
  if (mode !== "minor") return notes;
  const out = notes.slice();
  for (let i = 0; i < out.length - 1; i++) {
    const rel = pcOf(out[i] - tonicPc);
    if (rel !== 8 && rel !== 10) continue;
    const climbs = out[i + 1] > out[i] && out[i + 1] - out[i] <= 3;
    const chordTone = chordPcs[i].indexOf(pcOf(out[i])) !== -1;
    const besideRaised = rel === 10 && (pcOf(out[i + 1] - tonicPc) === 11 || (i > 0 && pcOf(out[i - 1] - tonicPc) === 11));
    if ((climbs && !chordTone) || besideRaised) out[i] += 1;
  }
  return out;
}

// Scale-degree number (tonic 0, counting up through octaves) of an in-key
// note, or null for a note outside the key. A minor key accepts both forms
// of its 6th and 7th.
const DEGREE_OF = {
  major: { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 },
  minor: { 0: 0, 2: 1, 3: 2, 5: 3, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6 },
};
const INTERVAL_SEMIS = { 0: [0], 1: [1, 2], 2: [3, 4], 3: [5], 4: [7], 5: [8, 9], 7: [12] };

function absoluteDegree(midi, tonicPc, mode) {
  const rel = midi - tonicPc;
  const deg = DEGREE_OF[mode][pcOf(rel)];
  return deg == null ? null : Math.floor(rel / 12) * 7 + deg;
}

// Melodic intervals a singer or listener would hear as faults: a note
// outside the key, a chromatic step between two forms of one degree, an
// augmented or diminished interval, a 7th, or a leap wider than an octave.
// Returns a description of each.
function melodicFaults(notes, tonicPc, mode) {
  const faults = [];
  notes.forEach(function (n, i) {
    if (absoluteDegree(n, tonicPc, mode) == null) faults.push(`note ${i} is outside the key`);
  });
  for (let i = 1; i < notes.length; i++) {
    const a = absoluteDegree(notes[i - 1], tonicPc, mode);
    const b = absoluteDegree(notes[i], tonicPc, mode);
    if (a == null || b == null) continue;
    const steps = Math.abs(b - a);
    const semis = Math.abs(notes[i] - notes[i - 1]);
    const allowed = INTERVAL_SEMIS[steps];
    if (!allowed || allowed.indexOf(semis) === -1) faults.push(`notes ${i - 1}-${i}: ${steps} steps, ${semis} semitones`);
  }
  return faults;
}

// Bass and inner chord notes for one bar.
// The bass sounds the chord's root, or its 3rd, 5th or 7th in inversion; the
// inner notes are the chord in close position under the tune.
function voiceChord(tonicPc, mode, chord, below) {
  const pcs = chordPitchClasses(tonicPc, mode, chord.degree, chord.seventh);
  let bass = 36 + pcs[chord.inversion || 0];
  while (bass < 41) bass += 12;
  while (bass > 52) bass -= 12;
  const ceiling = Math.min(below - 3, 67);
  const inner = [];
  for (let m = ceiling; m >= 52 && inner.length < pcs.length; m--) {
    if (pcs.indexOf(pcOf(m)) !== -1) inner.unshift(m);
  }
  return { bass, inner, pcs };
}

function accompanimentEvents(pattern, voicing, barStart, metre) {
  const { beatsPerBar, beatUnit } = METRES[metre];
  const barLen = beatsPerBar * beatUnit;
  const { bass, inner } = voicing;
  const ev = (at, beats, notes, voice) => ({ at: barStart + at, beats, notes, voice });
  switch (pattern) {
    case "none": return [];
    case "block": return [ev(0, barLen, [bass], "bass"), ev(0, barLen, inner, "inner")];
    case "waltz": {
      const out = [ev(0, beatUnit, [bass], "bass")];
      for (let b = 1; b < beatsPerBar; b++) out.push(ev(b * beatUnit, beatUnit, inner, "inner"));
      return out;
    }
    case "compound": {
      const out = [];
      for (let b = 0; b < beatsPerBar; b++) {
        out.push(ev(b * 1.5, 1, [bass], "bass"));
        out.push(ev(b * 1.5 + 1, 0.5, inner, "inner"));
      }
      return out;
    }
    case "alberti": {
      const [low, mid, high] = inner.length === 3 ? inner : [inner[0], inner[1] || inner[0], inner[inner.length - 1]];
      const out = [ev(0, barLen, [bass], "bass")];
      const figure = [low, high, mid, high];
      for (let q = 0; q < barLen * 2; q++) out.push(ev(q * 0.5, 0.5, [figure[q % 4]], "inner"));
      return out;
    }
    default: { // march: bass on the strong beats, chord on the others
      const out = [];
      for (let b = 0; b < beatsPerBar; b++) {
        out.push(b % 2 === 0 ? ev(b * beatUnit, beatUnit, [bass], "bass") : ev(b * beatUnit, beatUnit, inner, "inner"));
      }
      return out;
    }
  }
}

function chooseKey(rng, spec) {
  if (spec.key) return { key: spec.key, mode: spec.mode === "minor" ? "minor" : "major" };
  const mode = spec.mode === "either" ? (rng.bool() ? "major" : "minor") : (spec.mode || "major");
  const list = mode === "minor" && spec.minorKeys ? spec.minorKeys : spec.keys;
  return { key: rng.pick(list), mode };
}

function generatePhrase(rng, spec) {
  const { key, mode } = chooseKey(rng, spec);
  const metre = spec.metre || "4/4";
  const { beatsPerBar, beatUnit } = METRES[metre];
  const barLen = beatsPerBar * beatUnit;
  const bars = spec.plan ? spec.plan.length : (spec.bars || 4);
  const cadence = spec.cadence || "perfect";
  const pattern = spec.accompaniment || DEFAULT_ACCOMPANIMENT[metre];
  const tonicPc = M.pitchClass(key);
  const chords = (spec.plan || plannedChords(rng, cadence, bars, mode)).map(asChord);
  const rhythms = barRhythms(rng, metre, bars);
  let tune;
  for (let attempt = 0; attempt < 60; attempt++) {
    tune = composeMelody(rng, tonicPc, mode, chords, rhythms, metre, cadence, spec.startNear);
    tune.notes = melodicMinor(tune.notes, tune.chordPcs, tonicPc, mode);
    if (!melodicFaults(tune.notes, tonicPc, mode).length) break;
  }

  const events = [];
  let at = 0;
  tune.notes.forEach(function (n, i) {
    events.push({ at, beats: tune.durations[i], notes: [n], voice: "melody" });
    at += tune.durations[i];
  });
  const lowestByBar = [];
  let first = 0;
  rhythms.forEach(function (r, b) {
    lowestByBar[b] = Math.min(...tune.notes.slice(first, first + r.length));
    first += r.length;
  });
  const voicings = chords.map((c, b) => voiceChord(tonicPc, mode, c, lowestByBar[b]));
  voicings.forEach(function (v, b) {
    const barPattern = b === bars - 1 && pattern !== "none" ? "block" : pattern;
    events.push(...accompanimentEvents(barPattern, v, b * barLen, metre));
  });

  return {
    key, mode, metre, beatsPerBar, beatUnit, bars, cadence,
    tonicPc,
    chords: chords.map((c, b) => Object.assign({ bar: b, roman: romanFor(key, mode, c.degree), pcs: voicings[b].pcs, bass: voicings[b].bass }, c)),
    melody: { notes: tune.notes, durations: tune.durations, chordPcs: tune.chordPcs },
    events,
  };
}

const api = { generatePhrase, melodicFaults, absoluteDegree, chordPitchClasses, METRES, RHYTHMS, PLANS };

export default api;
