/* ui/explainers/three-minors.js - The three forms of minor (natural, harmonic, melodic) side by side, with a raise-the-7th exercise.
 *
 * Registers the "three-minors" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "three-minors".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, N, A, TREBLE_RANGE, playBtn, controls, lessonCard, SE } = env;
    host.appendChild(lessonCard(`
        <p><b>The problem minor has to solve.</b> In a major key the 7th note is a semitone below the tonic - a <b>leading note</b> that pulls strongly home. The natural minor's 7th sits a whole tone below, so it lacks that pull. The three forms of minor are three answers to that one problem.</p>
        <p><b>Natural</b> keeps the key signature untouched (no leading note). <b>Harmonic</b> raises the 7th to get the leading note - but that opens a yawning <b>augmented 2nd</b> between the (unraised) 6th and the raised 7th. <b>Melodic</b> raises the 6th as well on the way up to close that gap, then drops both back to natural minor on the way down. Hear all three in A minor:</p>`));

    // --- Comparison grid ---
    const gridCard = C.el(`<div class="card"></div>`);
    gridCard.appendChild(C.el(`<h3 style="margin-top:0">All three forms at a glance (A minor)</h3>`));
    // Rows: [label, deg1..deg7, note about alteration]
    const gridRows = [
      { label: "Natural",   notes: ["A", "B", "C", "D", "E", "F", "G"],  raised: [] },
      { label: "Harmonic",  notes: ["A", "B", "C", "D", "E", "F", "G♯"], raised: [6], aug2: [5, 6] },
      { label: "Melodic ↑", notes: ["A", "B", "C", "D", "E", "F♯", "G♯"], raised: [5, 6] },
    ];
    const DEGREE_HEADS = ["1", "2", "♭3", "4", "5", "6", "7"];
    let tableHTML = `<div class="ref-table-wrap"><table class="scale-grid">
        <thead><tr><th></th>${DEGREE_HEADS.map((d) => `<th>${d}</th>`).join("")}</tr></thead>
        <tbody>`;
    gridRows.forEach(({ label, notes, raised = [], aug2 = [] }) => {
      tableHTML += `<tr><td>${label}</td>`;
      notes.forEach((note, i) => {
        const isRaised = raised.includes(i);
        const isAug2 = aug2.includes(i);
        const cls = isAug2 ? "sg-aug2" : isRaised ? "sg-alt" : "";
        tableHTML += `<td><span class="${cls}">${note}</span></td>`;
      });
      tableHTML += `</tr>`;
    });
    tableHTML += `</tbody></table></div>`;
    tableHTML += `<p class="muted" style="font-size:.82rem;margin:8px 0 0"><span class="sg-alt" style="padding:1px 6px;border-radius:3px">raised</span> &nbsp;<span class="sg-aug2" style="padding:1px 6px;border-radius:3px">aug 2nd gap</span></p>`;
    gridCard.appendChild(C.el(tableHTML));
    host.appendChild(gridCard);
    const forms = [
      { type: "naturalMinor", title: "Natural minor", note: "The 7th (G) is a whole tone below A, so it doesn't lead home." },
      { type: "harmonicMinor", title: "Harmonic minor", note: "The raised 7th (G♯) leads to A - but F to G♯ is an augmented 2nd, the exotic-sounding gap." },
      { type: "melodicMinorAsc", title: "Melodic minor (ascending)", note: "Raising the 6th too (F♯) removes the gap; descending, it reverts to natural minor." },
    ];
    forms.forEach((form) => {
      const card = C.el(`<div class="card"></div>`);
      card.appendChild(C.el(`<h3 style="margin-top:0">${form.title}</h3>`));
      card.appendChild(C.el(`<div class="staff-wrap">${N.staffHTML({ clef: "treble", notes: M.scale("A", form.type) })}</div>`));
      card.appendChild(C.el(`<p class="muted" style="font-size:.9rem">${form.note}</p>`));
      const row = controls();
      row.appendChild(playBtn("Hear it", () => A.sequence(M.scale("A", form.type))));
      card.appendChild(row);
      host.appendChild(card);
    });

    // Do it yourself: raise the 7th of A natural minor to reach harmonic minor.
    const diyCard = C.el(`<div class="card"></div>`);
    diyCard.appendChild(C.el(`<h3 style="margin-top:0">Raise the 7th yourself</h3>`));
    diyCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">This is <b>A natural minor</b>. Move to the 7th note (G) with ← →, then press <b>Shift+↑</b> to sharpen it. Watch it become the leading note of A harmonic minor.</p>`));
    const diyCaption = C.el(`<div class="iv-display muted" aria-live="polite"></div>`);
    const gSharp = M.scale("A", "harmonicMinor")[6];
    const diyEditor = SE.create({
      clef: "treble",
      columns: M.scale("A", "naturalMinor").map((n) => [n]),
      editableCols: [6],
      range: TREBLE_RANGE,
      label: "The A natural minor scale, with the seventh note editable",
      onChange: describeMinor,
    });
    function describeMinor() {
      const seventh = diyEditor.getNotes()[6];
      if (M.spelledName(seventh) === M.spelledName(gSharp)) {
        diyCaption.innerHTML = `<b>${M.spelledName(seventh)}</b> is now a semitone below A - the <b>leading note</b> of A harmonic minor. But look at the gap to F: an <b>augmented 2nd</b>.`;
      } else {
        diyCaption.innerHTML = `The 7th is <b>${M.spelledName(seventh)}</b>, a whole tone below A - no pull home yet. Sharpen it with Shift+↑.`;
      }
    }
    diyCard.appendChild(diyEditor.el);
    const diyRow = controls();
    diyRow.appendChild(playBtn("Hear it", () => A.sequence(diyEditor.getNotes())));
    diyCard.appendChild(diyRow);
    diyCard.appendChild(diyCaption);
    describeMinor();
    host.appendChild(diyCard);
  }

  global.MTT.ui.explainers.register("three-minors", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
