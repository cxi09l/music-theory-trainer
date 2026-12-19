/* audio-piano.js - sampled piano audio for the aural trainer.
 *
 * Wraps the WebAudioFont player + FluidR3 GM piano soundfont to provide the
 * same surface as audio.js (note, sequence, sequencePair, sequenceAt). The
 * two vendor scripts (~1.4MB combined) are not part of the static import
 * graph - they are lazy-injected on first use so they never block first
 * paint. Until they finish loading, isReady() is false and callers fall back
 * to the oscillator synth in audio.js.
 *
 * Aural content (content/aural/helpers.js) prefers
 * this when isReady() returns true, falling back to the oscillator synth in
 * audio.js.
 *
 * Default export: the module's API object.
 */
import music from "./music.js";

const VENDOR_SCRIPTS = [
  "src/vendor/webaudiofont-player.js",
  "src/vendor/piano-fluidr3.js",
];
const PRESET_GLOBAL = "_tone_0000_FluidR3_GM_sf2_file";

let _ctx = null;
let _masterGain = null;
let _player = null;
let _instrument = null;
let _vendorRequested = false;
let _vendorFailed = false;

function vendorLoaded() {
  return typeof globalThis.WebAudioFontPlayer === "function" &&
         typeof globalThis[PRESET_GLOBAL] !== "undefined";
}

// The player decodes each sample zone asynchronously and silently drops any
// note queued before its zone has a buffer, so the piano only counts as
// ready once every zone is decoded. Asking starts the decode; until it
// finishes, audio.js plays the synth instead.
function isReady() {
  if (!vendorLoaded() || !createEngine()) return false;
  return _instrument.zones.every(function (zone) { return !!zone.buffer; });
}

// Inject the vendor <script> tags on first use instead of loading them
// eagerly. Idempotent - safe to call from every playback entry point.
// async=false on dynamically-created scripts preserves execution order
// without blocking the parser (unlike a plain synchronous <script> tag).
function loadVendor() {
  if (_vendorRequested || vendorLoaded()) return;
  const doc = globalThis.document;
  if (!doc || !doc.body) return;
  _vendorRequested = true;
  VENDOR_SCRIPTS.forEach(function (src, i) {
    const el = doc.createElement("script");
    el.src = src;
    el.async = false;
    if (i === VENDOR_SCRIPTS.length - 1) el.onload = function () { if (vendorLoaded()) createEngine(); };
    el.onerror = function () { _vendorFailed = true; };
    doc.body.appendChild(el);
  });
}

function hasFailed() {
  return _vendorFailed;
}

function createEngine() {
  if (_ctx) return _ctx;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try {
    _ctx = new AC();
    _masterGain = _ctx.createGain();
    _masterGain.gain.value = 0.8;
    _masterGain.connect(_ctx.destination);
    _player = new globalThis.WebAudioFontPlayer();
    _instrument = globalThis[PRESET_GLOBAL];
    _player.adjustPreset(_ctx, _instrument);
    return _ctx;
  } catch {
    _ctx = null;
    return null;
  }
}

function ensure() {
  loadVendor();
  if (!vendorLoaded()) return null;
  const ctx = createEngine();
  if (ctx && ctx.state === "suspended" && ctx.resume) {
    const p = ctx.resume();
    if (p && typeof p.catch === "function") p.catch(function () {});
  }
  return ctx;
}

function toMidi(n) {
  if (typeof n === "number") return Math.round(n);
  const M = music;
  if (!M) return 60;
  if (typeof n === "string") return Math.round(12 * Math.log2(M.noteToFreq(n) / 440) + 69);
  if (typeof n === "object") return M.spelledToMidi(n);
  return 60;
}

function queueNote(ctx, midi, when, dur, vol) {
  if (!_player || !_instrument) return;
  try {
    _player.queueWaveTable(ctx, _masterGain, _instrument, when, midi, dur, vol);
  } catch { /* one bad note must never break a session */ }
}

function note(n, dur) {
  dur = dur === undefined ? 0.6 : dur;
  const ctx = ensure();
  if (!ctx) return;
  queueNote(ctx, toMidi(n), ctx.currentTime + 0.04, dur, 1.0);
}

function sequence(notes, step, dur, velocities) {
  step = step === undefined ? 0.42 : step;
  dur = dur === undefined ? 0.46 : dur;
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.04;
  notes.forEach(function (n, i) { queueNote(ctx, toMidi(n), t0 + i * step, dur, velocities ? velocities[i] : 1.0); });
}

// Play two phrases back-to-back with a one-beat gap (used by spot-the-change).
function sequencePair(notes1, notes2, step, dur) {
  step = step === undefined ? 0.42 : step;
  dur = dur === undefined ? 0.46 : dur;
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.04;
  const gap = notes1.length * step + step;
  notes1.forEach(function (n, i) { queueNote(ctx, toMidi(n), t0 + i * step, dur, 1.0); });
  notes2.forEach(function (n, i) { queueNote(ctx, toMidi(n), t0 + gap + i * step, dur, 1.0); });
}

// Play at a specific volume level (used by aural dynamics tasks: forte/piano).
// gain=0.75 → full volume, gain=0.12 → quiet, matching the audio.js convention.
function sequenceAt(notes, gain, step, dur) {
  step = step === undefined ? 0.42 : step;
  dur = dur === undefined ? 0.46 : dur;
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.04;
  const vol = Math.max(0.04, Math.min(1.0, gain / 0.75));
  notes.forEach(function (n, i) { queueNote(ctx, toMidi(n), t0 + i * step, dur, vol); });
}

// Play notes with per-note durations (in beats; 1 = crotchet) rather than a
// fixed step — see audio.js sequenceRhythm for the synth-fallback twin.
function sequenceRhythm(notes, durations, beatSec, velocities) {
  beatSec = beatSec === undefined ? 0.5 : beatSec;
  const ctx = ensure();
  if (!ctx) return;
  let t = ctx.currentTime + 0.04;
  notes.forEach(function (n, i) {
    const noteDur = (durations[i] || 1) * beatSec;
    if (n !== null) queueNote(ctx, toMidi(n), t, noteDur * 0.88, velocities ? velocities[i] : 1.0);
    t += noteDur;
  });
}

function chord(notes, dur) {
  dur = dur === undefined ? 1.1 : dur;
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.04;
  notes.forEach(function (n) { queueNote(ctx, toMidi(n), t0, dur, 0.7); });
}

// Overlapping groups of notes, each { at, beats, notes } in beats from the start.
function events(list, beatSec) {
  beatSec = beatSec === undefined ? 0.5 : beatSec;
  const ctx = ensure();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.04;
  list.forEach(function (e) {
    const vol = e.vel != null ? e.vel : (e.notes.length > 1 ? 0.7 : 1.0);
    const sound = e.sound != null ? e.sound : 0.88;
    e.notes.forEach(function (n) { queueNote(ctx, toMidi(n), t0 + e.at * beatSec, e.beats * beatSec * sound, vol); });
  });
}

function cancel() {
  if (_ctx && _player) {
    try { _player.cancelQueue(_ctx); } catch { /* ignore */ }
  }
}

function unlock() {
  ensure();
}

const api = {
  note: note,
  sequence: sequence,
  sequenceRhythm: sequenceRhythm,
  sequencePair: sequencePair,
  sequenceAt: sequenceAt,
  chord: chord,
  events: events,
  cancel: cancel,
  unlock: unlock,
  isReady: isReady,
  hasFailed: hasFailed,
  preload: loadVendor,
};

export default api;
