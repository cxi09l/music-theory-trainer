/* ui/explainers/temperament.js - Temperament: the Pythagorean comma spiral and a just versus equal-tempered major 3rd to hear.
 *
 * Registers the "temperament" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * Public surface: registered in `MTT.ui.explainers` under "temperament".
 */
(function (global) {
  "use strict";

  function build(host, env) {
    const { C, M, A, playBtn, controls, lessonCard } = env;
    host.appendChild(lessonCard(`
        <p><b>The idea.</b> Simple ratios such as 2:1, 3:2 and 5:4 align partials in ideal harmonic tones and can reduce beating. <b>Just intonation</b> tunes selected intervals to those ratios. The resulting sensory smoothness is measurable, while a listener's consonance judgement also depends on context and experience.</p>
        <p><b>The problem.</b> Those pure ratios don't agree with each other. Stack enough pure 5ths and you overshoot the octave you should land on (the comma below). So you can't tune a fixed-pitch instrument like a piano to be pure in every key at once - tune it sweet in C and remote keys turn sour.</p>
        <p><b>One solution.</b> <b>12-tone equal temperament</b> divides the octave into twelve equal frequency ratios (each the 12th root of 2). Every interval except the octave departs from its nearest simple ratio, but the interval pattern transposes unchanged to every key. Hear its major 3rd beside 5:4 just intonation:</p>`));
    const f = M.noteToFreq("C4");

    // --- Comma spiral ---
    const spiralCard = C.el(`<div class="card"></div>`);
    spiralCard.appendChild(C.el(`<h3 style="margin-top:0">The Pythagorean comma: why the circle won't close</h3>`));
    spiralCard.appendChild(C.el(`<p class="muted" style="font-size:.9rem">Walk twelve steps of a <b>pure perfect 5th</b> (3:2 ratio) clockwise around the circle. You should land back on C - but you overshoot by about a quarter of a semitone. That gap is the <b>Pythagorean comma</b>.</p>`));
    spiralCard.appendChild(C.el(commaSpiral()));
    spiralCard.appendChild(C.el(`<p class="muted" style="font-size:.84rem;margin-top:6px">The gap is shown here at 20° for visibility. The real comma is ≈ 1.0° (23.46 cents) on this diagram's scale, where each 30° step stands for one perfect 5th.</p>`));
    host.appendChild(spiralCard);
    const card = C.el(`<div class="card"></div>`);
    card.appendChild(C.el(`<h3 style="margin-top:0">Hear a major 3rd, two ways</h3>`));
    card.appendChild(C.el(`<p class="muted">C and E together. The pure version sits still; the equal-tempered version beats slightly (listen for the wobble).</p>`));
    const row1 = controls();
    row1.appendChild(playBtn("Just 3rd (5:4, pure)", () => A.freqChord([f, f * 5 / 4], 2.2)));
    row1.appendChild(playBtn("Equal-tempered 3rd", () => A.freqChord([f, f * Math.pow(2, 4 / 12)], 2.2)));
    card.appendChild(row1);
    card.appendChild(C.el(`<p class="muted" style="font-size:.88rem">In cents: just 3rd ≈ 386, equal-tempered 3rd = 400, Pythagorean 3rd ≈ 408. Detectability depends on duration, register, timbre, presentation and the listener, so the numeric difference does not set one universal hearing threshold.</p>`));
    host.appendChild(card);

    const card2 = C.el(`<div class="card"></div>`);
    card2.appendChild(C.el(`<h3 style="margin-top:0">The comma: why it can't all line up</h3>`));
    card2.appendChild(C.el(`<p class="muted">Twelve pure 5ths (ratio 3:2) should land seven octaves up - but they overshoot by about a quarter of a semitone, the Pythagorean comma. Hear the target octave, then where the stacked 5ths actually arrive.</p>`));
    const base = M.noteToFreq("C2");
    const row2 = controls();
    row2.appendChild(playBtn("Seven octaves (2⁷)", () => A.freqSequence([base, base * 128], 0.6, 0.55)));
    row2.appendChild(playBtn("Twelve pure 5ths", () => A.freqSequence([base, base * Math.pow(3 / 2, 12)], 0.6, 0.55)));
    row2.appendChild(playBtn("Both together (the comma)", () => A.freqChord([base * 128, base * Math.pow(3 / 2, 12)], 2.4)));
    card2.appendChild(row2);
    host.appendChild(card2);
  }

  function commaSpiral() {
    // Static SVG: 12 pitch classes as nodes around a near-circle.
    // The 12th P5 step overshoots C by the Pythagorean comma (exaggerated to 20° for visibility).
    const CX = 150, CY = 148, R = 112;
    // Note names in cycle-of-5ths order
    const KEYS = ["C", "G", "D", "A", "E", "B", "F♯", "D♭", "A♭", "E♭", "B♭", "F"];
    // Nodes at exactly 30° intervals (equal-temperament positions - readable)
    const toRad = (d) => d * Math.PI / 180;
    const nodes = KEYS.map((key, k) => {
      const a = toRad(k * 30 - 90);
      return { key, x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) };
    });

    // Arrival point: 20° clockwise past C (exaggerated comma)
    const GAP_DEG = 20;
    const arrivalA = toRad(-90 + 360 + GAP_DEG);
    const ax = CX + R * Math.cos(arrivalA), ay = CY + R * Math.sin(arrivalA);

    // C position (node 0)
    const { x: cx0, y: cy0 } = nodes[0];

    // Round to 2 dp
    const r2 = (n) => Math.round(n * 100) / 100;

    // Build node circles + labels
    let nodesSVG = "";
    nodes.forEach(({ key, x, y }, k) => {
      const isC = k === 0;
      nodesSVG += `<circle cx="${r2(x)}" cy="${r2(y)}" r="19" class="${isC ? "csp-node csp-c" : "csp-node"}"/>`;
      nodesSVG += `<text x="${r2(x)}" y="${r2(y + 4.5)}" text-anchor="middle" class="csp-label">${key}</text>`;
    });

    // Arrival node (B♯ = C, but sharper)
    nodesSVG += `<circle cx="${r2(ax)}" cy="${r2(ay)}" r="16" class="csp-arrival"/>`;
    nodesSVG += `<text x="${r2(ax)}" y="${r2(ay + 3.8)}" text-anchor="middle" class="csp-arrival-label">B♯</text>`;

    // Gap arc: from arrival (at -90+360+20°) back to C (at -90°), the short 20° counterclockwise arc
    // In SVG sweep-flag=0 = counterclockwise
    const gapArc = `M ${r2(ax)} ${r2(ay)} A ${R} ${R} 0 0 0 ${r2(cx0)} ${r2(cy0)}`;

    // Midpoint of the gap arc (for label placement)
    const midGapA = toRad(-90 + 360 + GAP_DEG / 2);
    const gx = r2(CX + (R + 18) * Math.cos(midGapA));
    const gy = r2(CY + (R + 18) * Math.sin(midGapA));

    return `<div style="display:flex;justify-content:center">
<svg viewBox="0 0 300 310" class="comma-spiral-svg" role="img"
  aria-label="Diagram showing 12 perfect fifth steps that overshoot one full octave circle, creating the Pythagorean comma gap.">
  <circle cx="${CX}" cy="${CY}" r="${R}" class="csp-ref"/>
  <circle cx="${CX}" cy="${CY}" r="28" class="csp-center"/>
  <text x="${CX}" y="${CY + 4}" text-anchor="middle" class="csp-center-label">cycle</text>
  ${nodesSVG}
  <path d="${gapArc}" class="csp-gap"/>
  <text x="${gx}" y="${gy}" text-anchor="middle" class="csp-gap-text">comma</text>
  <text x="${CX}" y="300" text-anchor="middle" class="csp-footnote">← walk 12 pure 5ths clockwise; B♯ overshoots C by the comma →</text>
</svg></div>`;
  }

  global.MTT.ui.explainers.register("temperament", build);
  if (typeof module !== "undefined" && module.exports) module.exports = { build };
})(typeof globalThis !== "undefined" ? globalThis : this);
