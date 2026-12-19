/* midi-input.js - MIDI keyboard input via the Web MIDI API.
 *
 * Turns raw MIDI messages from every connected input into a small stream of
 * musical events, and can record a "take" in the same shape the microphone
 * graders consume (notes with onset/end times, plus bare onset times).
 *
 * Browser support: Chromium and Firefox expose Web MIDI natively. Every iPad
 * browser runs on WebKit, which does not, so on iPad this only works inside a
 * Web-MIDI-bridging browser such as MIDIWeb. `isAvailable()` is the gate.
 *
 * Instruments that offer more than one transport (a digital piano with USB and
 * Bluetooth MIDI, say) appear as several inputs delivering the same messages.
 * A note-on for the same key from a different input arriving within
 * DUPLICATE_WINDOW_MS is dropped, so the stream carries one event per key
 * press; the matching note-off and pedal copies fall away because they change
 * no state. Repeats on the same input are always kept. Arrival time is
 * compared, not the event timeStamp, because bridges may stamp each port on
 * its own clock and Bluetooth lags USB.
 *
 * Sustain pedals may send a continuous position (half-pedalling); it is
 * reduced to down/up at the MIDI convention threshold of 64, and only changes
 * are emitted.
 *
 * Events passed to subscribers:
 *   { type: "noteon",  midi, velocity, time }
 *   { type: "noteoff", midi, time }
 *   { type: "pedal",   down, time }
 *   { type: "inputs",  inputs: [{ id, name, manufacturer }] }
 * `time` is a DOMHighResTimeStamp on the performance.now() clock.
 *
 * Public surface: global `MTT.midiInput`, plus `MTT.midiInput.create(opts)`.
 */
(function (global) {
  "use strict";

  const DUPLICATE_WINDOW_MS = 100;
  const PEDAL_THRESHOLD = 64;
  const SUSTAIN_CC = 64;

  /**
   * @param {{ navigator?: object, now?: () => number }} [opts]
   */
  function create(opts) {
    opts = opts || {};
    const nav = opts.navigator !== undefined ? opts.navigator : global.navigator;
    const now = opts.now || (() => (global.performance && global.performance.now ? global.performance.now() : Date.now()));

    let access = null;
    let connecting = null;
    const listeners = [];
    const keysDown = new Set();
    let pedalDown = false;
    const recentNoteOns = [];

    function isAvailable() {
      return !!(nav && typeof nav.requestMIDIAccess === "function");
    }

    function isConnected() {
      return !!access;
    }

    function emit(event) {
      listeners.slice().forEach((fn) => {
        try { fn(event); } catch { /* one bad listener must not starve the others */ }
      });
    }

    function subscribe(fn) {
      listeners.push(fn);
      return () => {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    }

    function inputs() {
      if (!access) return [];
      const out = [];
      access.inputs.forEach((port) => {
        if (port.state && port.state !== "connected") return;
        out.push({ id: port.id, name: port.name || "MIDI input", manufacturer: port.manufacturer || "" });
      });
      return out;
    }

    function isDuplicateNoteOn(midi, port, time) {
      while (recentNoteOns.length && time - recentNoteOns[0].time > DUPLICATE_WINDOW_MS) recentNoteOns.shift();
      const dup = recentNoteOns.some((r) => r.midi === midi && r.port !== port);
      recentNoteOns.push({ midi, port, time });
      return dup;
    }

    function handleMessage(data, time, port) {
      if (!data || data.length < 2) return;
      const type = data[0] & 0xf0;
      const d1 = data[1], d2 = data[2] || 0;
      const t = time > 0 ? time : now();

      if (type === 0x90 && d2 > 0) {
        if (isDuplicateNoteOn(d1, port, now())) return;
        keysDown.add(d1);
        emit({ type: "noteon", midi: d1, velocity: d2, time: t });
      } else if (type === 0x80 || type === 0x90) {
        if (!keysDown.delete(d1)) return;
        emit({ type: "noteoff", midi: d1, time: t });
      } else if (type === 0xb0 && d1 === SUSTAIN_CC) {
        const down = d2 >= PEDAL_THRESHOLD;
        if (down === pedalDown) return;
        pedalDown = down;
        emit({ type: "pedal", down, time: t });
      }
    }

    function wirePorts() {
      access.inputs.forEach((port) => {
        port.onmidimessage = (e) => handleMessage(e.data, e.timeStamp, port.id);
      });
    }

    function announceInputs() {
      const list = inputs();
      emit({ type: "inputs", inputs: list });
      return list;
    }

    /** Request access and start listening. Resolves to the connected inputs. */
    function connect() {
      if (access) return Promise.resolve(inputs());
      if (!isAvailable()) return Promise.reject(new Error("This browser has no Web MIDI support."));
      if (!connecting) {
        connecting = Promise.resolve(nav.requestMIDIAccess({ sysex: false })).then((a) => {
          access = a;
          wirePorts();
          access.onstatechange = () => {
            wirePorts();
            announceInputs();
          };
          return announceInputs();
        }).finally(() => { connecting = null; });
      }
      return connecting;
    }

    function disconnect() {
      if (!access) return;
      access.inputs.forEach((port) => { port.onmidimessage = null; });
      access.onstatechange = null;
      access = null;
      keysDown.clear();
      pedalDown = false;
      recentNoteOns.length = 0;
      emit({ type: "inputs", inputs: [] });
    }

    /** Keys physically held down, ascending. */
    function held() {
      return [...keysDown].sort((a, b) => a - b);
    }

    /**
     * Start recording. The returned function stops it and returns the take:
     *   notes   [{ midi, velocity, onsetMs, endMs }] in onset order, times
     *           relative to the start; a key still down at stop ends then
     *   onsets  onset times in ms, for the rhythm graders
     */
    function record() {
      const t0 = now();
      const events = [];
      const unsubscribe = subscribe((e) => {
        if (e.type === "noteon" || e.type === "noteoff") events.push(e);
      });
      return function stop() {
        unsubscribe();
        return toTake(events, t0, now());
      };
    }

    return {
      isAvailable, isConnected, connect, disconnect, subscribe,
      inputs, held, record,
    };
  }

  function toTake(events, t0, tEnd) {
    const open = new Map();
    const notes = [];
    events.forEach((e) => {
      if (e.type === "noteon") {
        if (open.has(e.midi)) open.get(e.midi).endMs = e.time - t0;
        const note = { midi: e.midi, velocity: e.velocity, onsetMs: e.time - t0, endMs: null };
        open.set(e.midi, note);
        notes.push(note);
      } else if (e.type === "noteoff" && open.has(e.midi)) {
        open.get(e.midi).endMs = e.time - t0;
        open.delete(e.midi);
      }
    });
    open.forEach((note) => { note.endMs = tEnd - t0; });
    return { notes, onsets: notes.map((n) => n.onsetMs) };
  }

  const api = create();
  api.create = create;

  global.MTT = global.MTT || {};
  global.MTT.midiInput = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
