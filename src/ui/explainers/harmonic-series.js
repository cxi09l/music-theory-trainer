/* ui/explainers/harmonic-series.js - The harmonic series: the first eight partials of A and a log-scale pitch ruler.
 *
 * Registers the "harmonic-series" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "harmonic-series".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, A, playBtn, controls, lessonCard } = env;
    host.appendChild(lessonCard(`
        <p><b>Where the model comes from.</b> An ideal flexible string fixed at both ends supports modes at whole-number multiples of its fundamental. A real plucked string can excite several of these <b>partials</b> at once, although stiffness shifts them slightly and their amplitudes change over time. Other instruments can have harmonic, nearly harmonic or inharmonic spectra.</p>
        <p><b>Multiply the frequency by 1, 2, 3, 4...</b> If the fundamental is <b>A = 110 Hz</b>, the partials sit at 220, 330, 440, 550, 660, 770, 880 Hz. (The 4th partial, 440 Hz, is the A we tune to.) Crucially, the <i>gaps</i> between them <b>shrink</b> as you climb, even though each step adds the same 110 Hz: 110→220 is an octave, 220→330 a perfect 5th, 330→440 a perfect 4th, 440→550 a major 3rd. Your ear judges an interval by the <b>ratio</b> of the two frequencies, and those ratios get closer to 1 as you go up (2:1, 3:2, 4:3, 5:4...), so each step is a smaller interval.</p>
        <p><b>Why the same letters keep returning.</b> Doubling the frequency is always an octave, so partials 1, 2, 4 and 8 are all <b>A</b>. Partial 3 (×3 = 330 Hz) is a 5th above the <i>second</i> partial - i.e. an octave-and-a-fifth above the fundamental - which is why it's a high E, not the E just above the bottom A. Play the partials and watch the steps shrink:</p>`));
    const f = M.noteToFreq("A2"); // 110 Hz, so the numbers match the text exactly
    const partials = [
      { n: 1, note: "A", role: "the fundamental" },
      { n: 2, note: "A", role: "octave above #1" },
      { n: 3, note: "E", role: "5th above #2" },
      { n: 4, note: "A", role: "4th above #3 - this is A440" },
      { n: 5, note: "C♯", role: "major 3rd above #4" },
      { n: 6, note: "E", role: "minor 3rd above #5" },
      { n: 7, note: "G", role: "flatter than a normal G" },
      { n: 8, note: "A", role: "octave above #4" },
    ];
    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h3 style="margin-top:0">The first eight partials of A (110 Hz)</h3>`));
    const list = C.el(`<div class="partial-list"></div>`);
    partials.forEach((p) => {
      const hz = Math.round(f * p.n);
      const b = document.createElement("button");
      b.className = "partial-chip";
      b.type = "button";
      b.innerHTML = `<b>×${p.n}</b> ${p.note} <span class="muted">${hz} Hz · ${p.role}</span>`;
      b.addEventListener("click", () => A.freqSequence([f * p.n], 0, 0.9));
      list.appendChild(b);
    });
    card.appendChild(list);
    const row = controls();
    row.appendChild(playBtn("Play all eight in turn", () => A.freqSequence(partials.map((p) => f * p.n), 0.5, 0.48)));
    row.appendChild(playBtn("Hear the major triad (4:5:6)", () => A.freqChord([4 * f, 5 * f, 6 * f], 2)));
    card.appendChild(row);
    card.appendChild(C.el(`<p class="muted" style="font-size:.88rem">Partials 4, 5 and 6 (A, C♯, E - 440:550:660 Hz) form a 4:5:6 major triad. Their aligned periodicities can reduce sensory roughness; tonal training and musical context also contribute to hearing a major triad as settled.</p>`));
    host.appendChild(card);

    // --- Pitch ruler: show shrinking gaps visually on a log-scale axis ---
    const rulerCard = C.el(`<div class="card"></div>`);
    rulerCard.appendChild(C.el(`<h3 style="margin-top:0">The gaps shrink: pitch ruler (log scale)</h3>`));
    rulerCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">Each partial adds the same 110 Hz - but on a logarithmic pitch axis the <b>visual gaps shrink</b> because the ear hears ratios, not differences. Each marked gap is a smaller interval than the one below it.</p>`));
    rulerCard.appendChild(C.el(partialRuler()));
    host.appendChild(rulerCard);

    host.appendChild(lessonCard(`
        <p><b>Multiples vs ratios - the thing that trips people up.</b> "×3" and "a perfect 5th" are not the same idea. <b>×3</b> measures a partial against the <i>fundamental</i> (330 Hz is a 12th - an octave <i>plus</i> a 5th - above 110 Hz). A <b>perfect 5th</b> is the <i>ratio between two notes</i>, 3:2 - for example 440 Hz up to 660 Hz. That 3:2 turns up here as the gap between the 2nd and 3rd partials (220→330). It's the same 3:2 that makes <b>two-thirds of a string</b> sound a 5th - see <i>A string over a box</i> for the length side of the story.</p>`));
  }

  function partialRuler() {
    // Vertical log-scale ruler showing 8 partials of A2 (110 Hz).
    // Log scale: pitch height is proportional to log2(freq).
    const partials = [
      { n: 1, note: "A", hz: 110 },
      { n: 2, note: "A", hz: 220 },
      { n: 3, note: "E", hz: 330 },
      { n: 4, note: "A", hz: 440 },
      { n: 5, note: "C♯", hz: 550 },
      { n: 6, note: "E", hz: 660 },
      { n: 7, note: "G", hz: 770 },
      { n: 8, note: "A", hz: 880 },
    ];
    const GAP_LABELS = ["octave", "P5", "P4", "M3", "m3", "~m3", "M2"];

    // Map log2(hz) to y pixel. High pitch = small y (top of SVG).
    const logMin = Math.log2(110), logMax = Math.log2(880); // 3 octaves
    const TOP = 14, BOT = 286, HEIGHT = BOT - TOP;
    const toY = (hz) => TOP + (1 - (Math.log2(hz) - logMin) / (logMax - logMin)) * HEIGHT;
    const r2 = (n) => Math.round(n * 10) / 10;

    const X_AXIS = 52, X_TICK_END = 60, X_DOT = 60, X_NOTE = 44, X_BRACKET = 72, X_HZ = 170;

    let rows = "";
    partials.forEach(({ note, hz }, i) => {
      const y = r2(toY(hz));
      rows += `<line x1="${X_AXIS}" y1="${y}" x2="${X_TICK_END + 4}" y2="${y}" class="prs-tick"/>`;
      rows += `<circle cx="${X_DOT}" cy="${y}" r="5" class="prs-dot"/>`;
      rows += `<text x="${X_NOTE}" y="${y + 4}" text-anchor="end" class="prs-label">${note}</text>`;
      rows += `<text x="${X_HZ}" y="${y + 4}" class="prs-hz">×${i + 1}  ${hz} Hz</text>`;
    });

    // Bracket annotations between consecutive partials
    let brackets = "";
    for (let i = 0; i < 7; i++) {
      const y1 = r2(toY(partials[i].hz));
      const y2 = r2(toY(partials[i + 1].hz));
      const midY = r2((y1 + y2) / 2);
      brackets += `<line x1="${X_BRACKET}" y1="${y1}" x2="${X_BRACKET}" y2="${y2}" class="prs-bracket"/>`;
      brackets += `<line x1="${X_BRACKET}" y1="${y1}" x2="${X_BRACKET - 4}" y2="${y1}" class="prs-bracket"/>`;
      brackets += `<line x1="${X_BRACKET}" y1="${y2}" x2="${X_BRACKET - 4}" y2="${y2}" class="prs-bracket"/>`;
      brackets += `<text x="${X_BRACKET + 4}" y="${midY + 4}" class="prs-interval">${GAP_LABELS[i]}</text>`;
    }

    return `<div class="partial-ruler">
<svg viewBox="0 0 220 300" class="partial-ruler-svg" role="img"
  aria-label="Pitch ruler showing 8 partials on a logarithmic scale. Gaps decrease from octave at bottom to major 2nd at top.">
  <line x1="${X_AXIS}" y1="${TOP}" x2="${X_AXIS}" y2="${BOT}" class="prs-axis"/>
  ${rows}
  ${brackets}
</svg></div>`;
  }

  global.MTT.ui.explainers.register("harmonic-series", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
