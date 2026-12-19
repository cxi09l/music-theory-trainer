/* ui/explainers/modes.js - The modes: all seven built from C, with how to hear each.
 *
 * Registers the "modes" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "modes".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, N, A, controls, lessonCard } = env;
    host.appendChild(lessonCard(`
        <p><b>What a mode is.</b> Take the seven white notes and treat a different one as "home" each time. The notes are identical; only the starting point - the tonic - moves. That shift changes which intervals land where, and so changes the whole character. Major (Ionian) and natural minor (Aeolian) are just two of the seven.</p>
        <p><b>The trick to hearing them.</b> Compare each mode to the major or minor scale it's closest to and listen for the one note that differs - its <b>characteristic note</b>. Lydian is major with a sharp 4th; Mixolydian is major with a flat 7th; Dorian is minor with a raised 6th; Phrygian is minor with a flat 2nd. Play them and listen for it:</p>`));
    const modes = [
      { root: "C", type: "ionian", name: "Ionian", char: "the major scale - bright, resolved" },
      { root: "D", type: "dorian", name: "Dorian", char: "minor with a raised 6th - cool, jazzy" },
      { root: "E", type: "phrygian", name: "Phrygian", char: "minor with a flat 2nd - dark, Spanish" },
      { root: "F", type: "lydian", name: "Lydian", char: "major with a sharp 4th - dreamy, floating" },
      { root: "G", type: "mixolydian", name: "Mixolydian", char: "major with a flat 7th - bluesy, folk" },
      { root: "A", type: "aeolian", name: "Aeolian", char: "the natural minor scale" },
      { root: "B", type: "locrian", name: "Locrian", char: "diminished - unstable, rarely a home key" },
    ];
    const card = C.el(`<div class="card"></div>`);
    const out = C.el(`<div class="staff-wrap" id="mode-staff">${N.staffHTML({ clef: "treble", notes: M.scale("C", "ionian") })}</div>`);
    const caption = C.el(`<p class="muted" id="mode-caption" aria-live="polite" style="font-size:.9rem">C Ionian - the major scale - bright, resolved</p>`);
    const list = C.el(`<div class="explainer-controls"></div>`);
    modes.forEach((m) => {
      const b = document.createElement("button");
      b.className = "audio-btn";
      b.type = "button";
      b.textContent = `${m.root} ${m.name}`;
      b.addEventListener("click", () => {
        [...list.children].forEach((c) => c.classList.remove("sel"));
        b.classList.add("sel");
        out.innerHTML = N.staffHTML({ clef: "treble", notes: M.scale(m.root, m.type) });
        caption.innerHTML = `<b>${m.root} ${m.name}</b> - ${m.char}`;
        A.sequence(M.scale(m.root, m.type));
      });
      list.appendChild(b);
    });
    card.appendChild(list);
    card.appendChild(out);
    card.appendChild(caption);
    host.appendChild(card);

    // --- Modes comparison grid (all from C for easy comparison) ---
    const gridCard = C.el(`<div class="card"></div>`);
    gridCard.appendChild(C.el(`<h3 style="margin-top:0">All seven modes from C</h3>`));
    gridCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">Ionian (C major) is the reference. <span class="sg-char" style="padding:1px 6px;border-radius:3px">characteristic</span> marks the one note that defines each mode's sound. <span class="sg-alt" style="padding:1px 6px;border-radius:3px">altered</span> shows other differences from C major.</p>`));
    // Each mode's notes from C, and which degree is the characteristic note
    const modeGrid = [
      { name: "Ionian",     notes: ["C","D","E","F","G","A","B"],     altered: [],      char: null },
      { name: "Dorian",     notes: ["C","D","E♭","F","G","A","B♭"],   altered: [2, 6],  char: 5 },
      { name: "Phrygian",   notes: ["C","D♭","E♭","F","G","A♭","B♭"], altered: [1,2,5,6], char: 1 },
      { name: "Lydian",     notes: ["C","D","E","F♯","G","A","B"],    altered: [3],     char: 3 },
      { name: "Mixolydian", notes: ["C","D","E","F","G","A","B♭"],    altered: [6],     char: 6 },
      { name: "Aeolian",    notes: ["C","D","E♭","F","G","A♭","B♭"],  altered: [2,5,6], char: 2 },
      { name: "Locrian",    notes: ["C","D♭","E♭","F","G♭","A♭","B♭"], altered: [1,2,4,5,6], char: 4 },
    ];
    const HEADS = ["1","2","3","4","5","6","7"];
    let tHTML = `<div class="ref-table-wrap"><table class="scale-grid">
        <thead><tr><th>Mode</th>${HEADS.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
        <tbody>`;
    modeGrid.forEach(({ name, notes, altered, char }) => {
      tHTML += `<tr><td>${name}</td>`;
      notes.forEach((note, i) => {
        const isChar = i === char;
        const isAltered = altered.includes(i) && !isChar;
        const cls = isChar ? "sg-char" : isAltered ? "sg-alt" : "";
        tHTML += `<td><span class="${cls}">${note}</span></td>`;
      });
      tHTML += `</tr>`;
    });
    tHTML += `</tbody></table></div>`;
    gridCard.appendChild(C.el(tHTML));
    host.appendChild(gridCard);
  }

  global.MTT.ui.explainers.register("modes", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
