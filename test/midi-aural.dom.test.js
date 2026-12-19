// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";

const { app, midiInput } = globalThis.MTT;

function scaffold() {
  document.body.innerHTML = `
    <header class="appbar">
      <nav class="tabs"><button type="button" data-tab="home" class="active">Home</button></nav>
      <select id="grade-select"></select>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

function fakeStore() {
  const m = new Map([["mtt.v1", JSON.stringify({ stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true, sound: false } })]]);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

async function connectedPiano() {
  const port = { id: "kbd", name: "Piano", manufacturer: "", state: "connected", onmidimessage: null };
  const midi = midiInput.create({
    navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map([["kbd", port]]), onstatechange: null }) },
  });
  await midi.connect();
  const press = (note, velocity, time) => {
    port.onmidimessage({ data: Uint8Array.from([0x90, note, velocity]), timeStamp: time });
    port.onmidimessage({ data: Uint8Array.from([0x80, note, 0]), timeStamp: time + 100 });
  };
  return { midi, press };
}

function bootWith(midi) {
  scaffold();
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  window.location.hash = "";
  return app.boot({ document, storage: fakeStore(), seed: "midi-aural", midi });
}

function topicById(inst, id) {
  return inst.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === id);
}

function openQuestion(inst, topicId, pick) {
  const topic = topicById(inst, topicId);
  const q = pick(topic);
  inst.router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
  return q;
}

const FAKED = ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"];

function tapKey(root, midi) {
  const key = root.querySelector(`.kb-key[data-midi="${midi}"]`);
  key.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
  key.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, button: 0 }));
}

const buttonByText = (re) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent));

describe("piano practice on sing-back tasks", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("pops up the on-screen piano when no MIDI keyboard is connected", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g4-aural-sight-sing", (t) => t.questions(globalThis.MTT.rng.create("s")));
    const box = document.querySelector(".piano-practice");
    expect(box.querySelector(".kb")).toBe(null);

    vi.useFakeTimers({ toFake: FAKED });
    buttonByText(/Play it on the piano/).click();
    await vi.advanceTimersByTimeAsync(10);
    expect(box.querySelector(".kb")).toBeTruthy();
    for (const t of q.micTask.targets) {
      tapKey(box, t.midi);
      await vi.advanceTimersByTimeAsync(500);
    }
    await vi.advanceTimersByTimeAsync(2500);

    const result = box.querySelector(".piano-practice-result");
    expect(result.querySelectorAll(".seq-note.match")).toHaveLength(q.micTask.targets.length);
    expect(Object.keys(inst.store.srsMap())).toHaveLength(0);
  });

  it("shows what was played but never scores the question", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-sight-sing", (t) => t.questions(globalThis.MTT.rng.create("s")));
    const box = document.querySelector(".piano-practice");
    expect(box.textContent).toMatch(/Only singing is scored/);

    vi.useFakeTimers();
    buttonByText(/Play it on the piano/).click();
    await vi.advanceTimersByTimeAsync(10);
    q.micTask.targets.forEach((t, i) => press(t.midi, 70, 1000 + i * 500));
    await vi.advanceTimersByTimeAsync(2500);

    const result = box.querySelector(".piano-practice-result");
    expect(result.hidden).toBe(false);
    expect(result.textContent).toMatch(/You played/);
    expect(result.querySelectorAll(".seq-note.match")).toHaveLength(q.micTask.targets.length);
    expect(result.textContent).toMatch(/Practice only/);
    expect(box.querySelector(".seq-btn-row")).toBe(null);
    expect(document.querySelector(".reveal")).toBe(null);
    expect(Object.keys(inst.store.srsMap())).toHaveLength(0);
  });
});

describe("piano practice on multi-phrase echo without a microphone", () => {
  it("steps through each phrase with its own piano practice", async () => {
    const { midi } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g1-aural-sing",
      (t) => t.questions.forObjective("aural-pitch.echo.perform.g1", globalThis.MTT.rng.create("echo")));
    expect(q.micTask.type).toBe("multiEcho");
    const panel = document.querySelector(".mic-multi-echo-panel");
    expect(panel.textContent).toMatch(`Phrase 1 of ${q.micTask.phrases.length}`);
    expect(panel.querySelector(".piano-practice")).toBeTruthy();

    buttonByText(/Phrase 2 of/).click();
    expect(panel.textContent).toMatch(`Phrase 2 of ${q.micTask.phrases.length}`);
    expect(panel.querySelector(".piano-practice")).toBeTruthy();
    expect(document.querySelectorAll(".mic-self-report button").length).toBeGreaterThan(0);
  });
});

describe("piano taps on rhythm tasks", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("scores a clap-back tapped on the piano when no microphone is available", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g4-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap")));
    expect(document.querySelector(".mic-clap-panel").textContent).toMatch(/tap it on the piano/);

    vi.useFakeTimers();
    buttonByText(/tap it on the piano/).click();
    await vi.advanceTimersByTimeAsync((q.micTask.autoPlayAndRespondMs || 1500) + 10);
    let t = 5000;
    press(60, 70, t);
    q.micTask.targetIOIs.forEach((gap) => { t += gap; press(60, 70, t); });
    await vi.advanceTimersByTimeAsync(Math.max(...q.micTask.targetIOIs) * 1.5 + 1000);
    vi.useRealTimers();

    buttonByText(/Score it/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Correct/);
  });

  it("scores a clap-back tapped on the on-screen piano", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g4-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.clap-metre.perform.g4", globalThis.MTT.rng.create("clap")));
    const panel = document.querySelector(".mic-clap-panel");

    vi.useFakeTimers({ toFake: FAKED });
    buttonByText(/tap it on the piano/).click();
    await vi.advanceTimersByTimeAsync((q.micTask.autoPlayAndRespondMs || 1500) + 10);
    tapKey(panel, 60);
    for (const gap of q.micTask.targetIOIs) {
      await vi.advanceTimersByTimeAsync(gap);
      tapKey(panel, 60);
    }
    await vi.advanceTimersByTimeAsync(Math.max(...q.micTask.targetIOIs) * 1.5 + 1000);
    vi.useRealTimers();

    buttonByText(/Score it/).click();
    expect(document.querySelector(".reveal").textContent).toMatch(/Correct/);
  });

  it("reads a harder piano tap as the strong beat of the pulse", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats, beatsPerBar } = q.micTask;

    vi.useFakeTimers();
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".mic-pulse-panel .mic-status").textContent).toMatch(/harder on the first beat/);
    const t0 = performance.now();
    for (let i = 0; i < totalBeats; i++) press(60, i % beatsPerBar === 0 ? 100 : 50, t0 + i * beatMs);
    await vi.advanceTimersByTimeAsync(beatMs * totalBeats + 700);

    const strongRow = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Strong beat/.test(r.textContent));
    expect(strongRow.textContent).toMatch(/100%/);
  });
});

describe("pulse tap buttons", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("times a tap from the touch, not the lift", async () => {
    const inst = bootWith(midiInput.create({ navigator: {} }));
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats } = q.micTask;

    vi.useFakeTimers({ toFake: FAKED });
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    const tap = buttonByText(/Tap \(Space\)/);
    for (let i = 0; i < totalBeats; i++) {
      tap.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
      await vi.advanceTimersByTimeAsync(i % 2 ? 250 : 50);
      tap.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      await vi.advanceTimersByTimeAsync(beatMs - (i % 2 ? 250 : 50));
    }
    await vi.advanceTimersByTimeAsync(700);

    const steady = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Steadiness/.test(r.textContent));
    expect(steady.textContent).toMatch(/100%/);
  });
});

describe("accent detection from touch", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("does not invent strong beats from an even touch", async () => {
    const { midi, press } = await connectedPiano();
    const inst = bootWith(midi);
    const q = openQuestion(inst, "g1-aural-time",
      (t) => t.questions.forObjective("aural-rhythm.pulse.perform.g1", globalThis.MTT.rng.create("pulse")));
    const { beatMs, totalBeats } = q.micTask;

    vi.useFakeTimers();
    document.querySelector(".mic-pulse-panel .mic-start-btn").click();
    await vi.advanceTimersByTimeAsync(0);
    const t0 = performance.now();
    for (let i = 0; i < totalBeats; i++) press(60, 64 + (i % 3), t0 + i * beatMs);
    await vi.advanceTimersByTimeAsync(beatMs * totalBeats + 700);
    vi.useRealTimers();

    const strongRow = [...document.querySelectorAll(".mic-pulse-panel .seq-row")].find((r) => /Strong beat/.test(r.textContent));
    expect(strongRow.textContent).toMatch(/(^|[^0-9])0%/);
  });
});
