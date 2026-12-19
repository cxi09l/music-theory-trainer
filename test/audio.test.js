import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";
import { standIn } from "./stand-in.js";

const { audio } = globalThis.MTT;

let ready;
let failed;
let played;
const fakePiano = {
  preload() {},
  isReady: () => ready,
  hasFailed: () => failed,
  sequence: (notes) => played.push(notes),
  events: (list) => played.push(list.map((e) => e.notes)),
  cancel() {},
};

let restorePiano = () => {};
const loading = [];
const unsubscribe = audio.onLoadingChange((on) => loading.push(on));

beforeEach(() => {
  vi.useFakeTimers();
  ready = false;
  failed = false;
  played = [];
  loading.length = 0;
  restorePiano = standIn(globalThis.MTT.audioPiano, fakePiano);
  globalThis.AudioContext = class {};
  audio.setEnabled(true);
});

afterEach(() => {
  audio.cancel();
  vi.useRealTimers();
  restorePiano();
});

afterAll(() => {
  unsubscribe();
  delete globalThis.AudioContext;
});

describe("sound notifications", () => {
  it("tells subscribers each time a sound starts, until they unsubscribe", async () => {
    ready = true;
    let heard = 0;
    const stop = audio.onSound(() => heard++);
    audio.sequence([60, 64]);
    audio.after(() => audio.note(67), 100);
    await vi.advanceTimersByTimeAsync(150);
    expect(heard).toBe(2);
    stop();
    audio.note(60);
    expect(heard).toBe(2);
  });

  it("stays quiet while sound is off", () => {
    ready = true;
    let heard = 0;
    const stop = audio.onSound(() => heard++);
    audio.setEnabled(false);
    audio.note(60);
    stop();
    expect(heard).toBe(0);
  });
});

describe("audio waits for the sampled piano", () => {
  it("holds a sound until the piano is ready, showing the loading state meanwhile", async () => {
    audio.sequence([60, 64]);
    expect(played).toEqual([]);
    expect(loading).toEqual([true]);

    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([[60, 64]]);
    expect(loading).toEqual([true, false]);
  });

  it("plays only the latest of several sounds requested while loading", async () => {
    audio.sequence([60]);
    audio.sequence([62]);
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([[62]]);
  });

  it("keeps every part of a layered sound requested while loading", async () => {
    audio.events([{ at: 0, beats: 2, notes: [48, 55] }, { at: 0, beats: 1, notes: [64] }, { at: 2, beats: 2, notes: [43, 50] }]);
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([[[48, 55], [64], [43, 50]]]);
  });

  it("does not wait for the piano where there is no Web Audio to play it", async () => {
    delete globalThis.AudioContext;
    await expect(audio.ready()).resolves.toBe(true);
    expect(loading).toEqual([]);
  });

  it("plays straight away once the piano is ready", () => {
    ready = true;
    audio.sequence([67]);
    expect(played).toEqual([[67]]);
    expect(loading).toEqual([]);
  });

  it("resolves ready() when the piano is, and false when cancelled first", async () => {
    const first = audio.ready();
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    await expect(first).resolves.toBe(true);

    ready = false;
    const second = audio.ready();
    audio.cancel();
    await expect(second).resolves.toBe(false);
  });

  it("drops a waiting sound on cancel", async () => {
    audio.sequence([60]);
    audio.cancel();
    expect(loading[loading.length - 1]).toBe(false);
    ready = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(played).toEqual([]);
  });

  it("gives up as soon as the piano's script fails to load", async () => {
    const fresh = (await import("../src/audio.js?piano-failure")).default;
    const states = [];
    fresh.onLoadingChange((on) => states.push(on));
    fresh.setEnabled(true);
    fresh.sequence([60]);
    failed = true;
    await vi.advanceTimersByTimeAsync(200);
    expect(states[states.length - 1]).toBe(false);
    fresh.sequence([62]);
    expect(played).toEqual([]);
    fresh.cancel();
  });

  it("gives up on a piano that never loads and stops waiting for it", async () => {
    audio.sequence([60]);
    await vi.advanceTimersByTimeAsync(10100);
    expect(loading[loading.length - 1]).toBe(false);
    await expect(audio.ready()).resolves.toBe(true);
    audio.sequence([62]);
    expect(played).toEqual([]);
  });
});
