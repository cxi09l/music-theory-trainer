import { describe, it, expect } from "vitest";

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

async function connected(now, ...names) {
  const ports = (names.length ? names : ["a"]).map((n) => fakePort(n, n));
  const m = midiInput.create({ navigator: fakeNavigator(ports), now: now || (() => 0) });
  await m.connect();
  const events = [];
  m.subscribe((e) => events.push(e));
  return { m, events, ports };
}

describe("midiInput messages", () => {
  it("emits note on and off, treating velocity 0 as note off", async () => {
    const { events, ports: [a] } = await connected();
    send(a, [ON | 3, 60, 90], 10);
    send(a, [ON | 3, 60, 0], 20);
    send(a, [ON, 62, 50], 30);
    send(a, [OFF, 62, 64], 40);
    expect(events).toEqual([
      { type: "noteon", midi: 60, velocity: 90, time: 10 },
      { type: "noteoff", midi: 60, time: 20 },
      { type: "noteon", midi: 62, velocity: 50, time: 30 },
      { type: "noteoff", midi: 62, time: 40 },
    ]);
  });

  it("tracks every key of a chord", async () => {
    const { m, ports: [a] } = await connected();
    [60, 64, 67].forEach((n, i) => send(a, [ON, n, 70], i + 1));
    expect(m.held()).toEqual([60, 64, 67]);
    send(a, [OFF, 64, 0], 5);
    expect(m.held()).toEqual([60, 67]);
  });

  it("hears a key press once when two inputs both deliver it", async () => {
    const { events, ports: [bt, usb] } = await connected(null, "bt", "usb");
    send(bt, [ON, 60, 70], 100);
    send(usb, [ON, 60, 70], 101);
    send(bt, [CC, 64, 127], 150);
    send(usb, [CC, 64, 127], 151);
    send(usb, [OFF, 60, 64], 300);
    send(bt, [OFF, 60, 64], 302);
    expect(events.map((e) => e.type)).toEqual(["noteon", "pedal", "noteoff"]);
  });

  it("hears a key press once when the inputs stamp it on different clocks", async () => {
    let clock = 1000;
    const { events, ports: [bt, usb] } = await connected(() => clock, "bt", "usb");
    send(usb, [ON, 60, 70], 5);
    clock += 70;
    send(bt, [ON, 60, 70], 9000);
    expect(events.filter((e) => e.type === "noteon")).toHaveLength(1);
  });

  it("keeps a repeat from a second input once the duplicate window has passed", async () => {
    let clock = 1000;
    const { events, ports: [bt, usb] } = await connected(() => clock, "bt", "usb");
    send(bt, [ON, 60, 70], 100);
    send(bt, [OFF, 60, 64], 110);
    clock += 120;
    send(usb, [ON, 60, 70], 120);
    expect(events.filter((e) => e.type === "noteon")).toHaveLength(2);
  });

  it("keeps fast repeats on the same input", async () => {
    const { events, ports: [a] } = await connected();
    send(a, [ON, 60, 70], 100);
    send(a, [OFF, 60, 0], 105);
    send(a, [ON, 60, 70], 110);
    expect(events.filter((e) => e.type === "noteon")).toHaveLength(2);
  });

  it("reduces a continuous sustain pedal to down and up changes", async () => {
    const { events, ports: [a] } = await connected();
    [0, 20, 63, 64, 90, 127, 100, 70, 40, 0].forEach((v, i) => send(a, [CC, 64, v], (i + 1) * 10));
    expect(events).toEqual([
      { type: "pedal", down: true, time: 40 },
      { type: "pedal", down: false, time: 90 },
    ]);
  });

  it("ignores other controllers and system messages", async () => {
    const { events, ports: [a] } = await connected();
    send(a, [CC, 1, 100], 1);
    send(a, [0xe0, 0, 64], 1);
    send(a, [0xf8], 1);
    expect(events).toEqual([]);
  });

  it("falls back to the clock when a message has no timestamp", async () => {
    const { events, ports: [a] } = await connected(() => 1234);
    send(a, [ON, 60, 70], 0);
    expect(events[0].time).toBe(1234);
  });

  it("keeps delivering to other subscribers when one throws", async () => {
    const { m, ports: [a] } = await connected();
    m.subscribe(() => { throw new Error("boom"); });
    const later = [];
    m.subscribe((e) => later.push(e));
    send(a, [ON, 60, 70], 1);
    expect(later).toHaveLength(1);
  });
});

describe("midiInput.record", () => {
  it("returns notes and onsets relative to the start of the take", async () => {
    let t = 1000;
    const { m, ports: [a] } = await connected(() => t);
    const stop = m.record();
    send(a, [ON, 60, 80], 1100);
    send(a, [ON, 64, 60], 1300);
    send(a, [OFF, 60, 0], 1400);
    send(a, [OFF, 64, 0], 1500);
    send(a, [ON, 67, 90], 1600);
    t = 2000;
    const take = stop();
    expect(take.notes).toEqual([
      { midi: 60, velocity: 80, onsetMs: 100, endMs: 400 },
      { midi: 64, velocity: 60, onsetMs: 300, endMs: 500 },
      { midi: 67, velocity: 90, onsetMs: 600, endMs: 1000 },
    ]);
    expect(take.onsets).toEqual([100, 300, 600]);
  });

  it("feeds the sing-back grader directly", async () => {
    let t = 0;
    const { m, ports: [a] } = await connected(() => t);
    const stop = m.record();
    [[60, 1], [62, 500], [64, 1000]].forEach(([midi, at]) => {
      send(a, [ON, midi, 70], at);
      send(a, [OFF, midi, 0], at + 450);
    });
    t = 1500;
    const result = globalThis.MTT.singGrade.grade(stop().notes, { midis: [60, 62, 64], durations: [1, 1, 1] });
    expect(result.pass).toBe(true);
    expect(result.pitch.score).toBe(1);
  });
});
