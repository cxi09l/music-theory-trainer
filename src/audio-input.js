/* audio-input.js - microphone input for aural training.
 *
 * Provides pitch detection (for sing-back tasks) using the autocorrelation
 * method (YIN-inspired), running on a small periodic sample rather than an
 * AudioWorklet so it stays compatible with the no-build-step architecture.
 *
 * Public surface: global `MTT.audioInput`.
 *
 * Usage:
 *   const mic = MTT.audioInput;
 *   const ok = await mic.requestPermission();   // returns true/false
 *   const stop = mic.startPitchDetection(({ midi, cents, clarity }) => { … });
 *   stop(); // stop the detector
 */
(function (global) {
  "use strict";

  // Minimum autocorrelation clarity to trust a pitch reading (0–1).
  const MIN_CLARITY = 0.85;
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

  // The live take: { stream, ctx, source, timer }. Each take owns its stream and
  // context, so a stale stop function from an earlier take can't end a newer one.
  let current = null;
  // Bumped by every stop() and start, so a start still waiting on getUserMedia
  // can tell it was cancelled or overtaken and must not open.
  let generation = 0;

  function isAvailable() {
    return !!(global.navigator && global.navigator.mediaDevices && global.navigator.mediaDevices.getUserMedia);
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

  // --- Autocorrelation pitch detector (YIN-inspired) ----------------------
  // Returns detected frequency in Hz, or 0 if no clear pitch found.
  function rms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  function detectPitch(buf, sampleRate) {
    const n = buf.length;
    if (rms(buf) < MIN_RMS) return { hz: 0, clarity: 0 };
    // We only search lags corresponding to MIDI 36–84 (C2–C6): 65–1047 Hz.
    const minHz = 65;
    const maxHz = 1050;
    const minLag = Math.floor(sampleRate / maxHz);
    const maxLag = Math.ceil(sampleRate / minHz);

    // Compute sum-of-squared differences for each lag (SDF).
    let bestLag = -1;
    let bestVal = Infinity;

    // Cumulative mean normalized difference (CMND).
    const d = new Float32Array(maxLag + 1);
    // d[0] always 0 by definition.
    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      let sdf = 0;
      for (let j = 0; j < n - maxLag; j++) {
        const diff = buf[j] - buf[j + tau];
        sdf += diff * diff;
      }
      runningSum += sdf;
      d[tau] = (tau / runningSum) * sdf;
    }

    // Find first dip below threshold 0.15 in valid lag range, then follow it
    // down to its local minimum: the first lag under the threshold sits on the
    // dip's falling edge, a few samples short of the true period.
    const THRESHOLD = 0.15;
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (d[tau] < THRESHOLD) {
        while (tau < maxLag && d[tau + 1] < d[tau]) tau++;
        // Refine with parabolic interpolation.
        let betterLag = tau;
        if (tau > 0 && tau < maxLag) {
          const s0 = d[tau - 1], s1 = d[tau], s2 = d[tau + 1];
          const shift = (s2 - s0) / (2 * (2 * s1 - s0 - s2));
          betterLag = tau + shift;
        }
        return { hz: sampleRate / betterLag, clarity: 1 - d[tau] };
      }
      // Track global minimum for fallback.
      if (d[tau] < bestVal) { bestVal = d[tau]; bestLag = tau; }
    }

    // No dip below threshold: use minimum, but clarity is low.
    if (bestLag < minLag) return { hz: 0, clarity: 0 };
    return { hz: sampleRate / bestLag, clarity: 1 - bestVal };
  }

  // --- Permission + stream management -------------------------------------

  async function requestPermission() {
    if (!isAvailable()) return false;
    try {
      const s = await global.navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      // We got it — but release immediately; the real stream opens on start.
      s.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      return false;
    }
  }

  function endTake(take) {
    if (take.timer) clearInterval(take.timer);
    try { take.source.disconnect(); } catch { /* ok */ }
    take.stream.getTracks().forEach((t) => t.stop());
    if (take.ctx.close) take.ctx.close().catch(() => { /* already closed */ });
    if (current === take) current = null;
  }

  function stop() {
    generation++;
    if (current) endTake(current);
  }

  // Opens the mic with an analyser of `fftSize` samples and calls
  // `onBuffer(buf, sampleRate)` with them every `pollMs`. Resolves to the take's
  // own stop function, or to a no-op if stop() or another start came first.
  async function openTake(fftSize, pollMs, onBuffer) {
    if (!isAvailable()) throw new Error("Microphone not available in this browser.");
    stop();
    const mine = generation;

    // Disable audio processing: auto-gain and noise-suppression distort the raw
    // signal the detectors need, and turning them off reduces how aggressively
    // the OS audio session is reconfigured when the mic opens.
    const stream = await global.navigator.mediaDevices.getUserMedia({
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
    const AC = global.AudioContext || global.webkitAudioContext;
    const ctx = new AC();
    // Created after an await, so WebKit may not count it as user-initiated.
    if (ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => { /* ok */ });

    const analyser = ctx.createAnalyser();
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = 0;
    const source = ctx.createMediaStreamSource(stream);
    // Not connected to the destination, so the mic doesn't feed back.
    source.connect(analyser);

    const take = { stream, ctx, source, timer: null };
    current = take;
    const buf = new Float32Array(fftSize);
    take.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      onBuffer(buf, ctx.sampleRate);
    }, pollMs);
    return () => endTake(take);
  }

  // Starts pitch detection. Calls `onPitch({ midi, cents, clarity, hz })` on
  // each frame. Resolves to a stop function. Rejects if permission is denied.
  function startPitchDetection(onPitch) {
    return openTake(BUFFER_SIZE, POLL_MS, (buf, sampleRate) => {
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
  // (pure, testable) peak-picker in MTT.rhythmGrade over the collected buffer.
  const ONSET_HOP_MS = 16;

  // Opens the mic and streams an energy envelope. Calls `onFrame({ t, energy })`
  // every ~ONSET_HOP_MS, where `t` is milliseconds since the stream opened and
  // `energy` is the frame RMS. Resolves to a stop function. Only one take runs
  // at a time, so this cannot run alongside pitch detection.
  function startOnsetDetection(onFrame, opts) {
    const hopMs = (opts && opts.hopMs) || ONSET_HOP_MS;
    const clock = () => (global.performance && global.performance.now ? global.performance.now() : Date.now());
    let t0 = null;
    return openTake(1024, hopMs, (buf) => {
      if (t0 == null) t0 = clock();
      onFrame({ t: clock() - t0, energy: rms(buf) });
    });
  }

  // --- MIDI / note utilities ----------------------------------------------

  // Note name for a MIDI number (e.g. 60 → "C4").
  // Pass useFlats=true for flat keys (F, Bb, Eb, …) so accidentals are spelled
  // correctly (e.g. Bb4 instead of A♯4) in "You sang" feedback.
  const NOTE_NAMES_SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  const NOTE_NAMES_FLAT  = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
  function midiToName(midi, useFlats) {
    if (midi == null) return "–";
    const names = useFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP;
    const octave = Math.floor(midi / 12) - 1;
    return names[((midi % 12) + 12) % 12] + octave;
  }

  const api = {
    isAvailable,
    requestPermission,
    startPitchDetection,
    startOnsetDetection,
    stop,
    ONSET_HOP_MS,
    midiToName,
    hzToMidi,
    midiAndCents,
    detectPitch,
    MIN_CLARITY,
    MIN_RMS,
  };

  global.MTT = global.MTT || {};
  global.MTT.audioInput = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
