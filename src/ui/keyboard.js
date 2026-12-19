/* keyboard.js - the on-screen piano keyboard.
 *
 * One row of <button> keys, so every key is focusable and plays with
 * Enter/Space as well as touch or mouse.
 *
 * source() turns the keyboard into a note source with the same interface as a
 * connected MIDI keyboard (MTT.midiInput: subscribe, record, held), so a task
 * written for a MIDI piano takes on-screen presses unchanged.
 *
 * Public surface: global `MTT.ui.keyboard`.
 *   create({ from?, to?, label?, sound?, onPress? })
 *     -> { el, keys(), highlight(midis), source() }
 * `from`/`to` are MIDI numbers (default C4 to C6); `sound` plays each key.
 */
(function (global) {
  "use strict";

  const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
  const VELOCITY = 80;
  const NOTE_ON = 0x90;
  const NOTE_OFF = 0x80;

  function nowMs() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }

  function noteName(midi) {
    const ai = global.MTT.audioInput;
    return ai && ai.midiToName ? ai.midiToName(midi) : "MIDI note " + midi;
  }

  function create(options) {
    const opts = options || {};
    const from = opts.from != null ? opts.from : 60;
    const to = opts.to != null ? opts.to : 84;

    const el = document.createElement("div");
    el.className = "kb";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", opts.label || "Piano keyboard");

    let port = null;
    let src = null;
    const pointerKeys = new Map();

    function send(status, midi) {
      if (port && port.onmidimessage) {
        port.onmidimessage({ data: [status, midi, status === NOTE_ON ? VELOCITY : 0], timeStamp: nowMs() });
      }
    }

    function press(midi) {
      const audio = global.MTT.audio;
      if (opts.sound && audio && audio.key) audio.key(midi);
      send(NOTE_ON, midi);
      if (opts.onPress) opts.onPress(midi);
    }

    function release(midi) { send(NOTE_OFF, midi); }

    for (let midi = from; midi <= to; midi++) {
      const key = document.createElement("button");
      key.type = "button";
      key.className = "kb-key" + (BLACK_PCS.has(midi % 12) ? " black" : "");
      key.dataset.midi = String(midi);
      key.setAttribute("aria-label", noteName(midi));
      // Pointer presses act on pointerdown, so a tapped rhythm is timed from
      // the touch rather than the release; the click that follows is ignored.
      key.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        if (key.setPointerCapture) { try { key.setPointerCapture(e.pointerId); } catch { /* ok */ } }
        pointerKeys.set(e.pointerId, midi);
        press(midi);
      });
      key.addEventListener("click", (e) => {
        if (e.detail !== 0) return;
        press(midi);
        release(midi);
      });
      el.appendChild(key);
    }

    function lift(e) {
      if (!pointerKeys.has(e.pointerId)) return;
      const midi = pointerKeys.get(e.pointerId);
      pointerKeys.delete(e.pointerId);
      release(midi);
    }
    el.addEventListener("pointerup", lift);
    el.addEventListener("pointercancel", lift);

    function keys() { return [...el.querySelectorAll(".kb-key")]; }

    function highlight(midis) {
      const on = new Set(midis);
      keys().forEach((k) => {
        const active = on.has(+k.dataset.midi);
        k.classList.toggle("active", active);
        k.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    function source() {
      if (src) return src;
      port = { id: "on-screen", name: "On-screen piano", onmidimessage: null };
      const access = { inputs: new Map([[port.id, port]]), onstatechange: null };
      src = global.MTT.midiInput.create({ navigator: { requestMIDIAccess: () => access }, now: nowMs });
      src.connect();
      return src;
    }

    return { el, keys, highlight, source };
  }

  const api = { create };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.keyboard = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
