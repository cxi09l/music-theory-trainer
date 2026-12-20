/* content/aural/performance.js - turn a score into a performance.
 *
 * A score is notes in beats: { beatsPerBar, beatUnit, events: [{ at, beats,
 * notes, voice }] }, where `at` and `beats` count beats from the start, notes
 * are MIDI numbers and voice is "melody", "bass" or "inner". beatUnit is the
 * length of one counted beat in those units: 1 for simple time, 1.5 for
 * compound time (a dotted-crotchet beat of three quavers).
 *
 * render(score, performance) returns the event list audio().events() plays
 * with a beatSec of 1: times in seconds, a loudness per event and the fraction
 * of each note that sounds. A performance sets
 *
 *   tempo:        { bpm, change: "steady" | "accel" | "rit", amount, from }
 *   dynamics:     { level, change: "steady" | "cresc" | "dim" | "sudden", to, from }
 *   articulation: "legato" | "detached" | "staccato"
 *   transpose:    semitones
 *
 * Loudness levels run 0-1. A change starts at fraction `from` of the score
 * (default 0) and runs to its end; a sudden change jumps to `to` at the bar
 * line nearest that point, never the first. Every performance also gives the bar's
 * strong beats their accent and keeps accompanying voices under the melody,
 * as a player would, so metre and texture come from the playing and not from
 * a click.
 *
 * Default export: the module's API object.
 */

const ARTICULATION_SOUND = { legato: 1.0, detached: 0.6, staccato: 0.3 };
const VOICE_WEIGHT = { melody: 1.0, inner: 0.55, bass: 0.7 };
const LEVEL = { pp: 0.18, p: 0.3, mp: 0.45, mf: 0.6, f: 0.8, ff: 1.0 };

// When the last of `events` stops sounding: in beats for a score's events,
// in seconds for rendered ones.
function end(events) {
  return events.reduce((last, e) => Math.max(last, e.at + e.beats), 0);
}

// Loudness weight of a note starting `at` beats in: the downbeat strongest,
// the middle of a four-beat or compound bar next, the other beats lighter,
// and notes between beats lighter still.
const barLength = (score) => score.beatsPerBar * (score.beatUnit || 1);

function metricWeight(at, score) {
  const unit = score.beatUnit || 1;
  const barLen = barLength(score);
  const inBar = ((at % barLen) + barLen) % barLen;
  const eps = 1e-6;
  if (inBar < eps) return 1.0;
  const onBeat = Math.abs(inBar / unit - Math.round(inBar / unit)) < eps;
  if (!onBeat) return 0.72;
  const beat = Math.round(inBar / unit);
  if (score.beatsPerBar === 4 && beat === 2) return 0.9;
  if (score.beatsPerBar === 2 && unit > 1 && beat === 1) return 0.9;
  return 0.8;
}

// Seconds from the start to beat position `b`. The length of a beat moves
// linearly from its starting value to its final value across the changing
// stretch, so an accelerando or ritardando is gradual.
function timeWarp(score, tempo) {
  const total = end(score.events);
  const beatSec = 60 / ((tempo && tempo.bpm) || 96) / (score.beatUnit || 1);
  const change = (tempo && tempo.change) || "steady";
  if (change === "steady") return (b) => b * beatSec;
  const amount = tempo.amount != null ? tempo.amount : 0.45;
  const start = ((tempo.from != null) ? tempo.from : 0) * total;
  const endBeat = change === "accel" ? beatSec * (1 - amount) : beatSec * (1 + amount);
  const span = Math.max(total - start, 1e-6);
  return function (b) {
    if (b <= start) return b * beatSec;
    const x = Math.min(b, total) - start;
    const slope = (endBeat - beatSec) / span;
    const warped = start * beatSec + beatSec * x + slope * x * x / 2;
    return warped + Math.max(0, b - total) * endBeat;
  };
}

function levelOf(v, fallback) {
  if (typeof v === "number") return v;
  if (v && LEVEL[v] != null) return LEVEL[v];
  return fallback;
}

// Loudness at beat position `b`.
function dynamicCurve(score, dynamics) {
  const total = end(score.events) || 1;
  const d = dynamics || {};
  const level = levelOf(d.level, LEVEL.mf);
  const change = d.change || "steady";
  if (change === "steady") return () => level;
  const to = levelOf(d.to, change === "dim" ? LEVEL.pp : LEVEL.ff);
  const start = (d.from || 0) * total;
  if (change === "sudden") {
    const barLen = barLength(score);
    const at = Math.max(barLen, Math.round(start / barLen) * barLen);
    return (b) => (b < at - 1e-6 ? level : to);
  }
  return function (b) {
    if (b <= start) return level;
    const x = Math.min(1, (b - start) / Math.max(total - start, 1e-6));
    return level + (to - level) * x;
  };
}

function render(score, performance) {
  const perf = performance || {};
  const seconds = timeWarp(score, perf.tempo);
  const loudness = dynamicCurve(score, perf.dynamics);
  const sound = ARTICULATION_SOUND[perf.articulation || "legato"];
  const shift = perf.transpose || 0;
  return score.events.map(function (e) {
    const start = seconds(e.at);
    const end = seconds(e.at + e.beats);
    const melodic = (e.voice || "melody") === "melody";
    const vel = Math.max(0.05, Math.min(1, loudness(e.at) * metricWeight(e.at, score) * VOICE_WEIGHT[e.voice || "melody"]));
    return {
      at: start,
      beats: end - start,
      notes: shift ? e.notes.map((n) => n + shift) : e.notes.slice(),
      vel: vel,
      sound: melodic ? sound : Math.max(sound, 0.85),
    };
  });
}

const api = { render, end };

export default api;
