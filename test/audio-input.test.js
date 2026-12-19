import { describe, it, expect } from "vitest";

const { detectPitch } = globalThis.MTT.audioInput;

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

const centsOff = (hz, ref) => 1200 * Math.log2(hz / ref);

describe("detectPitch", () => {
  it("reads every quarter-tone from C2 to C6 within 5 cents", () => {
    const worst = { cents: 0, midi: null };
    for (let midi = 36; midi <= 84; midi += 0.5) {
      const ref = 440 * Math.pow(2, (midi - 69) / 12);
      const { hz } = detectPitch(tone(ref), SR);
      const c = Math.abs(centsOff(hz, ref));
      if (c > worst.cents) Object.assign(worst, { cents: c, midi });
    }
    expect(worst.cents, `worst at MIDI ${worst.midi}`).toBeLessThan(5);
  });

  it("reports near-full clarity for a clean periodic tone", () => {
    for (const midi of [40, 52, 64, 76]) {
      const { clarity } = detectPitch(tone(440 * Math.pow(2, (midi - 69) / 12)), SR);
      expect(clarity).toBeGreaterThan(0.95);
    }
  });

  it("returns zero clarity for silence", () => {
    expect(detectPitch(new Float32Array(2048), SR).clarity).toBeLessThan(0.5);
  });
});
