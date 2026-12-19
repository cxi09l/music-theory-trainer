/* notation.js - staff notation, drawn by VexFlow.
 *
 * Generators build prompt HTML in Node, where there is no DOM, so `staffHTML`
 * stays a pure string function: it returns a placeholder
 *   <div class="staff" role="img" aria-label="..." data-staff="{json spec}"></div>
 * and `hydrate(root)` draws every placeholder under `root` once VexFlow has
 * loaded. VexFlow (src/vendor/vexflow-bravura.js, ~1 MB) is injected on the
 * first hydrate, never at page load. `autoHydrate(root)` watches a container so
 * any view that inserts staff HTML gets drawn without its own hydrate call.
 *
 * Public surface: global `MTT.notation`.
 *   staffHTML(spec)        -> placeholder string (pure; safe in Node)
 *   describe(spec)         -> plain-text alternative (pure)
 *   staff(spec)            -> placeholder element, hydrating
 *   hydrate(root)          -> Promise; draws unrendered placeholders under root
 *   autoHydrate(root)      -> hydrate now and whenever staves are added
 *   load() / isReady()     -> VexFlow loading
 *   render(host, spec)     -> draw synchronously (needs isReady()); returns
 *                             { svg, width, height, heads, columnX, diatonicAt }
 *                             for the first stave, in viewBox units
 *   noteName(note)         -> "F#4"
 *   keyboardHTML(midiSet)  -> read-only one-octave keyboard SVG
 *
 * @typedef {{ letter: string, accidental: number, octave: number,
 *   duration?: "w"|"h"|"q"|"8"|"16"|"32"|"breve", dots?: number, rest?: boolean,
 *   gap?: boolean, tieToNext?: boolean, mark?: boolean,
 *   ornament?: "trill"|"upperMordent"|"lowerMordent"|"turn",
 *   grace?: { note: StaffNote, slash?: boolean } }} StaffNote
 * A column is one StaffNote or an array of them (a chord); rhythm, mark,
 * ornament and grace fields are read from the column's first note. `gap` takes
 * the time without drawing a note and marks the space with "?". `mark` puts an
 * asterisk above the column; `grace` draws a small note before it, slashed for
 * an acciaccatura. Without `duration` a column is a crotchet.
 *
 * @typedef {{ clef?: "treble"|"bass"|"alto"|"tenor", keySignature?: object|null,
 *   notes?: Array, voices?: Array<Array>, accidentals?: "auto"|"all"|"bar"|"none",
 *   timeSignature?: string, beams?: number[][], tuplets?: number[][],
 *   barlines?: number[], figures?: string[][], staves?: StaffSpec[],
 *   brace?: boolean, scale?: number, label?: string }} StaffSpec
 * `voices` puts two voices on one stave (first stems up). `beams` ([first,
 * last] column indices, inclusive), `tuplets` ([first, last, notesOccupied?])
 * and `barlines` (a bar line after each listed column) index the first voice.
 * `figures` sit under the lowest voice. Accidentals "bar" reads the bar lines
 * too, so it suits a single-voice stave. `staves` stacks specs into a system,
 * braced when `brace` is set; voices across staves must have equal durations.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;

  const VENDOR_SRC = "src/vendor/vexflow-bravura.js";
  const FONTS = ["Bravura", "Academico"];
  const SPACE = 10; // VexFlow's stave-line spacing in its own units
  const DISPLAY_SCALE = 1.2;
  const ACC_CODE = { "-2": "bb", "-1": "b", "0": "n", "1": "#", "2": "##" };
  const ACC_KEY = { "-2": "bb", "-1": "b", "0": "", "1": "#", "2": "##" };
  const SHARP_KEYS = ["C", "G", "D", "A", "E", "B", "F#", "C#"];
  const FLAT_KEYS = ["C", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"];
  const REST_KEY = { treble: "b/4", bass: "d/3", alto: "c/4", tenor: "a/3" };
  const TOP_LINE = { treble: M.spelled("F", 0, 5), bass: M.spelled("A", 0, 3), alto: M.spelled("G", 0, 4), tenor: M.spelled("E", 0, 4) };
  const DURATION_NAME = {
    breve: "breve", w: "semibreve", h: "minim", q: "crotchet", 8: "quaver", 16: "semiquaver", 32: "demisemiquaver",
  };

  // `looks` describes the sign without naming it, so the text alternative of a
  // "which ornament is this?" prompt does not give the answer away.
  const ORNAMENT = {
    trill: { code: "tr", looks: "the letters tr" },
    upperMordent: { code: "mordent", looks: "a short zigzag" },
    lowerMordent: { code: "mordentInverted", looks: "a short zigzag with a vertical stroke" },
    turn: { code: "turn", looks: "a sideways S" },
  };

  const TUPLET_NAME = { 2: "duplet", 3: "triplet", 4: "quadruplet", 5: "quintuplet", 6: "sextuplet", 7: "septuplet" };

  function asColumn(c) { return Array.isArray(c) ? c : [c]; }
  function columnsOf(list) { return (list || []).map(asColumn); }
  function voicesOf(spec) { return spec.voices ? spec.voices.map(columnsOf) : [columnsOf(spec.notes)]; }

  function escapeAttr(s) {
    return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // --- Text alternative (pure) ---------------------------------------------

  function noteName(n) { return M.spelledName(n, { unicode: false }) + n.octave; }

  function durationWord(head) {
    return ["", "dotted ", "double-dotted "][head.dots || 0] + (DURATION_NAME[head.duration] || "crotchet");
  }

  function columnText(col, figures) {
    const head = col[0];
    let text;
    if (head.gap) text = "a gap";
    else if (head.rest) text = durationWord(head) + " rest";
    else {
      text = col.map(noteName).join(" and ");
      if (head.duration) text += " " + durationWord(head);
      if (head.grace) text = "small grace note " + noteName(head.grace.note) + (head.grace.slash ? " with a stroke through its stem" : "") + ", then " + text;
      if (head.ornament) text += " with " + ORNAMENT[head.ornament].looks + " above";
    }
    if (head.mark) text += " (marked)";
    if (head.tieToNext) text += " tied to the next";
    if (figures && figures.length) text += " (figures " + figures.join(" ") + ")";
    return text;
  }

  // Bar lines and tuplets belong to the first voice, figures to the lowest.
  function voiceText(columns, spec, first, lowest) {
    const bars = new Set(first ? spec.barlines || [] : []);
    const tupletCols = new Map();
    (first ? spec.tuplets || [] : []).forEach(([a, b]) => {
      const word = TUPLET_NAME[b - a + 1] || (b - a + 1) + "-note tuplet";
      for (let i = a; i <= b; i++) tupletCols.set(i, word);
    });
    const items = [];
    columns.forEach((col, i) => {
      let t = columnText(col, lowest && spec.figures ? spec.figures[i] : null);
      if (tupletCols.has(i)) t += " (" + tupletCols.get(i) + ")";
      items.push(t);
      if (bars.has(i) && i < columns.length - 1) items.push("bar line");
    });
    return items.join(", ");
  }

  // "Treble clef, key signature 2 sharps. Notes: D4, F#4, A4."
  function describeStave(spec) {
    const clef = spec.clef || "treble";
    let head = clef.charAt(0).toUpperCase() + clef.slice(1) + " clef";
    const sig = spec.keySignature;
    if (sig && typeof sig.count === "number" && sig.count !== 0) {
      const n = Math.abs(sig.count);
      head += ", key signature " + n + " " + sig.type + (n > 1 ? "s" : "");
    }
    if (spec.timeSignature) head += ", time signature " + spec.timeSignature;
    const parts = [head];
    const voices = voicesOf(spec);
    if (voices.length > 1) {
      voices.forEach((v, i) => {
        let which = "Voice " + (i + 1);
        if (i === 0) which = "Upper voice";
        else if (i === voices.length - 1) which = "Lower voice";
        parts.push(which + ": " + voiceText(v, spec, i === 0, i === voices.length - 1));
      });
    } else if (voices[0].length) {
      parts.push("Notes: " + voiceText(voices[0], spec, true, true));
    }
    if (spec.beams && spec.beams.length) {
      parts.push("Beamed groups: " + spec.beams.map(([a, b]) => "notes " + (a + 1) + "-" + (b + 1)).join(", "));
    }
    return parts.join(". ") + ".";
  }

  function describe(spec) {
    return M.spokenAccidentals(spec.staves ? describeStaves(spec) : describeStave(spec));
  }

  function describeStaves(spec) {
    const kind = spec.brace ? "Grand staff" : spec.staves.length + " staves";
    const names = ["Upper stave", "Lower stave"];
    return kind + ". " + spec.staves.map((s, i) =>
      (spec.staves.length === 2 ? names[i] : "Stave " + (i + 1)) + ": " + describeStave(s)).join(" ");
  }

  // --- Placeholder (pure) --------------------------------------------------

  function staffHTML(spec) {
    const label = escapeAttr(spec.label || describe(spec));
    const json = escapeAttr(JSON.stringify(spec));
    return `<div class="staff" role="img" aria-label="${label}" data-staff="${json}"></div>`;
  }

  // --- Loading -------------------------------------------------------------

  let _loading = null;
  let _ready = false;

  function isReady() { return _ready; }

  function injectVendor() {
    return new Promise((resolve, reject) => {
      const doc = global.document;
      if (!doc || !doc.head) { reject(new Error("No document to load VexFlow into")); return; }
      const el = doc.createElement("script");
      el.src = VENDOR_SRC;
      el.onload = () => resolve();
      el.onerror = () => reject(new Error("Could not load " + VENDOR_SRC));
      doc.head.appendChild(el);
    });
  }

  function load() {
    if (_loading) return _loading;
    _loading = (global.VexFlow ? Promise.resolve() : injectVendor())
      // The bundle registers both fonts from embedded data URIs on load;
      // VexFlow.loadFonts would fetch second copies from a CDN.
      .then(() => {
        const fonts = global.document && global.document.fonts;
        if (!fonts || !fonts.load) return; // jsdom: glyphs lay out from VexFlow's metrics
        return Promise.all(FONTS.map((f) => fonts.load('16px "' + f + '"'))).catch(() => {});
      })
      .then(() => {
        global.VexFlow.setFonts(...FONTS);
        _ready = true;
      });
    _loading.catch(() => { _loading = null; });
    return _loading;
  }

  // --- Drawing -------------------------------------------------------------

  function topLine(clef) { return M.diatonic(TOP_LINE[clef]); }

  function vfKey(n) { return n.letter.toLowerCase() + ACC_KEY[String(n.accidental)] + "/" + n.octave; }

  function vexKeySignature(sig) {
    if (!sig || !sig.count) return null;
    return sig.count > 0 ? SHARP_KEYS[sig.count] : FLAT_KEYS[-sig.count];
  }

  // "auto" judges each note on its own, printing an accidental wherever the
  // note departs from the key signature; "all" also prints accidentals the key
  // signature already supplies; "bar" follows engraving practice, where an
  // accidental lasts to the bar line, so a later note on the same line or space
  // needs a sign (a natural, say) only when it differs from the one in force.
  function accidentalTracker(sig, mode) {
    let inForce = {};
    return {
      of(n) {
        if (mode === "none") return null;
        const keyAcc = M.keyAccidental(sig, n.letter);
        if (mode === "all") return n.accidental === 0 && keyAcc === 0 ? null : ACC_CODE[String(n.accidental)];
        if (mode !== "bar") return n.accidental === keyAcc ? null : ACC_CODE[String(n.accidental)];
        const at = n.letter + n.octave;
        const current = at in inForce ? inForce[at] : keyAcc;
        inForce[at] = n.accidental;
        return n.accidental === current ? null : ACC_CODE[String(n.accidental)];
      },
      newBar() { inForce = {}; },
    };
  }

  function vexDuration(head) {
    const d = head.duration === "breve" ? "1/2" : (head.duration || "q");
    return d + "d".repeat(head.dots || 0);
  }

  function withDots(VF, note, head) {
    for (let i = 0; i < (head.dots || 0); i++) VF.Dot.buildAndAttach([note], { all: true });
    return note;
  }

  function graceGroup(VF, grace, clef, accidentals) {
    const g = new VF.GraceNote({ keys: [vfKey(grace.note)], duration: "8", slash: !!grace.slash, clef });
    const acc = accidentals.of(grace.note);
    if (acc) g.addModifier(new VF.Accidental(acc), 0);
    return new VF.GraceNoteGroup([g], true);
  }

  // `stem` is 1 (up) or -1 (down) for a voice sharing its stave, else null.
  function buildNote(VF, col, clef, accidentals, stem) {
    const head = col[0];
    const duration = vexDuration(head);
    if (head.gap) return new VF.GhostNote({ duration });
    if (head.rest) return withDots(VF, new VF.StaveNote({ keys: [REST_KEY[clef]], duration: duration + "r", clef }), head);
    const opts = { keys: col.map(vfKey), duration, clef };
    if (stem) opts.stemDirection = stem; else opts.autoStem = true;
    const note = new VF.StaveNote(opts);
    if (head.grace) note.addModifier(graceGroup(VF, head.grace, clef, accidentals), 0);
    col.forEach((n, i) => {
      const acc = accidentals.of(n);
      if (acc) note.addModifier(new VF.Accidental(acc), i);
    });
    if (head.ornament) note.addModifier(new VF.Ornament(ORNAMENT[head.ornament].code), 0);
    if (head.mark) {
      note.addModifier(new VF.Annotation("*").setFont("Academico", 16, "bold")
        .setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
    }
    return withDots(VF, note, head);
  }

  function timeSig(spec) {
    const m = /^(\d+)\/(\d+)$/.exec(spec.timeSignature || "");
    return m ? { numBeats: +m[1], beatValue: +m[2] } : { numBeats: 4, beatValue: 4 };
  }

  // Builds one stave's voices; `notes[v][c]` is the VexFlow note for column c.
  function buildStave(VF, spec) {
    const clef = spec.clef || "treble";
    const sig = spec.keySignature || null;
    const mode = spec.accidentals || "auto";
    const columns = voicesOf(spec);
    const stemFor = (v) => (columns.length === 1 ? null : v === 0 ? 1 : -1);
    const bars = new Set(spec.barlines || []);
    const notes = columns.map((cols, v) => {
      const accidentals = accidentalTracker(sig, mode);
      return cols.map((col, c) => {
        const note = buildNote(VF, col, clef, accidentals, stemFor(v));
        if (v === 0 && bars.has(c)) accidentals.newBar();
        return note;
      });
    });
    const extras = [];

    (spec.tuplets || []).forEach(([a, b, occupied]) => {
      extras.push(new VF.Tuplet(notes[0].slice(a, b + 1), occupied ? { notesOccupied: occupied } : undefined));
    });
    (spec.beams || []).forEach(([a, b]) => extras.push(new VF.Beam(notes[0].slice(a, b + 1))));
    columns.forEach((cols, v) => cols.forEach((col, c) => {
      if (!col[0].tieToNext || !notes[v][c + 1]) return;
      const count = Math.min(col.length, columns[v][c + 1].length);
      const idx = Array.from({ length: count }, (_, i) => i);
      extras.push(new VF.StaveTie({ firstNote: notes[v][c], lastNote: notes[v][c + 1], firstIndexes: idx, lastIndexes: idx }));
    }));
    const lowest = notes[notes.length - 1];
    (spec.figures || []).forEach((figs, c) => {
      if (!lowest[c] || !figs) return;
      figs.forEach((f) => lowest[c].addModifier(new VF.Annotation(String(f)).setFont("Academico", 12)
        .setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0));
    });

    const ts = timeSig(spec);
    const voices = notes.filter((list) => list.length).map((list, v) => {
      const tickables = [];
      list.forEach((n, c) => {
        tickables.push(n);
        if (v === 0 && bars.has(c) && c < list.length - 1) tickables.push(new VF.BarNote());
      });
      return new VF.Voice(ts).setMode(VF.Voice.Mode.SOFT).addTickables(tickables);
    });

    // Vertical room: the highest and lowest pitch, in stave spaces from the top line.
    let hi = 0, lo = 4;
    columns.forEach((cols) => cols.forEach((col) => col.forEach((n) => {
      if (col[0].rest || col[0].gap || !n.letter) return;
      const steps = (topLine(clef) - M.diatonic(n)) / 2;
      hi = Math.min(hi, steps);
      lo = Math.max(lo, steps);
    })));
    const figureRows = Math.max(0, ...(spec.figures || []).map((f) => (f ? f.length : 0)));
    const signAbove = columns.some((cols) => cols.some((col) => col[0].ornament || col[0].mark)) ? 2.5 : 0;
    return {
      spec, clef, sig, columns, notes, voices, extras,
      above: Math.max(3.5, -hi + 3.5) + signAbove, below: Math.max(3.5, lo - 4 + 3.5) + figureRows * 1.6,
    };
  }

  // Draws `spec` into `host` (replacing its content). Needs isReady().
  function render(host, spec) {
    const VF = global.VexFlow;
    const specs = spec.staves || [spec];
    const braced = !!(spec.staves && spec.brace);
    const left = braced ? 26 : 4;
    const built = specs.map((s) => buildStave(VF, s));

    let y = 0;
    const staves = built.map((b) => {
      const top = y + (b.above - 4) * SPACE; // VexFlow puts the top line 4 spaces below the stave's y
      const stave = new VF.Stave(left, top, 200);
      stave.addClef(b.clef);
      const key = vexKeySignature(b.sig);
      if (key) stave.addKeySignature(key);
      if (b.spec.timeSignature) stave.addTimeSignature(b.spec.timeSignature);
      y += (b.above + 4 + b.below) * SPACE;
      return stave;
    });
    const height = y;

    const allVoices = built.flatMap((b) => b.voices);
    const formatter = new VF.Formatter();
    built.forEach((b) => { if (b.voices.length) formatter.joinVoices(b.voices); });
    const columnCount = Math.max(1, ...built.map((b) => Math.max(...b.columns.map((c) => c.length))));
    const minWidth = allVoices.length ? formatter.preCalculateMinTotalWidth(allVoices) : 0;
    const noteWidth = Math.max(minWidth * 1.25, columnCount * 34);
    const startX = Math.max(...staves.map((s) => s.getNoteStartX()));
    staves.forEach((s) => {
      s.setNoteStartX(startX);
      s.setWidth(startX - left + noteWidth + 18);
    });
    const width = left + staves[0].getWidth() + 4;

    host.innerHTML = "";
    const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
    renderer.resize(width, height);
    const ctx = renderer.getContext();
    ctx.setFillStyle("currentColor");
    ctx.setStrokeStyle("currentColor");
    staves.forEach((s) => s.setContext(ctx).draw());
    if (staves.length > 1) {
      const types = braced ? ["brace", "singleLeft", "singleRight"] : ["singleLeft"];
      types.forEach((t) => new VF.StaveConnector(staves[0], staves[staves.length - 1]).setType(t).setContext(ctx).draw());
    }

    if (allVoices.length) formatter.format(allVoices, noteWidth);
    built.forEach((b, i) => {
      b.voices.forEach((v) => v.draw(ctx, staves[i]));
      b.extras.forEach((x) => x.setContext(ctx).draw());
      b.notes.forEach((list, v) => list.forEach((n, c) => {
        if (!b.columns[v][c][0].gap) return;
        ctx.save();
        ctx.setFont("Academico", 20, "bold");
        ctx.fillText("?", n.getAbsoluteX() + 2, staves[i].getYForLine(2) + 7);
        ctx.restore();
      }));
    });

    const svg = host.querySelector("svg");
    host.style.width = "";
    host.style.height = "";
    if (!host.getAttribute("style")) host.removeAttribute("style");
    themeSvg(svg, width, height, spec.scale || 1);

    const first = built[0], stave = staves[0];
    const half = (stave.getYForLine(1) - stave.getYForLine(0)) / 2;
    return {
      svg, width, height,
      heads: first.notes[0].map((n) => (n.noteHeads || []).map((h) => svg.querySelector("#vf-" + h.getAttribute("id")))),
      columnX: first.notes[0].map((n) => n.getAbsoluteX()),
      diatonicAt: (y) => topLine(first.clef) - Math.round((y - stave.getYForLine(0)) / half),
    };
  }

  // VexFlow hard-codes black on the root and stems and grey on ledger lines;
  // the staff should take the surrounding text colour so both themes work.
  const FIXED_INK = ["black", "#444"];
  function themeSvg(svg, width, height, scale) {
    [svg, ...svg.querySelectorAll("[fill], [stroke]")].forEach((e) => {
      ["fill", "stroke"].forEach((a) => {
        if (FIXED_INK.indexOf(e.getAttribute(a)) !== -1) e.setAttribute(a, "currentColor");
      });
    });
    svg.removeAttribute("style");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", String(Math.round(width * DISPLAY_SCALE * scale)));
    svg.setAttribute("height", String(Math.round(height * DISPLAY_SCALE * scale)));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
  }

  // --- Hydration -----------------------------------------------------------

  function showFallback(el) {
    el.setAttribute("data-rendered", "");
    el.textContent = el.getAttribute("aria-label");
    el.classList.add("staff-failed");
  }

  function drawPlaceholder(el) {
    el.setAttribute("data-rendered", "");
    try {
      render(el, JSON.parse(el.getAttribute("data-staff")));
    } catch (err) {
      showFallback(el);
      if (global.console) global.console.warn("Staff could not be drawn:", err);
    }
  }

  function pending(root) {
    const list = [];
    if (root.matches && root.matches(".staff[data-staff]:not([data-rendered])")) list.push(root);
    if (root.querySelectorAll) list.push(...root.querySelectorAll(".staff[data-staff]:not([data-rendered])"));
    return list;
  }

  function hydrate(root) {
    const list = root ? pending(root) : [];
    if (!list.length) return Promise.resolve();
    if (_ready) {
      list.forEach(drawPlaceholder);
      return Promise.resolve();
    }
    return load().then(() => hydrate(root), () => pending(root).forEach(showFallback));
  }

  function autoHydrate(root) {
    hydrate(root);
    if (typeof global.MutationObserver !== "function") return null;
    const obs = new global.MutationObserver(() => { hydrate(root); });
    obs.observe(root, { childList: true, subtree: true });
    return obs;
  }

  function staff(spec) {
    const wrap = document.createElement("div");
    wrap.innerHTML = staffHTML(spec);
    const el = wrap.firstChild;
    hydrate(el);
    return el;
  }

  // Read-only one-octave piano keyboard (C4–C5) with specified MIDI keys lit.
  // Uses the same CSS colour variables as the rest of the UI so it adapts to
  // light/dark themes automatically.
  function keyboardHTML(midiSet) {
    const lit = new Set(midiSet);
    const W = 22, WH = 66, BW = 14, BH = 40, PAD = 3;
    // Eight white keys: C4 D4 E4 F4 G4 A4 B4 C5
    const WHITE = [60, 62, 64, 65, 67, 69, 71, 72];
    // Five black keys with their x-centre as a multiple of W from the left edge.
    const BLACK = [
      { midi: 61, xi: 0.65 },
      { midi: 63, xi: 1.65 },
      { midi: 66, xi: 3.65 },
      { midi: 68, xi: 4.65 },
      { midi: 70, xi: 5.65 },
    ];
    const W_TOTAL = 8 * W + 2 * PAD;
    const H_TOTAL = WH + 2 * PAD;
    const parts = [];

    WHITE.forEach((midi, i) => {
      const x = PAD + i * W;
      const fill = lit.has(midi) ? "var(--accent)" : "var(--paper)";
      parts.push(`<rect x="${x}" y="${PAD}" width="${W - 1}" height="${WH}" rx="2" `
        + `fill="${fill}" stroke="var(--line-strong)" stroke-width="1"/>`);
    });

    BLACK.forEach(({ midi, xi }) => {
      const x = Number((PAD + xi * W - BW / 2).toFixed(2));
      const fill = lit.has(midi) ? "var(--accent)" : "var(--ink)";
      parts.push(`<rect x="${x}" y="${PAD}" width="${BW}" height="${BH}" rx="2" fill="${fill}"/>`);
    });

    return `<svg class="piano-kb" viewBox="0 0 ${W_TOTAL} ${H_TOTAL}" `
      + `width="${W_TOTAL}" height="${H_TOTAL}" style="max-width:100%;display:block" `
      + `role="img" aria-hidden="true">`
      + parts.join("") + `</svg>`;
  }

  const api = {
    staff, staffHTML, describe, hydrate, autoHydrate, load, isReady, render,
    noteName, keyboardHTML,
  };

  global.MTT = global.MTT || {};
  global.MTT.notation = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
