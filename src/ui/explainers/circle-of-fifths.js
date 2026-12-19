/* ui/explainers/circle-of-fifths.js - The circle of fifths: a clickable wheel of the twelve keys with signature, relative minor and playback.
 *
 * Registers the "circle-of-fifths" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "circle-of-fifths".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, N, A, playBtn, controls, lessonCard } = env;
    host.appendChild(lessonCard(`
        <p><b>What it is.</b> The circle of fifths is a map of all twelve keys, arranged so that each step clockwise rises by a <b>perfect 5th</b>. It gives you every key signature, shows which keys are related, and explains the order sharps and flats appear in.</p>
        <p><b>How to read it.</b> Start at <b>C</b> at the top - no sharps, no flats. Step clockwise to <b>G</b> and you add one sharp; to <b>D</b>, two; each clockwise step adds one more sharp. Go <i>anticlockwise</i> from C - to <b>F</b>, then <b>B♭</b> - and you add one flat at a time.</p>
        <p><b>Why the order never changes.</b> Sharps always appear as F♯ C♯ G♯ D♯ A♯ E♯ B♯, and flats as B♭ E♭ A♭ D♭ G♭ C♭ F♭ - and those orders are themselves circles of fifths. At the bottom of the wheel the two sides meet: F♯ major (6 sharps) is the same set of piano keys as G♭ major (6 flats), <b>enharmonic</b> spellings of one sound.</p>
        <p>Choose any key to see its signature and relative minor, and hear it.</p>`));
    const keys = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"];
    const card = C.el(`<div class="card center"></div>`);
    const wheel = C.el(`<div class="cof-wheel" role="group" aria-label="Circle of fifths"></div>`);
    keys.forEach((key, i) => {
      const ang = (i * 30 - 90) * Math.PI / 180;
      const x = 150 + 118 * Math.cos(ang), y = 150 + 118 * Math.sin(ang);
      const btn = document.createElement("button");
      btn.className = "cof-key";
      btn.type = "button";
      btn.style.left = x + "px";
      btn.style.top = y + "px";
      btn.textContent = key;
      btn.addEventListener("click", () => selectCofKey(key));
      wheel.appendChild(btn);
    });
    card.appendChild(wheel);
    const infoEl = C.el(`<div class="cof-info" role="region" aria-live="polite"></div>`);
    card.appendChild(infoEl);
    host.appendChild(card);
    host.appendChild(lessonCard(`
        <p><b>Relative minors.</b> Every major key shares its signature with a minor key a <b>minor 3rd below</b> - its <i>relative minor</i> (A minor lives inside C major). One signature, two keys: the same notes, a different home note.</p>
        <p><b>Using it.</b> Keys next to each other on the wheel differ by just one accidental, so they're closely related - which is why pieces modulate to their neighbours (especially the dominant, one step clockwise) so smoothly.</p>`));
    selectCofKey("C");

    function selectCofKey(key) {
      [...wheel.querySelectorAll(".cof-key")].forEach((b) => {
        const on = b.textContent === key;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      const sig = M.keySignature(key, "major");
      const n = Math.abs(sig.count);
      const desc = n === 0 ? "no sharps or flats"
        : `${n} ${sig.type}${n > 1 ? "s" : ""} (${sig.accidentals.map((l) => l + (sig.type === "sharp" ? "♯" : "♭")).join(" ")})`;
      const relMinor = M.spelledName(M.scale(key, "major")[5]);
      infoEl.innerHTML = `<h3 style="margin:0 0 4px">${key} major</h3>`
        + `<p class="muted" style="margin:0 0 10px">${desc} · relative minor: <b>${relMinor} minor</b></p>`
        + N.staffHTML({ clef: "treble", keySignature: sig, notes: M.scale(key, "major") });
      const row = controls();
      row.appendChild(playBtn("Hear the scale", () => A.sequence(M.scale(key, "major"))));
      row.appendChild(playBtn("Hear the tonic chord", () => A.chord(M.triad(key, "major", 1))));
      infoEl.appendChild(row);
    }
  }

  global.MTT.ui.explainers.register("circle-of-fifths", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
