/* audio-input.js - microphone input for aural training.
 *
 * Provides pitch detection (for sing-back tasks) using the McLeod pitch method
 * and an energy envelope (for clap-back onsets). Audio is cut into evenly
 * spaced frames by an AudioWorklet (src/audio-capture-worklet.js) so a busy main
 * thread can't drop or shift them; where the worklet can't run, an AnalyserNode
 * is polled instead.
 *
 * Default export: the module's API object.
 *
 * Usage:
 *   import mic from "./audio-input.js";
 *   const err = await mic.probe();              // null when the mic can be used
 *   const stop = mic.startPitchDetection(({ midi, cents, clarity }) => { … });
 *   stop(); // stop the detector
 */

// Minimum autocorrelation clarity to trust a pitch reading (0–1). A sung
// note over background noise can read as low as this.
const MIN_CLARITY = 0.8;
// FFT / analysis buffer size (samples). 2048 @ 44100 Hz ≈ 46 ms per frame.
const BUFFER_SIZE = 2048;
// Polling interval (ms). We re-read the analyser at this rate.
const POLL_MS = 80;
// A4 = 440 Hz (MIDI 69).
const A4_HZ = 440;
const A4_MIDI = 69;

// Below this RMS (about -46 dBFS) a frame is treated as silence: autocorrelation
// reads a faint hum or a distant TV as perfectly clear, so clarity alone can't
// reject it.
const MIN_RMS = 0.005;

// Same-origin file rather than a Blob URL: the page CSP only allows 'self'
// scripts, and worklet modules count as scripts.
const WORKLET_URL = "src/audio-capture-worklet.js";
const WORKLET_LOAD_MS = 3000;

// The live take: { stream, ctx, source, timer, node }. Each take owns its stream and
// context, so a stale stop function from an earlier take can't end a newer one.
let current = null;
// Bumped by every stop() and start, so a start still waiting on getUserMedia
// can tell it was cancelled or overtaken and must not open.
let generation = 0;

function isAvailable() {
  return !!(globalThis.navigator && globalThis.navigator.mediaDevices && globalThis.navigator.mediaDevices.getUserMedia);
}

// --- Pitch maths --------------------------------------------------------

function hzToMidi(hz) {
  return A4_MIDI + 12 * Math.log2(hz / A4_HZ);
}

// Returns the nearest integer MIDI note and cent offset (-50 to +50).
function midiAndCents(hz) {
  const exact = hzToMidi(hz);
  const midi = Math.round(exact);
  const cents = Math.round((exact - midi) * 100);
  return { midi, cents };
}

// --- Pitch detector -----------------------------------------------------

function rms(buf) {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
}

// The range searched, a little wider than C2 to C6.
const MIN_HZ = 65;
const MAX_HZ = 1050;
// The period is the first peak at least this fraction of the highest one.
// Multiples of the period peak about as high as the period itself, so taking
// the highest would read some notes an octave or more low.
const PEAK_RATIO = 0.9;

// Normalised square difference of `buf` at every lag up to `maxLag` + 1: 1
// where the signal repeats exactly, 0 where it is unrelated to itself.
function nsdf(buf, maxLag) {
  const n = buf.length;
  const out = new Float32Array(maxLag + 2);
  let energy = 0;
  for (let i = 0; i < n; i++) energy += 2 * buf[i] * buf[i];
  for (let lag = 0; lag < out.length; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += buf[i] * buf[i + lag];
    out[lag] = energy > 0 ? (2 * sum) / energy : 0;
    energy -= buf[lag] * buf[lag] + buf[n - 1 - lag] * buf[n - 1 - lag];
  }
  return out;
}

// The highest local maximum in each positive stretch of `d` after the one
// around lag 0, as lags in ascending order.
function peakLags(d, minLag, maxLag) {
  const peaks = [];
  let lag = 1;
  while (lag <= maxLag && d[lag] > 0) lag++;
  let best = 0;
  for (; lag <= maxLag; lag++) {
    const isPeak = d[lag] > d[lag - 1] && d[lag] >= d[lag + 1];
    if (d[lag] <= 0) {
      if (best) peaks.push(best);
      best = 0;
    } else if (lag >= minLag && isPeak && (!best || d[lag] > d[best])) {
      best = lag;
    }
  }
  if (best) peaks.push(best);
  return peaks;
}

// McLeod pitch method (McLeod & Wyvill, "A Smarter Way to Find Pitch", 2005).
// Returns { hz, clarity }, with hz 0 if the frame is silent or has no peak.
function detectPitch(buf, sampleRate) {
  if (rms(buf) < MIN_RMS) return { hz: 0, clarity: 0 };
  const minLag = Math.floor(sampleRate / MAX_HZ);
  const maxLag = Math.ceil(sampleRate / MIN_HZ);
  const d = nsdf(buf, maxLag);
  const peaks = peakLags(d, minLag, maxLag);
  if (!peaks.length) return { hz: 0, clarity: 0 };

  const highest = Math.max(...peaks.map((lag) => d[lag]));
  const lag = peaks.find((p) => d[p] >= PEAK_RATIO * highest);
  // Refine with parabolic interpolation.
  const before = d[lag - 1], at = d[lag], after = d[lag + 1];
  const shift = (before - after) / (2 * (before - 2 * at + after));
  const clarity = Math.min(1, at - ((before - after) * shift) / 4);
  return { hz: sampleRate / (lag + shift), clarity };
}

// --- Permission + stream management -------------------------------------

// Opens the microphone and releases it at once, resolving to null when it can
// be used, or to why not: the getUserMedia failure, or an Error when the
// browser has no microphone access at all.
async function probe() {
  if (!isAvailable()) return new Error("Microphone not available in this browser.");
  try {
    const s = await globalThis.navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    s.getTracks().forEach((t) => t.stop());
    return null;
  } catch (err) {
    return err;
  }
}

function endTake(take) {
  if (take.timer) clearInterval(take.timer);
  if (take.node) {
    take.node.port.onmessage = null;
    try { take.node.disconnect(); } catch { /* ok */ }
  }
  try { take.source.disconnect(); } catch { /* ok */ }
  take.stream.getTracks().forEach((t) => t.stop());
  if (take.ctx.close) take.ctx.close().catch(() => { /* already closed */ });
  if (current === take) current = null;
}

function stop() {
  generation++;
  if (current) endTake(current);
}

function clock() {
  return globalThis.performance && globalThis.performance.now ? globalThis.performance.now() : Date.now();
}

// Resolves to a capture node fed by `source`, or null where AudioWorklet is
// missing or its module won't load (file://, a blocked fetch, a hung load).
async function workletNode(ctx, source, windowSize, hopMs, mode) {
  if (!ctx.audioWorklet || typeof globalThis.AudioWorkletNode !== "function") return null;
  let timer = null;
  try {
    await Promise.race([
      ctx.audioWorklet.addModule(WORKLET_URL),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("worklet load timed out")), WORKLET_LOAD_MS); }),
    ]);
    clearTimeout(timer);
    const node = new globalThis.AudioWorkletNode(ctx, "mtt-capture", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      processorOptions: { windowSize, hopSize: Math.round(ctx.sampleRate * hopMs / 1000), mode },
    });
    // WebKit only renders nodes that reach the destination; a zero gain keeps
    // the mic out of the speakers.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    return node;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

// Opens the mic and calls `onFrame({ t, buf }, sampleRate)` (mode "samples":
// the last `windowSize` samples) or `onFrame({ t, energy }, sampleRate)` (mode
// "energy": their RMS) every `hopMs`, where `t` is milliseconds since the take started. Frames come
// from an AudioWorklet, timed by the audio clock, where available, else from
// polling an analyser. Resolves to the take's own stop function, or to a no-op
// if stop() or another start came first.
async function openTake(windowSize, hopMs, mode, onFrame) {
  if (!isAvailable()) throw new Error("Microphone not available in this browser.");
  stop();
  const mine = generation;

  // Disable audio processing: auto-gain and noise-suppression distort the raw
  // signal the detectors need, and turning them off reduces how aggressively
  // the OS audio session is reconfigured when the mic opens.
  const stream = await globalThis.navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    video: false,
  });
  if (generation !== mine) {
    stream.getTracks().forEach((t) => t.stop());
    return () => {};
  }

  // A dedicated AudioContext, not the playback one: on mobile Chrome adding a
  // MediaStreamSource to the playback context switches the audio route to
  // voice-comm mode, which cuts off any melody already playing.
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  let ctx, source;
  try {
    ctx = new AC();
    // Created after an await, so WebKit may not count it as user-initiated.
    if (ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => { /* ok */ });
    source = ctx.createMediaStreamSource(stream);
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    if (ctx && ctx.close) ctx.close().catch(() => { /* ok */ });
    throw err;
  }
  const take = { stream, ctx, source, timer: null, node: null };
  current = take;

  const node = await workletNode(ctx, source, windowSize, hopMs, mode);
  if (current !== take) {
    endTake(take);
    return () => {};
  }
  if (node) {
    take.node = node;
    node.port.onmessage = (e) => { if (current === take) onFrame(e.data, ctx.sampleRate); };
    return () => endTake(take);
  }

  const analyser = ctx.createAnalyser();
  analyser.fftSize = windowSize;
  analyser.smoothingTimeConstant = 0;
  // Not connected to the destination, so the mic doesn't feed back.
  source.connect(analyser);
  const buf = new Float32Array(windowSize);
  const t0 = clock();
  take.timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    const t = clock() - t0;
    onFrame(mode === "energy" ? { t, energy: rms(buf) } : { t, buf }, ctx.sampleRate);
  }, hopMs);
  return () => endTake(take);
}

// Starts pitch detection. Calls `onPitch({ midi, cents, clarity, hz })` on
// each frame. Resolves to a stop function. Rejects if permission is denied.
function startPitchDetection(onPitch) {
  return openTake(BUFFER_SIZE, POLL_MS, "samples", ({ buf }, sampleRate) => {
    const { hz, clarity } = detectPitch(buf, sampleRate);
    if (clarity < MIN_CLARITY || hz <= 0) {
      onPitch({ midi: null, cents: 0, clarity, hz: 0 });
      return;
    }
    const { midi, cents } = midiAndCents(hz);
    onPitch({ midi, cents, clarity, hz });
  });
}

// --- Onset detection (clap-back tasks) ----------------------------------

// Frame period for the energy envelope, in milliseconds. Short enough to time
// clap transients; the per-frame RMS is streamed to the caller, which runs the
// (pure, testable) peak-picker in rhythm-grade.js over the collected buffer.
const ONSET_HOP_MS = 16;

// Opens the mic and streams an energy envelope. Calls `onFrame({ t, energy })`
// every ~ONSET_HOP_MS, where `t` is milliseconds since the stream opened and
// `energy` is the frame RMS. Resolves to a stop function. Only one take runs
// at a time, so this cannot run alongside pitch detection.
function startOnsetDetection(onFrame, opts) {
  const hopMs = (opts && opts.hopMs) || ONSET_HOP_MS;
  return openTake(1024, hopMs, "energy", onFrame);
}

const api = {
  isAvailable,
  probe,
  startPitchDetection,
  startOnsetDetection,
  stop,
  ONSET_HOP_MS,
  hzToMidi,
  midiAndCents,
  detectPitch,
  MIN_CLARITY,
  MIN_RMS,
};

export default api;
