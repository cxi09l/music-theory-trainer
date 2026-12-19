/* ui/explainers/note-values.js - Note values: duration as proportion, the note value tree and dotted notes.
 *
 * Registers the "note-values" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "note-values".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, A, playBtn, controls, lessonCard } = env;
    const piano = global.MTT.audioPiano;
    if (piano && piano.preload) piano.preload();
    host.appendChild(lessonCard(`
        <p><b>Duration as proportion.</b> Note values are a hierarchy: each level is exactly half the one above. A <b>semibreve</b> lasts as long as <b>two minims</b>, four crotchets, eight quavers, or sixteen semiquavers. The diagram below shows this as proportional bars - each row is the same total length. Click any bar to hear a rhythm at that subdivision.</p>`));

    const BASE_NOTE = "A4";

    const rows = [
      { cls: "nt-semi",      count: 1,  label: "Semibreve",    step: 2.4, dur: 2.2 },
      { cls: "nt-minim",     count: 2,  label: "Minim",        step: 1.2, dur: 1.1 },
      { cls: "nt-crot",      count: 4,  label: "Crotchet",     step: 0.6, dur: 0.55 },
      { cls: "nt-quav",      count: 8,  label: "Quaver",       step: 0.3, dur: 0.26 },
      { cls: "nt-semi-quav", count: 16, label: "Semiquaver",   step: 0.15, dur: 0.12 },
    ];
    const SHORT_LABELS = ["Semibreve", "Minim ×2", "Crotchet ×4", "Quaver ×8", "Semiquaver ×16"];

    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h3 style="margin-top:0">Note value tree — click a row to hear it</h3>`));
    const tree = C.el(`<div class="note-tree" role="group" aria-label="Note value tree"></div>`);

    rows.forEach(({ cls, count, label, step, dur }, ri) => {
      const row = C.el(`<div class="nt-row"></div>`);
      const notes = Array(count).fill(BASE_NOTE);
      for (let i = 0; i < count; i++) {
        const bar = document.createElement("button");
        bar.type = "button";
        bar.className = `nt-bar ${cls}`;
        bar.setAttribute("aria-label", `${label} (${count} per semibreve) - click to hear`);
        if (i === 0) bar.textContent = SHORT_LABELS[ri];
        bar.addEventListener("click", () => A.sequence(notes, step, dur));
        row.appendChild(bar);
      }
      tree.appendChild(row);
    });

    card.appendChild(tree);
    card.appendChild(C.el(`<p class="muted" style="font-size:.82rem;margin-top:10px">Each row is the same total duration as the others. Click any row to hear one semibreve worth of that subdivision.</p>`));
    host.appendChild(card);

    // Dotted notes supplement
    const dotCard = C.el(`<div class="card"></div>`);
    dotCard.appendChild(C.el(`<h3 style="margin-top:0">Dotted notes: adding half again</h3>`));
    dotCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">A dot after a note adds <b>half its value</b>. A dotted crotchet (1½ beats) pairs naturally with a quaver (½ beat) to fill 2 beats. In <b>compound time</b> (6/8, 9/8, 12/8) the beat is a dotted crotchet throughout.</p>`));

    const dotTree = C.el(`<div class="note-tree"></div>`);
    // Row showing: dotted crotchet (3 quaver-lengths) + quaver (1 quaver-length) = 4 quaver-lengths
    const dotRow = C.el(`<div class="nt-dotted-row" style="margin-top:6px"></div>`);

    const dotBar = document.createElement("button");
    dotBar.type = "button";
    dotBar.className = "nt-dotted-bar";
    dotBar.textContent = "Dotted crotchet (1½ beats)";
    dotBar.style.flex = "3 3 0";
    dotBar.addEventListener("click", () => A.note(BASE_NOTE, 0.84));
    dotRow.appendChild(dotBar);

    const qBar = document.createElement("button");
    qBar.type = "button";
    qBar.className = "nt-dotted-bar nt-half";
    qBar.textContent = "Quaver (½)";
    qBar.style.flex = "1 1 0";
    qBar.addEventListener("click", () => A.note(BASE_NOTE, 0.28));
    dotRow.appendChild(qBar);

    dotTree.appendChild(dotRow);

    // Compare: 2 plain crotchets = same total
    const crotRow = C.el(`<div class="nt-dotted-row"></div>`);
    for (let i = 0; i < 2; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "nt-dotted-bar";
      b.textContent = `Crotchet (1 beat)`;
      b.style.flex = "2 2 0";
      b.addEventListener("click", () => A.sequence([BASE_NOTE, BASE_NOTE], 0.6, 0.55));
      crotRow.appendChild(b);
    }
    dotTree.appendChild(crotRow);

    dotCard.appendChild(C.el(`<p class="muted" style="font-size:.84rem">Top row: dotted crotchet + quaver = 2 beats. Bottom row: 2 plain crotchets = 2 beats. Same total length, different feel.</p>`));
    dotCard.appendChild(dotTree);
    const dotRow2 = controls();
    dotRow2.appendChild(playBtn("Hear dotted crotchet + quaver", () => A.sequenceRhythm([BASE_NOTE, BASE_NOTE], [1.5, 0.5], 0.6)));
    dotRow2.appendChild(playBtn("Hear 2 crotchets", () => A.sequenceRhythm([BASE_NOTE, BASE_NOTE], [1, 1], 0.6)));
    dotCard.appendChild(dotRow2);
    host.appendChild(dotCard);
  }

  global.MTT.ui.explainers.register("note-values", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
