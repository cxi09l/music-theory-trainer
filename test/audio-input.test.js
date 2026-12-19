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
  });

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
});
