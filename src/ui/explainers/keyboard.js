/* ui/explainers/keyboard.js - The keyboard: semitones as building blocks, picking two notes and building the interval on the staff.
 *
 * Registers the "keyboard" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "keyboard".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, A, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard, SE } = env;
    const piano = global.MTT.audioPiano;
    if (piano && piano.preload) piano.preload();
    host.appendChild(lessonCard(`
        <p><b>Semitones are the building blocks.</b> A semitone is the distance between any two adjacent keys on the piano - white or black, no skipping. Count the semitones between two notes and you know the interval. <b>Two semitones</b> = a tone (major 2nd). <b>Seven</b> = a perfect 5th. <b>Twelve</b> = an octave.</p>
        <p><b>How to use this.</b> Click one key to set the lower note, then another to set the upper. The interval name and semitone count appear below the keyboard. Click any highlighted key to hear it, or use the play buttons.</p>`));

    const INTERVAL_NAMES = [
      "unison", "minor 2nd", "major 2nd", "minor 3rd", "major 3rd",
      "perfect 4th", "tritone", "perfect 5th", "minor 6th", "major 6th",
      "minor 7th", "major 7th", "octave", "minor 9th", "major 9th",
      "minor 10th", "major 10th", "perfect 11th", "aug 11th / dim 12th",
      "perfect 12th", "minor 13th", "major 13th", "minor 14th", "major 14th",
      "double octave",
    ];
    const midiLabel = global.MTT.music.midiToName;

    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h3 style="margin-top:0">Pick two notes</h3>`));

    const keyboard = global.MTT.ui.keyboard.create({ label: "Two-octave keyboard for exploring intervals", onPress: pickMidi });
    const keyEls = keyboard.keys();
    card.appendChild(keyboard.el);

    const display = C.el(`<div class="iv-display muted" aria-live="polite">Click a key to choose a starting note.</div>`);
    card.appendChild(display);

    const btns = C.el(`<div class="explainer-controls"></div>`);
    card.appendChild(btns);

    let fromMidi = null, toMidi = null;

    function pickMidi(midi) {
      if (fromMidi === null || toMidi !== null) {
        fromMidi = midi; toMidi = null;
      } else if (midi !== fromMidi) {
        toMidi = midi;
      }
      refresh();
    }

    function refresh() {
      keyEls.forEach((k) => {
        const m = parseInt(k.dataset.midi, 10);
        k.classList.remove("iv-from", "iv-to", "iv-span");
        if (m === fromMidi) { k.classList.add("iv-from"); }
        else if (m === toMidi) { k.classList.add("iv-to"); }
        else if (fromMidi !== null && toMidi !== null) {
          const lo = Math.min(fromMidi, toMidi), hi = Math.max(fromMidi, toMidi);
          if (m > lo && m < hi) k.classList.add("iv-span");
        }
      });

      C.clear(btns);
      if (fromMidi === null) {
        display.innerHTML = `<span>Click a key to choose a starting note.</span>`;
        return;
      }
      const fromLabel = midiLabel(fromMidi);
      if (toMidi === null) {
        display.innerHTML = `<b>${fromLabel}</b> selected &mdash; now click a second note.`;
        btns.appendChild(playBtn(fromLabel, () => A.note(fromMidi, 1.0)));
        const clearBtn = C.button("Clear", () => { fromMidi = null; toMidi = null; refresh(); }, { className: "btn ghost" });
        btns.appendChild(clearBtn);
        return;
      }
      const semis = Math.abs(toMidi - fromMidi);
      const loMidi = Math.min(fromMidi, toMidi), hiMidi = Math.max(fromMidi, toMidi);
      const loLabel = midiLabel(loMidi), hiLabel = midiLabel(hiMidi);
      const name = INTERVAL_NAMES[semis] || (semis + " semitones");
      display.innerHTML = `<b>${name}</b> &mdash; ${loLabel} to ${hiLabel} &middot; ${M.semitoneCount(semis)}`;
      btns.appendChild(playBtn(loLabel, () => A.note(loMidi, 0.9)));
      btns.appendChild(playBtn(hiLabel, () => A.note(hiMidi, 0.9)));
      btns.appendChild(playBtn("Together", () => A.chord([loMidi, hiMidi], 1.8)));
      btns.appendChild(playBtn("In turn", () => A.sequence([loMidi, hiMidi], 0.7, 0.7)));
      const clearBtn = C.button("Clear", () => { fromMidi = null; toMidi = null; refresh(); }, { className: "btn ghost" });
      btns.appendChild(clearBtn);
    }

    host.appendChild(card);

    // Build the interval on a staff (the notation counterpart of the keyboard).
    const buildCard = C.el(`<div class="card"></div>`);
    buildCard.appendChild(C.el(`<h3 style="margin-top:0">Now build it on the staff</h3>`));
    buildCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">Move either notehead with the arrow keys (Shift+↑ ↓ for sharps and flats). The interval is named as you build it - the spelling matters, so C–E♯ and C–F are told apart.</p>`));
    const ivCaption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
    const ivEditor = SE.create({
      clef: "treble",
      columns: [[M.spelled("C", 0, 4)], [M.spelled("E", 0, 4)]],
      editableCols: [0, 1],
      range: TREBLE_RANGE,
      label: "Two notes to build an interval on a treble staff",
      onChange: describeInterval,
    });
    function describeInterval() {
      const [lo, hi] = byPitch(ivEditor.getNotes());
      const iv = M.interval(lo, hi);
      const count = iv.quality ? ` (${M.semitoneCount(iv.semitones)})` : "";
      ivCaption.innerHTML = `<b>${M.spelledName(lo)}</b> up to <b>${M.spelledName(hi)}</b>: <b>${iv.name}</b>${count}.`;
    }
    buildCard.appendChild(ivEditor.el);
    const ivRow = controls();
    ivRow.appendChild(playBtn("Play together", () => A.chord(ivEditor.getNotes())));
    ivRow.appendChild(playBtn("Play in turn", () => A.sequence(byPitch(ivEditor.getNotes()))));
    buildCard.appendChild(ivRow);
    buildCard.appendChild(ivCaption);
    describeInterval();
    host.appendChild(buildCard);

    // Quick reference table of all simple intervals
    host.appendChild(lessonCard(`
        <p><b>Simple interval quick reference (within one octave)</b></p>
        <div class="ref-table-wrap"><table class="ref-table">
          <thead><tr><th>Semitones</th><th>Name</th><th>Example</th></tr></thead>
          <tbody>
            <tr><td class="ref-key">0</td><td>Unison</td><td>C – C</td></tr>
            <tr><td class="ref-key">1</td><td>Minor 2nd (semitone)</td><td>C – D♭</td></tr>
            <tr><td class="ref-key">2</td><td>Major 2nd (tone)</td><td>C – D</td></tr>
            <tr><td class="ref-key">3</td><td>Minor 3rd</td><td>C – E♭</td></tr>
            <tr><td class="ref-key">4</td><td>Major 3rd</td><td>C – E</td></tr>
            <tr><td class="ref-key">5</td><td>Perfect 4th</td><td>C – F</td></tr>
            <tr><td class="ref-key">6</td><td>Tritone (aug 4th / dim 5th)</td><td>C – F♯/G♭</td></tr>
            <tr><td class="ref-key">7</td><td>Perfect 5th</td><td>C – G</td></tr>
            <tr><td class="ref-key">8</td><td>Minor 6th</td><td>C – A♭</td></tr>
            <tr><td class="ref-key">9</td><td>Major 6th</td><td>C – A</td></tr>
            <tr><td class="ref-key">10</td><td>Minor 7th</td><td>C – B♭</td></tr>
            <tr><td class="ref-key">11</td><td>Major 7th</td><td>C – B</td></tr>
            <tr><td class="ref-key">12</td><td>Octave</td><td>C – C</td></tr>
          </tbody>
        </table></div>`));
  }

  global.MTT.ui.explainers.register("keyboard", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
