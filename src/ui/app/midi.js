/* ui/app/midi.js - MIDI keyboard connection row in the settings menu.
 *
 * Shows a connect/disconnect toggle and a status line (input names, notes held)
 * when the MIDI input module reports Web MIDI is available, and reconnects on
 * boot when the setting is on.
 *
 * Public surface: global `MTT.ui.controllers.midi` (a factory: create(deps)).
 */
(function (global) {
  "use strict";

  function create({ doc, store, midi }) {
    const row = doc.getElementById("midi-row");
    const toggle = doc.getElementById("midi-toggle");
    const status = doc.getElementById("midi-status");
    if (!row || !toggle || !status || !midi.isAvailable()) return;
    row.hidden = false;
    let inputNames = "";
    let played = "";
    let error = "";

    const setStatus = (text) => {
      status.hidden = !text;
      if (status.textContent !== text) status.textContent = text;
    };
    const renderStatus = () => {
      if (error) return setStatus(error);
      if (!midi.isConnected()) return setStatus("");
      setStatus((inputNames || "No MIDI inputs found") + (played ? " · " + played : ""));
    };
    const render = () => {
      const connected = midi.isConnected();
      toggle.textContent = connected ? "Disconnect" : "Connect";
      toggle.setAttribute("aria-label", connected ? "Disconnect MIDI keyboard" : "Connect a MIDI keyboard");
      renderStatus();
    };
    midi.subscribe((e) => {
      if (e.type === "inputs") {
        inputNames = e.inputs.map((i) => i.name).join(", ");
        render();
      } else if (e.type === "noteon") {
        played = midi.held().map((n) => global.MTT.music.midiToName(n)).join(" ");
        renderStatus();
      }
    });

    const connect = () => {
      error = "";
      return midi.connect().then(render, (err) => {
        store.setSetting("midi", false);
        error = "Could not connect: " + (err && err.message ? err.message : "MIDI access was refused.");
        render();
      });
    };
    toggle.addEventListener("click", () => {
      if (midi.isConnected()) {
        midi.disconnect();
        store.setSetting("midi", false);
        render();
      } else {
        store.setSetting("midi", true);
        connect();
      }
    });
    if (store.settings().midi) connect();
  }

  const api = { create };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.controllers = global.MTT.ui.controllers || {};
  global.MTT.ui.controllers.midi = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
