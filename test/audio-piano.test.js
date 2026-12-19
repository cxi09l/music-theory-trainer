import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PRESET = "_tone_0000_FluidR3_GM_sf2_file";

const created = [];
const adjusted = [];
const queued = [];

class FakeContext {
  constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; created.push(this); }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  resume() { this.state = "running"; return Promise.resolve(); }
}

function FakePlayer() {
  this.adjustPreset = (ctx, preset) => adjusted.push(preset);
  this.queueWaveTable = (ctx, dest, preset, when, pitch) => queued.push(pitch);
}

let piano;
beforeAll(() => {
  globalThis.AudioContext = FakeContext;
  globalThis.WebAudioFontPlayer = FakePlayer;
  globalThis[PRESET] = { zones: [{}, {}, {}] };
  piano = require("../src/audio-piano.js");
});

afterAll(() => {
  delete globalThis.AudioContext;
  delete globalThis.WebAudioFontPlayer;
  delete globalThis[PRESET];
});

describe("audioPiano readiness", () => {
  it("starts decoding on the first readiness check but is not ready until every zone has a buffer", () => {
    expect(piano.isReady()).toBe(false);
    expect(created).toHaveLength(1);
    expect(adjusted).toEqual([globalThis[PRESET]]);

    const zones = globalThis[PRESET].zones;
    zones[0].buffer = {};
    zones[1].buffer = {};
    expect(piano.isReady()).toBe(false);
    zones[2].buffer = {};
    expect(piano.isReady()).toBe(true);
    expect(created).toHaveLength(1);
  });

  it("plays on the engine whose samples it decoded", () => {
    piano.sequence([60, 64, 67]);
    expect(queued).toEqual([60, 64, 67]);
    expect(created).toHaveLength(1);
    expect(created[0].state).toBe("running");
  });
});
