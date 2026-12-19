// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const { app, midiInput, audio } = globalThis.MTT;

function scaffold() {
  document.body.innerHTML = `
    <header class="appbar">
      <nav class="tabs"><button type="button" data-tab="home" class="active">Home</button></nav>
      <select id="grade-select"></select>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore() {
  const m = new Map([["mtt.v1", JSON.stringify({ stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true, sound: true } })]]);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

async function connectedPiano() {
  const port = { id: "kbd", name: "Piano", manufacturer: "", state: "connected", onmidimessage: null };
  const midi = midiInput.create({
    navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map([["kbd", port]]), onstatechange: null }) },
  });
  await midi.connect();
  const press = (note) => port.onmidimessage({ data: Uint8Array.from([0x90, note, 70]), timeStamp: 0 });
  return { midi, press };
}

function openQuestion(inst, topicId, objectiveId) {
  const topic = inst.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === topicId);
  const q = objectiveId
    ? topic.questions.forObjective(objectiveId, globalThis.MTT.rng.create("bleed"))
    : topic.questions(globalThis.MTT.rng.create("bleed"));
  inst.router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
  return q;
}

const buttonByText = (re) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent));
const replayButtons = () => [...document.querySelectorAll(".audio-btn")];

const piano = { cancelled: 0, preload() {}, isReady: () => true, note() {}, sequence() {}, sequenceRhythm() {}, events() {}, cancel() { this.cancelled++; } };

let mic;
const ai = globalThis.MTT.audioInput;
const real = { isAvailable: ai.isAvailable, pitch: ai.startPitchDetection, onset: ai.startOnsetDetection };

beforeEach(() => {
  globalThis.AudioContext = class {};
  globalThis.MTT.audioPiano = piano;
  piano.cancelled = 0;
  mic = { onPitch: null, onFrame: null, stopped: 0 };
  ai.isAvailable = () => true;
  const m = mic;
  ai.startPitchDetection = async (cb) => { m.onPitch = cb; return () => { m.stopped++; }; };
  ai.startOnsetDetection = async (cb) => { m.onFrame = cb; return () => { m.stopped++; }; };
});

afterEach(() => {
  vi.useRealTimers();
  ai.isAvailable = real.isAvailable;
  ai.startPitchDetection = real.pitch;
  ai.startOnsetDetection = real.onset;
  audio.cancel();
  delete globalThis.MTT.audioPiano;
  delete globalThis.AudioContext;
});

async function boot(midi) {
  scaffold();
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  window.location.hash = "";
  return app.boot({ document, storage: fakeStore(), seed: "mic-bleed", midi: midi || midiInput.create({ navigator: {} }) });
}

async function startSinging() {
  document.querySelector(".mic-sequence-panel .mic-start-btn").click();
  await vi.waitFor(() => expect(document.querySelector(".mic-sequence-panel > .mic-status").textContent).toMatch(/Sing the whole phrase/));
}

const takeResult = () => document.querySelector(".mic-sequence-panel > .mic-seq-result");

describe("sight-singing takes only score the singer", () => {
  it("silences the question audio and locks every playback control while the mic listens", async () => {
    const inst = await boot();
    openQuestion(inst, "g4-aural-sight-sing");
    expect(replayButtons().length).toBeGreaterThan(0);
    await startSinging();

    expect(piano.cancelled).toBeGreaterThan(0);
    expect(replayButtons().every((b) => b.disabled)).toBe(true);
    expect(buttonByText(/Play it on the piano/).disabled).toBe(true);
  });

  it("voids a take during which the app played a sound", async () => {
    const inst = await boot();
    openQuestion(inst, "g4-aural-sight-sing");
    await startSinging();
    mic.onPitch({ midi: 64, cents: 0, clarity: 0.95 });
    audio.note(60);

    expect(takeResult().textContent).toMatch(/app played sound/);
    expect(buttonByText(/Score it/)).toBeUndefined();
    expect(buttonByText(/Try again/)).toBeTruthy();
    expect(mic.stopped).toBe(1);
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
  });

  it("voids a take during which the MIDI piano played a note", async () => {
    const { midi, press } = await connectedPiano();
    const inst = await boot(midi);
    openQuestion(inst, "g4-aural-sight-sing");
    await startSinging();
    press(64);

    expect(takeResult().textContent).toMatch(/piano sounded/);
    expect(buttonByText(/Score it/)).toBeUndefined();
    expect(Object.keys(inst.store.srsMap())).toHaveLength(0);
  });

  it("scores a clean take and unlocks playback afterwards", async () => {
    const inst = await boot();
    const q = openQuestion(inst, "g4-aural-sight-sing");
    vi.useFakeTimers();
    await startSinging();
    q.micTask.targets.forEach((t) => { for (let i = 0; i < 4; i++) mic.onPitch({ midi: t.midi, cents: 0, clarity: 0.95 }); });
    for (let i = 0; i < 16; i++) mic.onPitch({ midi: null, cents: 0, clarity: 0 });

    expect(buttonByText(/Score it/)).toBeTruthy();
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
    expect(buttonByText(/Play it on the piano/).disabled).toBe(false);
  });
});

describe("clap-back takes", () => {
  async function startClapping(q) {
    vi.useFakeTimers();
    document.querySelector(".mic-clap-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(q.micTask.autoPlayAndRespondMs + 10);
    expect(mic.onFrame).toBeTruthy();
  }

  it("voids a take during which the app played a sound", async () => {
    const inst = await boot();
    const q = openQuestion(inst, "g4-aural-time", "aural-rhythm.clap-metre.perform.g4");
    await startClapping(q);
    expect(replayButtons().every((b) => b.disabled)).toBe(true);
    audio.note(60);

    expect(document.querySelector(".mic-clap-panel .seq-score").textContent).toMatch(/app played sound/);
    expect(buttonByText(/Score it/)).toBeUndefined();
    expect(replayButtons().every((b) => !b.disabled)).toBe(true);
  });

  it("keeps a take that a piano tap sounded in, since tapping is the rhythm", async () => {
    const { midi, press } = await connectedPiano();
    const inst = await boot(midi);
    const q = openQuestion(inst, "g4-aural-time", "aural-rhythm.clap-metre.perform.g4");
    await startClapping(q);
    press(60);

    expect(document.querySelector(".mic-clap-panel .seq-score")).toBe(null);
    expect(mic.stopped).toBe(0);
  });
});
