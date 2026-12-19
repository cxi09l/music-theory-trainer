/* ui/explainers/build-triads.js - Building triads: stacking 3rds on a staff and the four triad qualities.
 *
 * Registers the "build-triads" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "build-triads".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, A, TREBLE_RANGE, byPitch, playBtn, controls, lessonCard, SE } = env;
    host.appendChild(lessonCard(`
        <p><b>A triad is three notes stacked in 3rds.</b> Take a root, add the note a 3rd above, then the note a 3rd above that (a 5th above the root). The <i>quality</i> - major, minor, diminished, augmented - depends only on the size of those two 3rds. Build one below and hear the colour change as you move the notes.</p>`));
    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h3 style="margin-top:0">Stack the thirds</h3>`));
    card.appendChild(C.el(`<p class="muted" style="font-size:.9rem">Three noteheads are stacked in one column. Use ← → to pick one, ↑ ↓ to move it, and Shift+↑ ↓ for sharps and flats. Try turning a major triad minor by lowering the middle note a semitone.</p>`));
    const caption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
    const editor = SE.create({
      clef: "treble",
      columns: [M.chordTriad(M.spelled("C", 0, 4), "major")],
      editableCols: [0],
      range: TREBLE_RANGE,
      label: "Three stacked noteheads to build a triad",
      onChange: describeTriad,
    });
    function describeTriad() {
      const notes = byPitch(editor.getNotes());
      const names = notes.map((n) => M.spelledName(n)).join(" - ");
      const quality = M.triadQuality(notes);
      if (quality === "unknown") {
        caption.innerHTML = `<b>${names}</b> - not a recognisable triad yet. Stack the three notes evenly in 3rds.`;
      } else {
        caption.innerHTML = `<b>${names}</b> - ${M.aOrAn(quality)} <b>${quality}</b> triad (root ${M.spelledName(notes[0])}).`;
      }
    }
    card.appendChild(editor.el);
    const row = controls();
    row.appendChild(playBtn("Play chord", () => A.chord(editor.getNotes())));
    row.appendChild(playBtn("Arpeggiate", () => A.sequence(byPitch(editor.getNotes()), 0.28, 0.34)));
    card.appendChild(row);
    card.appendChild(caption);
    describeTriad();
    host.appendChild(card);

    host.appendChild(lessonCard(`
        <p><b>The four qualities.</b> A <b>major</b> triad is a major 3rd then a minor 3rd; a <b>minor</b> triad flips them (minor then major); a <b>diminished</b> triad stacks two minor 3rds (both notes pulled in); an <b>augmented</b> triad stacks two major 3rds (both pushed out). Everything harmony does is built from these four shapes.</p>`));
  }

  global.MTT.ui.explainers.register("build-triads", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
