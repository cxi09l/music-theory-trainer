/* audio-input.js - microphone input for aural training.
 *
 * Provides pitch detection (for sing-back tasks) using the autocorrelation
 * method (YIN-inspired) and an energy envelope (for clap-back onsets). Audio is
 * cut into evenly spaced frames by an AudioWorklet (src/audio-capture-worklet.js)
 * so a busy main thread can't drop or shift them; where the worklet can't run,
 * an AnalyserNode is polled instead.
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
    return global.performance && global.performance.now ? global.performance.now() : Date.now();
  }

  // Resolves to a capture node fed by `source`, or null where AudioWorklet is
  // missing or its module won't load (file://, a blocked fetch, a hung load).
  async function workletNode(ctx, source, windowSize, hopMs, mode) {
    if (!ctx.audioWorklet || typeof global.AudioWorkletNode !== "function") return null;
    let timer = null;
    try {
      await Promise.race([
        ctx.audioWorklet.addModule(WORKLET_URL),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("worklet load timed out")), WORKLET_LOAD_MS); }),
      ]);
      clearTimeout(timer);
      const node = new global.AudioWorkletNode(ctx, "mtt-capture", {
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
  // (pure, testable) peak-picker in MTT.rhythmGrade over the collected buffer.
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
    requestPermission,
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

  global.MTT = global.MTT || {};
  global.MTT.audioInput = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
