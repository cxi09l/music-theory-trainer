/**
 * Runs in the page before any app script (page.addInitScript), so it is
 * serialised on its own: it may use nothing from this module's scope.
 *
 * Audio stays real: every AudioContext, scheduled source and the sampled
 * piano are the browser's own. The script only records them, under
 * `window.__e2e.audio`, so a test can ask what is still scheduled to sound.
 *
 * The microphone and Web MIDI are replaced at the API boundary, as headless
 * Chromium has neither a usable capture device nor MIDI ports:
 * - getUserMedia returns a stream rendered by an oscillator the test drives
 *   (`__e2e.mic.sing(hz)`, `__e2e.mic.silence()`), or rejects as a browser
 *   does when permission is denied or no device exists (`__e2e.mic.mode`).
 * - requestMIDIAccess resolves to one input port the test plays
 *   (`__e2e.midi.press(note)`).
 */
export function installBoundary() {
  const NativeAC = window.AudioContext;
  const contexts = [];
  const sources = [];

  class RecordedAudioContext extends NativeAC {
    constructor(...args) {
      super(...args);
      contexts.push(this);
    }
  }
  window.AudioContext = RecordedAudioContext;

  const recorded = (node) => contexts.includes(node.context);
  // AudioBufferSourceNode declares its own start(), so each prototype that
  // has one is wrapped.
  [AudioScheduledSourceNode, AudioBufferSourceNode].forEach((Node) => {
    const proto = Node.prototype;
    if (Object.prototype.hasOwnProperty.call(proto, "start")) {
      const nativeStart = proto.start;
      proto.start = function (when, ...rest) {
        if (recorded(this)) sources.push({ node: this, start: Math.max(when || 0, this.context.currentTime), end: Infinity });
        return nativeStart.call(this, when, ...rest);
      };
    }
    if (Object.prototype.hasOwnProperty.call(proto, "stop")) {
      const nativeStop = proto.stop;
      proto.stop = function (when) {
        const entry = sources.find((s) => s.node === this);
        if (entry) entry.end = Math.max(when || 0, this.context.currentTime);
        return nativeStop.call(this, when);
      };
    }
  });
  const nativeDisconnect = AudioNode.prototype.disconnect;
  AudioNode.prototype.disconnect = function (...args) {
    if (args.length === 0) {
      const entry = sources.find((s) => s.node === this);
      if (entry) entry.end = Math.min(entry.end, this.context.currentTime);
    }
    return nativeDisconnect.apply(this, args);
  };

  const audio = {
    starts: () => sources.length,
    startTimes: () => sources.map((s) => s.start),
    // Sources, of those started from index `from` on, that are sounding or
    // scheduled to on a context still running.
    pending: (from = 0, to = sources.length) => sources.slice(from, to)
      .filter((s) => s.node.context.state !== "closed" && s.end > s.node.context.currentTime).length,
    contexts: () => contexts.map((c) => ({ state: c.state, sampleRate: c.sampleRate })),
  };

  // The fake microphone's source renders on a native context, kept out of
  // `contexts`; the context the app opens to listen is recorded like any other.
  let micCtx = null;
  let micOsc = null;
  let micGain = null;
  const streams = [];
  const mic = {
    mode: "ok",
    requests: 0,
    sing(hz) {
      if (!micOsc) throw new Error("sing() before the app opened the microphone");
      micOsc.frequency.setValueAtTime(hz, micCtx.currentTime);
      micGain.gain.setValueAtTime(0.4, micCtx.currentTime);
    },
    silence() { if (micGain) micGain.gain.setValueAtTime(0, micCtx.currentTime); },
    liveTracks: () => streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length,
  };
  if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia = async () => {
      mic.requests++;
      if (mic.mode === "denied") throw new DOMException("Permission denied", "NotAllowedError");
      if (mic.mode === "missing") throw new DOMException("Requested device not found", "NotFoundError");
      if (!micCtx) {
        micCtx = new NativeAC();
        micOsc = micCtx.createOscillator();
        micGain = micCtx.createGain();
        micGain.gain.value = 0;
        micOsc.connect(micGain);
        micOsc.start();
      }
      const dest = micCtx.createMediaStreamDestination();
      micGain.connect(dest);
      streams.push(dest.stream);
      return dest.stream;
    };
  }

  const port = { id: "e2e-kbd", name: "E2E Piano", manufacturer: "", state: "connected", onmidimessage: null };
  const midi = {
    press(note, velocity = 80) {
      const t = performance.now();
      port.onmidimessage && port.onmidimessage({ data: Uint8Array.from([0x90, note, velocity]), timeStamp: t });
      port.onmidimessage && port.onmidimessage({ data: Uint8Array.from([0x80, note, 0]), timeStamp: t + 120 });
    },
  };
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([[port.id, port]]), outputs: new Map(), onstatechange: null });

  window.__e2e = { audio, mic, midi };
}
