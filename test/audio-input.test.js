import { describe, it, expect, afterEach } from "vitest";

const ai = globalThis.MTT.audioInput;
const { detectPitch } = ai;
const { midiToFreq } = globalThis.MTT.music;

const SR = 44100;

// A fundamental plus two weaker harmonics, roughly the spectrum of a sung or
// played note, over the 2048-sample window startPitchDetection analyses.
function tone(hz, size = 2048) {
  const buf = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const t = (2 * Math.PI * hz * i) / SR;
    buf[i] = Math.sin(t) + 0.5 * Math.sin(2 * t) + 0.25 * Math.sin(3 * t);
  }
  return buf;
}

describe("detectPitch", () => {
  it("reads every quarter-tone from C2 to C6 within 5 cents", () => {
    const worst = { cents: 0, midi: null };
    for (let midi = 36; midi <= 84; midi += 0.5) {
      const ref = midiToFreq(midi);
      const { hz } = detectPitch(tone(ref), SR);
      const c = Math.abs(1200 * Math.log2(hz / ref));
      if (c > worst.cents) Object.assign(worst, { cents: c, midi });
    }
    expect(worst.cents, `worst at MIDI ${worst.midi}`).toBeLessThan(5);
  });

  it("reports near-full clarity for a clean periodic tone", () => {
    for (const midi of [40, 52, 64, 76]) {
      const { clarity } = detectPitch(tone(midiToFreq(midi)), SR);
      expect(clarity).toBeGreaterThan(0.95);
    }
  });

  it("reads the sung octave when the second harmonic drowns the fundamental", () => {
    for (let midi = 40; midi <= 72; midi++) {
      const hz = midiToFreq(midi);
      const buf = Float32Array.from({ length: 2048 }, (_, i) => {
        const t = (2 * Math.PI * hz * i) / SR;
        return 0.25 * Math.sin(t) + Math.sin(2 * t);
      });
      expect(Math.abs(1200 * Math.log2(detectPitch(buf, SR).hz / hz)), `MIDI ${midi}`).toBeLessThan(50);
    }
  });

  it("does not hear a pitch in noise", () => {
    let seed = 1;
    const noise = Float32Array.from({ length: 2048 }, () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    });
    expect(detectPitch(noise, SR).clarity).toBeLessThan(ai.MIN_CLARITY);
  });

  it("reports low clarity for silence", () => {
    expect(detectPitch(new Float32Array(2048), SR).clarity).toBeLessThan(0.5);
  });

  it("ignores a clean tone too faint to be the singer", () => {
    const faint = tone(midiToFreq(64)).map((x) => x * 0.0005);
    expect(detectPitch(faint, SR)).toEqual({ hz: 0, clarity: 0 });
  });
});

describe("microphone takes", () => {
  const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const realAC = globalThis.AudioContext;

  afterEach(() => {
    ai.stop();
    if (realNavigator) Object.defineProperty(globalThis, "navigator", realNavigator);
    globalThis.AudioContext = realAC;
    delete globalThis.AudioWorkletNode;
  });

  // fakeMic() plus an AudioWorklet whose module load resolves or rejects.
  function fakeWorkletMic(loads = true) {
    const mic = fakeMic();
    const nodes = [];
    const analysers = [];
    const Base = globalThis.AudioContext;
    globalThis.AudioContext = class extends Base {
      constructor() {
        super();
        this.destination = {};
        this.audioWorklet = { addModule: () => (loads ? Promise.resolve() : Promise.reject(new Error("blocked"))) };
      }
      createGain() { return { gain: { value: 1 }, connect() {} }; }
      createAnalyser() { const a = super.createAnalyser(); analysers.push(a); return a; }
    };
    globalThis.AudioWorkletNode = class {
      constructor(ctx, name, options) {
        Object.assign(this, { ctx, name, options, port: { onmessage: null }, disconnected: false });
        nodes.push(this);
      }
      connect() {}
      disconnect() { this.disconnected = true; }
    };
    return Object.assign(mic, { nodes, analysers });
  }

  function fakeMic() {
    const contexts = [];
    const streams = [];
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { mediaDevices: { getUserMedia: async () => {
        const track = { stopped: false, stop() { this.stopped = true; } };
        const stream = { track, getTracks: () => [track] };
        streams.push(stream);
        return stream;
      } } },
    });
    globalThis.AudioContext = class {
      constructor() { this.state = "running"; this.sampleRate = SR; this.closed = false; contexts.push(this); }
      createAnalyser() { return { getFloatTimeDomainData() {} }; }
      createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
      close() { this.closed = true; return Promise.resolve(); }
    };
    return { contexts, streams };
  }

  it("closes the take's AudioContext and releases the mic when stopped", async () => {
    const { contexts, streams } = fakeMic();
    const stop = await ai.startOnsetDetection(() => {});
    stop();
    expect(contexts[0].closed).toBe(true);
    expect(streams[0].track.stopped).toBe(true);
  });

  it("does not open a take stopped while the mic permission was pending", async () => {
    const { contexts, streams } = fakeMic();
    const pending = ai.startPitchDetection(() => {});
    ai.stop();
    await pending;
    expect(contexts).toHaveLength(0);
    expect(streams[0].track.stopped).toBe(true);
  });

  it("a stale take's stop leaves the newer take running", async () => {
    const { contexts, streams } = fakeMic();
    const stopOld = await ai.startPitchDetection(() => {});
    await ai.startPitchDetection(() => {});
    expect(contexts[0].closed).toBe(true);
    stopOld();
    expect(contexts[1].closed).toBe(false);
    expect(streams[1].track.stopped).toBe(false);
  });

  it("streams clap energy frames from the worklet, timed by the audio clock", async () => {
    const { nodes, analysers } = fakeWorkletMic();
    const frames = [];
    await ai.startOnsetDetection((f) => frames.push(f));
    expect(analysers).toHaveLength(0);
    const { mode, hopSize, windowSize } = nodes[0].options.processorOptions;
    expect({ mode, hopSize, windowSize }).toEqual({ mode: "energy", hopSize: Math.round(SR * ai.ONSET_HOP_MS / 1000), windowSize: 1024 });
    nodes[0].port.onmessage({ data: { t: 16, energy: 0.2 } });
    expect(frames).toEqual([{ t: 16, energy: 0.2 }]);
  });

  it("detects pitch from worklet sample frames at the take's sample rate", async () => {
    const { nodes } = fakeWorkletMic();
    const pitches = [];
    await ai.startPitchDetection((p) => pitches.push(p));
    nodes[0].port.onmessage({ data: { t: 80, buf: tone(midiToFreq(67)) } });
    expect(pitches[0].midi).toBe(67);
  });

  it("releases the worklet, stream and context when the take stops", async () => {
    const { nodes, contexts, streams } = fakeWorkletMic();
    const stop = await ai.startOnsetDetection(() => {});
    stop();
    expect(nodes[0].port.onmessage).toBe(null);
    expect(nodes[0].disconnected).toBe(true);
    expect(contexts[0].closed).toBe(true);
    expect(streams[0].track.stopped).toBe(true);
  });

  it("falls back to polling an analyser when the worklet module will not load", async () => {
    const { nodes, analysers } = fakeWorkletMic(false);
    await ai.startOnsetDetection(() => {});
    expect(nodes).toHaveLength(0);
    expect(analysers).toHaveLength(1);
  });
});
