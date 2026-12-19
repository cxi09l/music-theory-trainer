import { describe, it, expect, beforeEach } from "vitest";

const { midiInput } = globalThis.MTT;

const ON = 0x90, OFF = 0x80, CC = 0xb0;

function fakePort(id, name) {
  return { id, name, manufacturer: "Test", state: "connected", onmidimessage: null };
}

function fakeNavigator(ports) {
  const access = { inputs: new Map(ports.map((p) => [p.id, p])), onstatechange: null };
  let requests = 0;
  return {
    access,
    get requests() { return requests; },
    requestMIDIAccess: () => { requests++; return Promise.resolve(access); },
  };
}

function send(port, data, timeStamp) {
  port.onmidimessage({ data: Uint8Array.from(data), timeStamp });
}

describe("midiInput availability", () => {
  it("is unavailable without navigator.requestMIDIAccess", async () => {
    const m = midiInput.create({ navigator: {} });
    expect(m.isAvailable()).toBe(false);
    await expect(m.connect()).rejects.toThrow(/no Web MIDI/);
  });

  it("is available when the browser exposes Web MIDI", () => {
    expect(midiInput.create({ navigator: fakeNavigator([]) }).isAvailable()).toBe(true);
  });
});

describe("midiInput connection", () => {
  it("lists connected inputs and reports them to subscribers", async () => {
    const nav = fakeNavigator([fakePort("bt", "ATX4 Bluetooth"), fakePort("usb", "USB-MIDI")]);
    const m = midiInput.create({ navigator: nav });
    const seen = [];
    m.subscribe((e) => seen.push(e));
    const inputs = await m.connect();
    expect(inputs.map((i) => i.name)).toEqual(["ATX4 Bluetooth", "USB-MIDI"]);
    expect(seen).toEqual([{ type: "inputs", inputs }]);
    expect(m.isConnected()).toBe(true);
  });

  it("requests access once however often connect is called", async () => {
    const nav = fakeNavigator([fakePort("a", "A")]);
    const m = midiInput.create({ navigator: nav });
    await Promise.all([m.connect(), m.connect()]);
    await m.connect();
    expect(nav.requests).toBe(1);
  });

  it("listens to an input plugged in after connecting", async () => {
    const nav = fakeNavigator([]);
    const m = midiInput.create({ navigator: nav });
    await m.connect();
    const late = fakePort("late", "Late keyboard");
    nav.access.inputs.set("late", late);
    const seen = [];
    m.subscribe((e) => seen.push(e));
    nav.access.onstatechange();
    send(late, [ON, 60, 80], 5);
    expect(seen.map((e) => e.type)).toEqual(["inputs", "noteon"]);
    expect(seen[0].inputs.map((i) => i.name)).toEqual(["Late keyboard"]);
  });

  it("stops listening and forgets held keys on disconnect", async () => {
    const port = fakePort("a", "A");
    const m = midiInput.create({ navigator: fakeNavigator([port]) });
    await m.connect();
    send(port, [ON, 60, 80], 1);
    m.disconnect();
    expect(port.onmidimessage).toBe(null);
    expect(m.held()).toEqual([]);
    expect(m.isConnected()).toBe(false);
  });
});

describe("midiInput messages", () => {
  let m, events;
  beforeEach(() => {
    m = midiInput.create({ navigator: {}, now: () => 0 });
    events = [];
    m.subscribe((e) => events.push(e));
  });

  it("emits note on and off, treating velocity 0 as note off", () => {
    m.handleMessage([ON | 3, 60, 90], 10, "a");
    m.handleMessage([ON | 3, 60, 0], 20, "a");
    m.handleMessage([ON, 62, 50], 30, "a");
    m.handleMessage([OFF, 62, 64], 40, "a");
    expect(events).toEqual([
      { type: "noteon", midi: 60, velocity: 90, time: 10 },
      { type: "noteoff", midi: 60, time: 20 },
      { type: "noteon", midi: 62, velocity: 50, time: 30 },
      { type: "noteoff", midi: 62, time: 40 },
    ]);
  });

  it("tracks every key of a chord", () => {
    [60, 64, 67].forEach((n, i) => m.handleMessage([ON, n, 70], i, "a"));
    expect(m.held()).toEqual([60, 64, 67]);
    m.handleMessage([OFF, 64, 0], 5, "a");
    expect(m.held()).toEqual([60, 67]);
  });

  it("drops an identical message arriving from a second input", () => {
    m.handleMessage([ON, 60, 70], 100, "bt");
    m.handleMessage([ON, 60, 70], 101, "usb");
    m.handleMessage([OFF, 60, 64], 300, "usb");
    m.handleMessage([OFF, 60, 64], 302, "bt");
    expect(events.map((e) => e.type)).toEqual(["noteon", "noteoff"]);
  });

  it("keeps a repeat from a second input once the duplicate window has passed", () => {
    m.handleMessage([ON, 60, 70], 100, "bt");
    m.handleMessage([OFF, 60, 64], 110, "bt");
    m.handleMessage([ON, 60, 70], 100 + midiInput.DUPLICATE_WINDOW_MS + 1, "usb");
    expect(events.filter((e) => e.type === "noteon")).toHaveLength(2);
  });

  it("keeps fast repeats on the same input", () => {
    m.handleMessage([ON, 60, 70], 100, "a");
    m.handleMessage([OFF, 60, 0], 105, "a");
    m.handleMessage([ON, 60, 70], 110, "a");
    expect(events.filter((e) => e.type === "noteon")).toHaveLength(2);
  });

  it("reduces a continuous sustain pedal to down and up changes", () => {
    [0, 20, 63, 64, 90, 127, 100, 70, 40, 0].forEach((v, i) => m.handleMessage([CC, 64, v], i * 10, "a"));
    expect(events).toEqual([
      { type: "pedal", down: true, time: 30 },
      { type: "pedal", down: false, time: 80 },
    ]);
  });

  it("keeps released notes sounding while the pedal is down", () => {
    m.handleMessage([CC, 64, 127], 0, "a");
    m.handleMessage([ON, 50, 70], 10, "a");
    m.handleMessage([OFF, 50, 0], 20, "a");
    m.handleMessage([ON, 57, 70], 30, "a");
    expect(m.held()).toEqual([57]);
    expect(m.sounding()).toEqual([50, 57]);
    m.handleMessage([CC, 64, 0], 40, "a");
    expect(m.sounding()).toEqual([57]);
  });

  it("ignores other controllers and system messages", () => {
    m.handleMessage([CC, 1, 100], 0, "a");
    m.handleMessage([0xe0, 0, 64], 0, "a");
    m.handleMessage([0xf8], 0, "a");
    expect(events).toEqual([]);
  });

  it("falls back to the clock when a message has no timestamp", () => {
    const timed = midiInput.create({ navigator: {}, now: () => 1234 });
    const seen = [];
    timed.subscribe((e) => seen.push(e));
    timed.handleMessage([ON, 60, 70], 0, "a");
    expect(seen[0].time).toBe(1234);
  });

  it("keeps delivering to other subscribers when one throws", () => {
    m.subscribe(() => { throw new Error("boom"); });
    const later = [];
    m.subscribe((e) => later.push(e));
    m.handleMessage([ON, 60, 70], 1, "a");
    expect(later).toHaveLength(1);
  });
});

describe("midiInput.record", () => {
  it("returns notes and onsets relative to the start of the take", () => {
    let t = 1000;
    const m = midiInput.create({ navigator: {}, now: () => t });
    const stop = m.record();
    m.handleMessage([ON, 60, 80], 1100, "a");
    m.handleMessage([ON, 64, 60], 1300, "a");
    m.handleMessage([OFF, 60, 0], 1400, "a");
    m.handleMessage([OFF, 64, 0], 1500, "a");
    m.handleMessage([ON, 67, 90], 1600, "a");
    t = 2000;
    const take = stop();
    expect(take.notes).toEqual([
      { midi: 60, velocity: 80, onsetMs: 100, endMs: 400 },
      { midi: 64, velocity: 60, onsetMs: 300, endMs: 500 },
      { midi: 67, velocity: 90, onsetMs: 600, endMs: 1000 },
    ]);
    expect(take.onsets).toEqual([100, 300, 600]);
  });

  it("feeds the sing-back grader directly", () => {
    const { singGrade } = globalThis.MTT;
    const events = [];
    [[60, 0], [62, 500], [64, 1000]].forEach(([midi, t]) => {
      events.push({ type: "noteon", midi, velocity: 70, time: t });
      events.push({ type: "noteoff", midi, time: t + 450 });
    });
    const take = midiInput.toTake(events, 0, 1500);
    const result = singGrade.grade(take.notes, { midis: [60, 62, 64], durations: [1, 1, 1] });
    expect(result.pass).toBe(true);
    expect(result.pitch.score).toBe(1);
  });
});
