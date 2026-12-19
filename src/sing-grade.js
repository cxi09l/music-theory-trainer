/* sing-grade.js - pure analysis of a sung phrase for echo, memory and
 * sight-singing tasks. No Web Audio, no DOM: pitch-detector frames in, notes and
 * component scores out, so the grading can be unit-tested without a microphone.
 *
 *   segment(frames, n, opts)      fixed-rate pitch frames -> n notes with onsets
 *   grade(notes, target, opts)    notes vs target: pitch, intervals, rhythm, landing
 *
 * Frames are the detector's readings in arrival order, one every `hopMs`, so a
 * frame's index is its timestamp. A frame's `midi` may be fractional (the exact
 * detected pitch), and pitch is graded on that exact value. Rhythm is judged on
 * inter-onset intervals (when each note starts relative to the next), not on
 * how long the last note is held, because singers end phrases by trailing off.
 *
 * Public surface: global `MTT.singGrade`.
 */
(function (global) {
  "use strict";

  const DEFAULTS = Object.freeze({
    hopMs: 80,
    minClarity: 0.78,
    // A clarity this high with no usable pitch still means "something was
    // sung"; below it the take is treated as silence.
    voicedClarity: 0.5,
    splitSemitones: 1.5,
    minNoteFrames: 2,
    rhythmTolerance: 0.25,
    passFraction: 0.8,
    rhythmPassFraction: 0.75,
  });

  // Pitches within this many semitones of the target count as spot on; further
  // out, up to the task's tolerance, they pass but are reported as sharp or flat.
  const MATCH_SEMITONES = 0.25;
  // In semitones; under one, so a major interval sung minor doesn't count.
  const INTERVAL_TOLERANCE = 0.75;

  // Default pitch tolerance in semitones: nothing nearer another note passes.
  const DEFAULT_TOLERANCE = 0.5;

  const WEIGHTS_TIMED = { pitch: 0.4, intervals: 0.2, rhythm: 0.3, final: 0.1 };
  const WEIGHTS_UNTIMED = { pitch: 0.6, intervals: 0.25, rhythm: 0, final: 0.15 };

  function opt(opts, key) {
    return opts && opts[key] != null ? opts[key] : DEFAULTS[key];
  }

  function median(xs) {
    const s = xs.slice().sort(function (a, b) { return a - b; });
    return s[Math.floor(s.length / 2)];
  }

  function groupMidi(g) {
    return median(g.map(function (f) { return f.midi; }));
  }

  // Split frames into exactly `n` notes. Returns `{ notes, reason }`: notes is
  // an array of `{ midi, onsetMs, endMs }`, or null with reason "silent" (no
  // voice heard), "unclear" (voice heard but no stable pitch) or "short" (some
  // pitch, but fewer clear frames than notes).
  //
  // A note boundary is a pitch jump or an unclear frame (the consonant or breath
  // that re-articulates a repeated note). The count is then forced to `n`:
  // first stray blips shorter than `minNoteFrames` are discarded as detector
  // noise, then the adjacent pair closest in pitch is merged, then the longest
  // note is halved (a legato repeated note with no audible break).
  function segment(frames, n, opts) {
    const hopMs = opt(opts, "hopMs");
    const minClarity = opt(opts, "minClarity");
    const voiced = opt(opts, "voicedClarity");
    const splitSemi = opt(opts, "splitSemitones");
    const minFrames = opt(opts, "minNoteFrames");

    const tagged = (frames || []).map(function (f, i) {
      const clear = f && f.midi != null && (f.clarity || 0) >= minClarity;
      return { i: i, midi: clear ? f.midi : null, clarity: (f && f.clarity) || 0 };
    });
    const clearCount = tagged.filter(function (f) { return f.midi != null; }).length;
    if (clearCount === 0) {
      const heard = tagged.some(function (f) { return f.clarity >= voiced; });
      return { notes: null, reason: heard ? "unclear" : "silent" };
    }
    if (!n || clearCount < n) return { notes: null, reason: "short" };

    const groups = [];
    let cur = [];
    tagged.forEach(function (f) {
      if (f.midi == null) {
        if (cur.length) { groups.push(cur); cur = []; }
        return;
      }
      if (cur.length && Math.abs(f.midi - groupMidi(cur)) > splitSemi) {
        groups.push(cur);
        cur = [];
      }
      cur.push(f);
    });
    if (cur.length) groups.push(cur);

    while (groups.length > n) {
      let shortest = -1;
      for (let i = 0; i < groups.length; i++) {
        if (groups[i].length < minFrames && (shortest < 0 || groups[i].length < groups[shortest].length)) shortest = i;
      }
      if (shortest < 0) break;
      const remaining = groups.reduce(function (s, g, i) { return i === shortest ? s : s + g.length; }, 0);
      if (remaining < n) break;
      groups.splice(shortest, 1);
    }

    while (groups.length > n) {
      let best = 0, bestCost = Infinity;
      for (let i = 0; i < groups.length - 1; i++) {
        const pitchGap = Math.abs(groupMidi(groups[i]) - groupMidi(groups[i + 1]));
        const timeGap = groups[i + 1][0].i - groups[i][groups[i].length - 1].i - 1;
        const cost = pitchGap * 100 + timeGap;
        if (cost < bestCost) { bestCost = cost; best = i; }
      }
      groups.splice(best, 2, groups[best].concat(groups[best + 1]));
    }

    while (groups.length < n) {
      let longest = 0;
      for (let i = 1; i < groups.length; i++) if (groups[i].length > groups[longest].length) longest = i;
      const g = groups[longest];
      const mid = Math.floor(g.length / 2);
      groups.splice(longest, 1, g.slice(0, mid), g.slice(mid));
    }

    return {
      reason: null,
      notes: groups.map(function (g) {
        return { midi: groupMidi(g), onsetMs: g[0].i * hopMs, endMs: (g[g.length - 1].i + 1) * hopMs };
      }),
    };
  }

  // Signed pitch-class distance from expected to detected, in (-6, 6].
  function pcOffset(detMidi, expMidi) {
    let d = (((detMidi - expMidi) % 12) + 12) % 12;
    if (d > 6) d -= 12;
    return d;
  }

  // Score sung inter-onset intervals against target durations (in beats). The
  // tempo is whichever single scale puts the most intervals in time, so a phrase
  // sung uniformly faster or slower is not penalised and one misjudged note
  // cannot drag every other note out of tolerance with it.
  function gradeRhythm(onsetsMs, durations, opts) {
    const tol = opt(opts, "rhythmTolerance");
    const slack = opt(opts, "hopMs") / 2;
    const det = [];
    const tgt = [];
    for (let i = 0; i + 1 < onsetsMs.length && i < durations.length; i++) {
      det.push(onsetsMs[i + 1] - onsetsMs[i]);
      tgt.push(durations[i]);
    }
    const total = det.length;
    if (!total) return null;

    function classify(scale) {
      return det.map(function (d, i) {
        const exp = tgt[i] * scale;
        if (Math.abs(d - exp) <= tol * exp + slack) return "ok";
        return d > exp ? "long" : "short";
      });
    }

    let best = null;
    det.forEach(function (d, i) {
      if (!(tgt[i] > 0)) return;
      const timing = classify(d / tgt[i]);
      const ok = timing.filter(function (t) { return t === "ok"; }).length;
      if (!best || ok > best.ok) best = { ok: ok, timing: timing };
    });
    if (!best) return null;
    return { matched: best.ok, total: total, score: best.ok / total, timing: best.timing };
  }

  function listNotes(idxs) {
    const nums = idxs.map(function (i) { return i + 1; });
    if (nums.length === 1) return "note " + nums[0];
    return "notes " + nums.slice(0, -1).join(", ") + " and " + nums[nums.length - 1];
  }

  function notesWere(idxs, phrase) {
    return `${listNotes(idxs)} ${idxs.length === 1 ? "was" : "were"} ${phrase}`;
  }

  function pitchFeedback(perNote) {
    const parts = [];
    const off = [];
    perNote.forEach(function (p, i) { if (p.pitch === "miss") off.push(i); });
    if (off.length) {
      const dirs = off.map(function (i) { return perNote[i].offset > 0 ? "high" : "low"; });
      const same = dirs.every(function (d) { return d === dirs[0]; });
      parts.push(notesWere(off, same ? `too ${dirs[0]}` : "off pitch"));
    }
    ["sharp", "flat"].forEach(function (dir) {
      const idxs = [];
      perNote.forEach(function (p, i) {
        if (p.pitch === "close" && (p.offset > 0) === (dir === "sharp")) idxs.push(i);
      });
      if (idxs.length) parts.push(notesWere(idxs, `slightly ${dir}`));
    });
    return parts.join("; ");
  }

  // In-tune notes sung in a different octave from most of the phrase: each
  // note's pitch class was right but the shape of the phrase broke.
  function octaveJumps(perNote, expected) {
    const octaves = perNote.map(function (p, i) {
      return p.pitch === "miss" ? null : Math.round((p.midi - expected[i]) / 12);
    });
    const counts = {};
    let usual = null;
    octaves.forEach(function (o) {
      if (o == null) return;
      counts[o] = (counts[o] || 0) + 1;
      if (usual == null || counts[o] > counts[usual]) usual = o;
    });
    const idxs = [];
    octaves.forEach(function (o, i) { if (o != null && o !== usual) idxs.push(i); });
    return idxs;
  }

  function octaveFeedback(jumps) {
    return jumps.length ? notesWere(jumps, "in the wrong octave") : "";
  }

  const TIMING_PHRASE = { long: "held too long", short: "cut short" };

  function rhythmFeedback(timing) {
    const parts = [];
    ["long", "short"].forEach(function (kind) {
      const idxs = [];
      timing.forEach(function (t, i) { if (t === kind) idxs.push(i); });
      if (!idxs.length) return;
      parts.push(notesWere(idxs, TIMING_PHRASE[kind]));
    });
    return parts.join("; ");
  }

  // "match" is spot on; "close" is within tolerance but inexact, so leniency
  // reads as "nearly" rather than "correct".
  function classifyPitch(dist, tolerance) {
    if (dist <= Math.min(MATCH_SEMITONES, tolerance)) return "match";
    return dist <= tolerance ? "close" : "miss";
  }

  function capitalise(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  // Grade sung notes against a target phrase.
  //   target.midis       expected MIDI notes
  //   target.durations   optional note lengths in beats; omit to skip rhythm
  //   target.tolerance   pitch tolerance in semitones, fractional (a whole
  //                      phrase may sit in any octave, but not jump between them)
  // Returns separate pitch, interval, rhythm (null when untimed) and final-note
  // results, a per-note breakdown, a combined 0..1 score, a scheduling quality,
  // a pass flag and a one-line feedback sentence.
  function grade(notes, target, opts) {
    const expected = target.midis || [];
    const n = expected.length;
    const tolerance = target.tolerance != null ? target.tolerance : DEFAULT_TOLERANCE;
    const durations = target.durations || null;
    const passFraction = opt(opts, "passFraction");
    const rhythmPass = opt(opts, "rhythmPassFraction");

    const sung = notes || [];
    const perNote = expected.map(function (exp, i) {
      const s = sung[i];
      if (!s) return { midi: null, pitch: "miss", offset: 0, timing: null };
      const offset = pcOffset(s.midi, exp);
      return { midi: s.midi, pitch: classifyPitch(Math.abs(offset), tolerance), offset: offset, timing: null };
    });

    const pitchMatched = perNote.filter(function (p) { return p.pitch !== "miss"; }).length;
    const pitch = { matched: pitchMatched, total: n, score: n ? pitchMatched / n : 0 };

    let intMatched = 0;
    const intTotal = Math.max(0, n - 1);
    for (let i = 0; i < Math.min(sung.length, n) - 1; i++) {
      const ds = sung[i + 1].midi - sung[i].midi;
      const es = expected[i + 1] - expected[i];
      if (Math.abs(ds - es) <= INTERVAL_TOLERANCE) intMatched++;
    }
    const intervals = { matched: intMatched, total: intTotal, score: intTotal ? intMatched / intTotal : 1 };

    let rhythm = null;
    if (durations && sung.length === n) {
      rhythm = gradeRhythm(sung.map(function (s) { return s.onsetMs; }), durations, opts);
      if (rhythm) rhythm.timing.forEach(function (t, i) { perNote[i].timing = t; });
    }

    const finalOk = n > 0 && perNote[n - 1].pitch !== "miss";

    const w = rhythm ? WEIGHTS_TIMED : WEIGHTS_UNTIMED;
    const combined = sung.length === 0 ? 0
      : w.pitch * pitch.score + w.intervals * intervals.score + w.rhythm * (rhythm ? rhythm.score : 0) + w.final * (finalOk ? 1 : 0);

    const jumps = octaveJumps(perNote, expected);
    const pitchPass = sung.length > 0 && pitch.score >= passFraction && finalOk && !jumps.length;
    const rhythmOk = !rhythm || rhythm.score >= rhythmPass;
    const pass = pitchPass && rhythmOk;
    // The scheduler promotes at quality >= passFraction, so the quality it is
    // given must sit on the same side of that line as the verdict shown.
    const quality = pass ? Math.max(combined, passFraction) : Math.min(combined, passFraction - 0.01);

    const pitchMsg = [pitchFeedback(perNote), octaveFeedback(jumps)].filter(Boolean).join("; ");
    const rhythmMsg = rhythm ? rhythmFeedback(rhythm.timing) : "";
    let feedback;
    if (!pitchMsg && !rhythmMsg) {
      feedback = rhythm ? "Pitch and rhythm matched." : "Pitch matched.";
    } else if (!pitchMsg) {
      feedback = `Pitch shape matched; ${rhythmMsg}.`;
    } else if (rhythm && !rhythmMsg) {
      feedback = `Rhythm matched; ${pitchMsg}.`;
    } else {
      feedback = capitalise([pitchMsg, rhythmMsg].filter(Boolean).join("; ")) + ".";
    }

    return {
      pitch: pitch,
      intervals: intervals,
      rhythm: rhythm,
      finalOk: finalOk,
      perNote: perNote,
      combined: combined,
      quality: quality,
      pass: pass,
      feedback: feedback,
    };
  }

  // Credit for a multi-phrase echo: enough phrases correct, and the last one
  // among them, since a sequence that falls apart at the end has not landed.
  //   results   one { correct, quality } per phrase, in order
  //   total     number of phrases in the task
  function gradePhrases(results, total, opts) {
    const passFraction = opt(opts, "passFraction");
    const correct = results.filter(function (r) { return r.correct; }).length;
    const lastCorrect = results.length === total && results[total - 1].correct;
    return {
      correct: correct,
      pass: total > 0 && correct / total >= passFraction && lastCorrect,
      quality: total ? results.reduce(function (s, r) { return s + r.quality; }, 0) / total : 0,
    };
  }

  const api = { segment: segment, grade: grade, gradePhrases: gradePhrases, DEFAULTS: DEFAULTS, DEFAULT_TOLERANCE: DEFAULT_TOLERANCE };

  global.MTT = global.MTT || {};
  global.MTT.singGrade = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
