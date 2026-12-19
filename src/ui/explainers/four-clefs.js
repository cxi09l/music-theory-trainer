/* ui/explainers/four-clefs.js - The four clefs: why they exist, how the same note reads in each, and which instruments use them.
 *
 * Registers the "four-clefs" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "four-clefs".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, N, A, playBtn, controls, lessonCard } = env;
    host.appendChild(lessonCard(`
        <p><b>Why four clefs?</b> A clef fixes one line of the staff to a known pitch. Move the clef and middle C moves with it. The treble and bass clefs are fixed (G clef and F clef); the alto and tenor are both C clefs that anchor middle C on different lines.</p>
        <p><b>Middle C is the anchor.</b> It appears on a ledger line below the treble staff, a ledger line above the bass staff, the middle (3rd) line of the alto staff, and the 4th line of the tenor staff. Pick any note below and see where it sits in all four clefs at once.</p>`));

    // Pitches available for comparison (C3 to D5)
    const pickerNotes = [
      { label: "C3", note: M.spelled("C", 0, 3) },
      { label: "G3", note: M.spelled("G", 0, 3) },
      { label: "B3", note: M.spelled("B", 0, 3) },
      { label: "C4 (mid C)", note: M.spelled("C", 0, 4) },
      { label: "E4", note: M.spelled("E", 0, 4) },
      { label: "G4", note: M.spelled("G", 0, 4) },
      { label: "B4", note: M.spelled("B", 0, 4) },
      { label: "C5", note: M.spelled("C", 0, 5) },
      { label: "D5", note: M.spelled("D", 0, 5) },
    ];
    const CLEFS = ["treble", "bass", "alto", "tenor"];
    const CLEF_LABELS = ["Treble", "Bass", "Alto", "Tenor"];

    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h3 style="margin-top:0">Same note, four clefs</h3>`));

    const picker = C.el(`<div class="clef-note-picker" role="group" aria-label="Choose a note"></div>`);
    card.appendChild(picker);

    const stavesDiv = C.el(`<div class="four-clefs"></div>`);
    card.appendChild(stavesDiv);

    const playRow = C.el(`<div class="explainer-controls"></div>`);
    card.appendChild(playRow);

    let currentNote = pickerNotes[3].note; // default: middle C

    function buildStaves(note) {
      C.clear(stavesDiv);
      CLEFS.forEach((clef, i) => {
        const row = C.el(`<div class="clef-row"></div>`);
        row.appendChild(C.el(`<div class="clef-row-label">${CLEF_LABELS[i]}</div>`));
        row.appendChild(C.el(`<div class="staff-wrap">${N.staffHTML({ clef, notes: [note] })}</div>`));
        stavesDiv.appendChild(row);
      });
      C.clear(playRow);
      playRow.appendChild(playBtn("Hear it", () => A.sequence([note])));
    }

    pickerNotes.forEach(({ label, note }) => {
      const btn = document.createElement("button");
      btn.className = "clef-note-btn";
      btn.type = "button";
      btn.textContent = label;
      const isDefault = label === "C4 (mid C)";
      if (isDefault) btn.classList.add("sel");
      btn.addEventListener("click", () => {
        [...picker.querySelectorAll(".clef-note-btn")].forEach((b) => b.classList.remove("sel"));
        btn.classList.add("sel");
        currentNote = note;
        buildStaves(note);
      });
      picker.appendChild(btn);
    });

    buildStaves(currentNote);
    host.appendChild(card);

    // Where the shapes came from: each clef is a stylised letter sitting on
    // the line of the note it names.
    const originCard = C.el(`<div class="card"></div>`);
    originCard.appendChild(C.el(`<h3 style="margin-top:0">The shapes are stylised letters</h3>`));
    originCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">Medieval scribes fixed pitch by writing a plain letter on one staff line. Over centuries those letters hardened into today's clef symbols - and each one still names a note by sitting on its line. The note shown in each staff below is exactly the letter the clef came from.</p>`));
    const origins = [
      { letter: "G", clef: "treble", note: M.spelled("G", 0, 4), cap: "Treble clef: an ornate <b>G</b>, its curl circling the <b>G</b> line" },
      { letter: "F", clef: "bass", note: M.spelled("F", 0, 3), cap: "Bass clef: an <b>F</b>, its two dots straddling the <b>F</b> line" },
      { letter: "C", clef: "alto", note: M.spelled("C", 0, 4), cap: "C clef: a <b>C</b> centred on <b>middle C</b> (here the alto line)" },
    ];
    const originGrid = C.el(`<div class="clef-origins"></div>`);
    origins.forEach((o) => {
      const row = C.el(`<div class="clef-origin-row"></div>`);
      row.appendChild(C.el(`<div class="clef-origin-letter" aria-hidden="true">${o.letter}</div>`));
      row.appendChild(C.el(`<div class="clef-origin-arrow" aria-hidden="true">→</div>`));
      row.appendChild(C.el(`<div class="staff-wrap clef-origin-staff">${N.staffHTML({ clef: o.clef, notes: [o.note] })}</div>`));
      row.appendChild(C.el(`<div class="clef-origin-cap">${o.cap}</div>`));
      originGrid.appendChild(row);
    });
    originCard.appendChild(originGrid);
    host.appendChild(originCard);

    host.appendChild(lessonCard(`
        <p><b>Which instruments use which clef?</b> Treble: violin, flute, right-hand piano, high voices (soprano, alto). Modern choral tenor also reads treble clef, transposed an octave down. Bass: cello, bassoon, trombone, tuba, left-hand piano, bass voice. Alto (C clef on 3rd line): viola. Tenor (C clef on 4th line): upper range of cello, bassoon, trombone.</p>
        <p><b>The trick.</b> For each clef, find middle C first. Once you know where C4 is, every other note is just counting up or down by letter - the same as treble or bass, just starting from a different anchor.</p>`));
  }

  global.MTT.ui.explainers.register("four-clefs", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
