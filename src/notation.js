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
 * Default export: the module's API object.
 *   staffHTML(spec)        -> placeholder string (pure; safe in Node)
 *   glyph(name, opts)      -> inline Bravura sign as an HTML string (pure)
 *   glyphBeside(name)      -> the same, for a sign printed beside its name
 *   glyphNames()           -> every name glyph() accepts
 *   signValues(text)       -> text with each note value or rest it names
 *                             preceded by its sign (pure)
 *   isValueName(text)      -> true if text names note values or rests and
 *                             nothing else, as in "two crotchet rests" (pure)
 *   describe(spec)         -> plain-text alternative (pure)
 *   plainText(html, skipStaves) -> html as text, each staff placeholder read
 *                             as its label, or left out (pure)
 *   isStaffHTML(html)      -> true if html holds a staff placeholder (pure)
 *   staffSpecs(html)       -> the spec of each staff placeholder in html (pure)
 *   staff(spec)            -> placeholder element, hydrating
 *   hydrate(root)          -> Promise; draws unrendered placeholders under root
 *   autoHydrate(root)      -> hydrate now and whenever staves are added
 *   load() / isReady()     -> VexFlow loading
 *   wrap(spec, maxColumns) -> the spec broken into systems of at most
 *                             maxColumns columns: [{ first, last, spec }] (pure)
 *   render(host, spec)     -> draw synchronously (needs isReady()); returns
 *                             { svg, width, height, heads, columnX, topY,
 *                               signHeads, signX, diatonicAt, yForDiatonic }
 *                             for the first stave, in viewBox units
 *   keySignatureNotes(sig, clef) -> the signature's signs at their standard
 *                             places, in writing order
 *   topLine(clef), middleLine(clef) -> the top and middle lines' diatonic steps
 *   voicesOf(spec)         -> each voice's columns, every column an array of notes (pure)
 *   noteName(note)         -> "F#4"
 *   isDynamicLetters(text) -> true for p, mf, sfz...; false for words
 *   keyboardHTML(midiSet)  -> read-only one-octave keyboard SVG
 *
 * @typedef {{ letter: string, accidental: number, octave: number,
 *   duration?: "w"|"h"|"q"|"8"|"16"|"32"|"breve", dots?: number, rest?: boolean,
 *   gap?: boolean, tieToNext?: boolean, mark?: boolean,
 *   ornament?: "trill"|"upperMordent"|"lowerMordent"|"turn",
 *   grace?: { note: StaffNote, slash?: boolean },
 *   articulation?: "staccato"|"staccatissimo"|"tenuto"|"accent"|"marcato"|"fermata"|"upBow"|"downBow",
 *   arpeggio?: boolean, dynamic?: string, text?: string }} StaffNote
 * A column is one StaffNote or an array of them (a chord); rhythm, mark,
 * ornament and grace fields are read from the column's first note. `gap` takes
 * the time without drawing a note and marks the space with "?". `mark` puts an
 * asterisk above the column; `grace` draws a small note before it, slashed for
 * an acciaccatura; `arpeggio` puts a wavy line before it. `dynamic` is printed
 * below the column (p, sfz), `text` above it in italics (rit., pizz.). Without
 * `duration` a column is a crotchet.
 *
 * @typedef {{ clef?: "treble"|"bass"|"alto"|"tenor", keySignature?: object|null,
 *   notes?: Array, voices?: Array<Array>, accidentals?: "auto"|"all"|"bar"|"none",
 *   timeSignature?: string, beams?: number[][], tuplets?: number[][],
 *   barlines?: number[], figures?: string[][], staves?: StaffSpec[],
 *   brace?: boolean, scale?: number, label?: string,
 *   slurs?: number[][], hairpins?: Array<[number, number, "cresc"|"dim"]>,
 *   ottava?: number[][], pedal?: number[][],
 *   voltas?: Array<[number, number, string, boolean?]>,
 *   barStyles?: Object<number, string>, startBar?: string, endBar?: string,
 *   signature?: StaffNote[], signatureRoom?: number, hideClef?: boolean,
 *   tempo?: { duration: string, bpm: number }, multiRest?: number,
 *   barNumber?: number, reach?: { minMidi: number, maxMidi: number } }} StaffSpec
 * `voices` puts two voices on one stave (first stems up). `beams` ([first,
 * last] column indices, inclusive), `tuplets` ([first, last, notesOccupied?])
 * and `barlines` (a bar line after each listed column) index the first voice.
 * `figures` sit under the lowest voice. Accidentals "bar" reads the bar lines
 * too, so it suits a single-voice stave. `staves` stacks specs into a system,
 * braced when `brace` is set; voices across staves must have equal durations.
 * Slurs, hairpins, ottava lines, pedal brackets and voltas ([first, last,
 * label, open?]) span first-voice columns. `barStyles` styles the bar line
 * after a column, `startBar`/`endBar` the stave's own ends: "repeat-begin",
 * "repeat-end", "double", "final" or "none". `signature` draws a key signature sign by
 * sign at the given places (a learner's attempt, right or wrong) in place of
 * `keySignature`, with room for at least `signatureRoom` signs. `hideClef` leaves
 * the clef out for a question that asks for it, so the spec needs a `label`
 * that does not name it. `tempo` prints
 * a metronome mark above the stave. `barNumber` prints the number of the
 * stave's first bar above its start, for a system that continues a piece. `multiRest` fills an otherwise empty stave
 * with one rest lasting that many bars. A `timeSignature` of "C" or "C|"
 * draws the common-time or alla breve sign. `reach` makes room above and below
 * the stave for every pitch in that MIDI range, so each can be clicked.
 *
 * `glyph` draws one SMuFL sign from the Bravura font that VexFlow registers,
 * so the font arrives with the first hydrate that finds a glyph. Until then
 * (and wherever the font fails) the span shows its fallback text, the name
 * by default; `html.music-font` swaps the sign in.
 */
import M from "./music.js";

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

// Articulation marks, also described by their look rather than their name.
// A fermata and the bowing marks sit above the note; the rest go on the
// notehead side.
const ARTICULATION = {
  staccato: { code: "a.", looks: "a dot" },
  staccatissimo: { code: "av", looks: "a small wedge" },
  tenuto: { code: "a-", looks: "a short line" },
  accent: { code: "a>", looks: "a sideways wedge (>)" },
  marcato: { code: "a^", looks: "an upright wedge (^)" },
  fermata: { code: "a@a", looks: "an arc over a dot", above: true },
  upBow: { code: "a|", looks: "a narrow V above", above: true },
  downBow: { code: "am", looks: "a square bracket open at the bottom above", above: true },
};

const TIME_SIGN = {
  C: { looks: "a C", ts: { numBeats: 4, beatValue: 4 } },
  "C|": { looks: "a C with a vertical line through it", ts: { numBeats: 2, beatValue: 2 } },
};

const BAR_STYLE = {
  "repeat-begin": { type: "REPEAT_BEGIN", looks: "a thick then thin bar line with two dots after it" },
  "repeat-end": { type: "REPEAT_END", looks: "a thin then thick bar line with two dots before it" },
  double: { type: "DOUBLE", looks: "a double bar line" },
  final: { type: "END", looks: "a thin then thick bar line" },
  none: { type: "NONE", looks: "" },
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
    if (head.articulation) text += " with " + ARTICULATION[head.articulation].looks;
    if (head.arpeggio) text += " with a wavy vertical line before it";
  }
  if (head.text) text += " with the word " + head.text + " above";
  if (head.dynamic) text += " marked " + head.dynamic;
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
  const styles = first ? spec.barStyles || {} : {};
  if (first && spec.startBar) items.push(BAR_STYLE[spec.startBar].looks);
  columns.forEach((col, i) => {
    let t = columnText(col, lowest && spec.figures ? spec.figures[i] : null);
    if (tupletCols.has(i)) t += " (" + tupletCols.get(i) + ")";
    items.push(t);
    if (i === columns.length - 1) return;
    if (styles[i]) items.push(BAR_STYLE[styles[i]].looks);
    else if (bars.has(i)) items.push("bar line");
  });
  if (first && spec.endBar) items.push(BAR_STYLE[spec.endBar].looks);
  return items.filter(Boolean).join(", ");
}

const span = (a, b) => "notes " + (a + 1) + "-" + (b + 1);
const isDynamicLetters = (text) => /^[pmfrsz]+$/.test(text);

// "Treble clef, key signature 2 sharps. Notes: D4, F#4, A4."
function describeStave(spec) {
  const clef = spec.clef || "treble";
  let head = clef.charAt(0).toUpperCase() + clef.slice(1) + " clef";
  const sig = spec.keySignature;
  if (sig && typeof sig.count === "number" && sig.count !== 0) {
    const n = Math.abs(sig.count);
    head += ", key signature " + n + " " + sig.type + (n > 1 ? "s" : "");
  }
  if (spec.timeSignature) head += ", time signature " + (TIME_SIGN[spec.timeSignature] ? TIME_SIGN[spec.timeSignature].looks : spec.timeSignature);
  if (spec.tempo) head += ", marked " + durationWord(spec.tempo) + " = " + spec.tempo.bpm + " above";
  const parts = [head];
  if (spec.multiRest) parts.push("A thick bar along the middle line with the number " + spec.multiRest + " above it");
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
    parts.push("Beamed groups: " + spec.beams.map(([a, b]) => span(a, b)).join(", "));
  }
  spans(spec).forEach((s) => parts.push(s));
  return parts.join(". ") + ".";
}

function spans(spec) {
  const out = [];
  (spec.slurs || []).forEach(([a, b]) => out.push("A curved line joins " + span(a, b)));
  (spec.hairpins || []).forEach(([a, b, kind]) =>
    out.push((kind === "dim" ? "A closing wedge (>)" : "An opening wedge (<)") + " under " + span(a, b)));
  (spec.ottava || []).forEach(([a, b]) => out.push("8va and a dashed line over " + span(a, b)));
  (spec.pedal || []).forEach(([a, b]) => out.push("Ped. and a bracket under " + span(a, b)));
  (spec.voltas || []).forEach(([a, b, label, open]) =>
    out.push("A " + (open ? "bracket open at its end" : "closed bracket") + " labelled " + label + " over " + span(a, b)));
  return out;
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

// --- Inline signs (pure) ------------------------------------------------

// [SMuFL codepoint, drop, size]. Bravura is a scoring font: it registers
// each sign against a staff whose bottom line is the baseline, so many signs
// hang below it. `drop` is how far, in staff spaces, from the bBoxSW of
// Bravura's metadata; one staff space is a quarter of the sign's em. A
// dynamic's descender stays below the baseline, as text's does. Marks drawn
// small for the staff take the full SIGN_EM, notes and tall signs a fraction.
const SIGN_EM = 1.75;
const NOTE = 0.72, ACC = 0.85, TALL = 0.5;
const GLYPHS = {
  breve: ["\uE1D0", 0.67, NOTE],
  semibreve: ["\uE1D2", 0.55, NOTE],
  minim: ["\uE1D3", 0.58, NOTE],
  crotchet: ["\uE1D5", 0.56, NOTE],
  quaver: ["\uE1D7", 0.55, NOTE],
  semiquaver: ["\uE1D9", 0.55, NOTE],
  demisemiquaver: ["\uE1DB", 0.55, NOTE],
  // The two rests are the same block, told apart by the line it hangs from or sits on.
  "semibreve rest": ["\uE4F4", 0.54, NOTE],
  "minim rest": ["\uE4F5", 0.01, NOTE],
  "crotchet rest": ["\uE4E5", 1.5, NOTE],
  "quaver rest": ["\uE4E6", 1, NOTE],
  "semiquaver rest": ["\uE4E7", 2, NOTE],
  "treble clef": ["\uE050", 2.63, TALL],
  "bass clef": ["\uE062", 2.54, TALL],
  "C clef": ["\uE05C", 2.02, TALL],
  sharp: ["\uE262", 1.39, ACC],
  flat: ["\uE260", 0.7, ACC],
  natural: ["\uE261", 1.34, ACC],
  "double sharp": ["\uE263", 0.5, ACC],
  "double flat": ["\uE264", 0.7, ACC],
  pianissimo: ["\uE52B", 0],
  piano: ["\uE520", 0],
  "mezzo-piano": ["\uE52C", 0],
  "mezzo-forte": ["\uE52D", 0],
  forte: ["\uE522", 0],
  fortissimo: ["\uE52F", 0],
  sforzando: ["\uE539", 0],
  fortepiano: ["\uE534", 0],
  "crescendo hairpin": ["\uE53E", 0],
  "diminuendo hairpin": ["\uE53F", 0],
  accent: ["\uE4A0", 0],
  staccato: ["\uE4A2", 0],
  tenuto: ["\uE4A4", 0],
  staccatissimo: ["\uE4A6", 0.01],
  marcato: ["\uE4AC", 0],
  fermata: ["\uE4C0", 0.01],
  "up bow": ["\uE612", 0],
  "down bow": ["\uE610", 0],
  arpeggio: ["\uE63C", 0.04, TALL],
  "common time": ["\uE08A", 1, ACC],
  "alla breve": ["\uE08B", 1.44, ACC],
  trill: ["\uE566", 0.04],
  turn: ["\uE567", 0],
  "upper mordent": ["\uE56C", 0],
  "lower mordent": ["\uE56D", 0.29],
  acciaccatura: ["\uE560", 0.33, NOTE],
  appoggiatura: ["\uE562", 0.32, NOTE],
  segno: ["\uE047", 0.11, TALL],
  coda: ["\uE048", 0.63, TALL],
  "da capo": ["\uE046", 0.04, ACC],
  "dal segno": ["\uE045", 0.04, ACC],
  "start repeat": ["\uE040", 0, TALL],
  "end repeat": ["\uE041", 0, TALL],
  pedal: ["\uE650", 0.03, ACC],
  "pedal release": ["\uE655", 0, ACC],
  ottava: ["\uE511", 0.04, ACC],
};
const AUGMENTATION_DOT = "\uE1E7";
/** @type {Array<[string, number]>} */
const DOTS = [["double-dotted ", 2], ["dotted ", 1]];
const DOTTABLE = new Set(Object.values(DURATION_NAME));

function glyphNames() { return Object.keys(GLYPHS); }

// `name` may carry a "dotted " or "double-dotted " prefix for note values and rests.
// opts.fallback: text shown until the font is ready (default: the name).
// opts.beside: the name is already printed next to the sign, so the sign is
// hidden from screen readers and has no fallback of its own.
function glyph(name, opts) {
  const o = opts || {};
  const [prefix, dots] = DOTS.find(([p]) => name.startsWith(p)) || /** @type {[string, number]} */ (["", 0]);
  const base = name.slice(prefix.length);
  const entry = GLYPHS[base];
  if (!entry || (dots && !DOTTABLE.has(base.replace(/ rest$/, "")))) throw new Error("Unknown music glyph: " + name);
  const [code, drop, size = 1] = entry;
  const style = `vertical-align:${drop / 4}em;font-size:${+(SIGN_EM * size).toFixed(3)}em`;
  const sign = `<span class="music-glyph-sign" aria-hidden="true" style="${style}">${code}${AUGMENTATION_DOT.repeat(dots)}</span>`;
  if (o.beside) return `<span class="music-glyph" aria-hidden="true">${sign}</span>`;
  const fallback = o.fallback === undefined ? name : o.fallback;
  return `<span class="music-glyph" role="img" aria-label="${escapeAttr(name)}">${sign}`
    + `<span class="music-glyph-fallback" aria-hidden="true">${escapeAttr(fallback)}</span></span>`;
}

function glyphBeside(name) { return glyph(name, { beside: true }); }

const VALUE_NAMES = new RegExp(`\\b(${DOTS.map(([p]) => p).join("|")})?((?:${Object.values(DURATION_NAME).join("|")})(?: rest)?)(s?)\\b`, "g");

function signValues(text) {
  return String(text).replace(VALUE_NAMES, (text, prefix, base) =>
    (GLYPHS[base] ? `${glyphBeside((prefix || "") + base)} ${text}` : text));
}

function isValueName(text) {
  const rest = String(text).replace(VALUE_NAMES, "");
  return rest !== String(text) && /^(?:\s|\b(?:a|and|two|three|four)\b)*$/.test(rest);
}

// --- Systems (pure) ------------------------------------------------------

// Column ranges a system break must not cut through.
const SPAN_KEYS = ["beams", "tuplets", "slurs", "hairpins", "ottava", "pedal", "voltas"];

// Where each system ends: about equal systems of at most `max` columns,
// breaking after a bar line when one is near, and never inside a beam,
// tuplet, slur or other span, nor across a tie, unless no other break fits.
function systemEnds(spec, max) {
  const cols = columnsOf(spec.notes);
  const n = cols.length;
  const spans = SPAN_KEYS.flatMap((k) => spec[k] || []);
  const bars = new Set((spec.barlines || []).concat(Object.keys(spec.barStyles || {}).map(Number)));
  const breakable = (c) => !cols[c][0].tieToNext && !spans.some(([a, b]) => a <= c && c < b);
  const ends = [];
  let start = 0;
  while (n - start > max) {
    const ideal = start + Math.round((n - start) / Math.ceil((n - start) / max)) - 1;
    const reach = Math.max(1, Math.floor(max / 4));
    const options = [];
    for (let c = start; c <= Math.min(start + max - 1, n - 2); c++) if (breakable(c)) options.push(c);
    const nearest = (list) => list.reduce((a, b) => (Math.abs(b - ideal) < Math.abs(a - ideal) ? b : a));
    const barred = options.filter((c) => bars.has(c) && Math.abs(c - ideal) <= reach);
    const end = barred.length ? nearest(barred) : options.length ? nearest(options) : start + max - 1;
    ends.push(end);
    start = end + 1;
  }
  ends.push(n - 1);
  return ends;
}

// A single-voice spec as systems of at most `maxColumns` columns, each with
// its column indices re-based. The clef and key signature start every
// system; the time signature, a written signature and the start bar belong
// to the first, the end bar to the last. A system that stops mid-bar ends
// without a bar line.
function wrap(spec, maxColumns) {
  const n = columnsOf(spec.notes).length;
  if (spec.voices || spec.staves || n <= maxColumns) return [{ first: 0, last: n - 1, spec }];
  return systemEnds(spec, maxColumns).map((last, i, ends) => {
    const first = i ? ends[i - 1] + 1 : 0;
    const inside = (c) => c >= first && c <= last;
    const part = Object.assign({}, spec, { notes: spec.notes.slice(first, last + 1) });
    SPAN_KEYS.forEach((k) => {
      if (spec[k]) part[k] = spec[k].filter(([a, b]) => inside(a) && inside(b)).map((r) => [r[0] - first, r[1] - first].concat(r.slice(2)));
    });
    if (spec.barlines) part.barlines = spec.barlines.filter((c) => c >= first && c < last).map((c) => c - first);
    if (spec.barStyles) {
      part.barStyles = Object.fromEntries(Object.entries(spec.barStyles)
        .filter(([c]) => +c >= first && +c < last).map(([c, style]) => [+c - first, style]));
    }
    if (spec.figures) part.figures = spec.figures.slice(first, last + 1);
    if (i > 0) ["timeSignature", "signature", "signatureRoom", "startBar", "tempo"].forEach((k) => delete part[k]);
    if (i < ends.length - 1) {
      const style = (spec.barStyles || {})[last];
      if (style) part.endBar = style;
      else if ((spec.barlines || []).includes(last)) delete part.endBar;
      else part.endBar = "none";
    }
    return { first, last, spec: part };
  });
}

// --- Placeholder (pure) --------------------------------------------------

function staffHTML(spec) {
  const label = escapeAttr(spec.label || describe(spec));
  const json = escapeAttr(JSON.stringify(spec));
  return `<div class="staff" role="img" aria-label="${label}" data-staff="${json}"></div>`;
}

// Matches what staffHTML writes, capturing the label.
const STAFF_PLACEHOLDER = /<div class="staff" role="img" aria-label="([^"]*)"[^>]*><\/div>/;
// A sign's private-use character means nothing outside the music font.
const GLYPH_SIGN = /<span class="music-glyph-sign"[^>]*>[^<]*<\/span>/;
const TAG_OR_STAFF = new RegExp([STAFF_PLACEHOLDER, GLYPH_SIGN, /<[^>]*>/].map((r) => r.source).join("|"), "g");
const unescapeAttr = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function isStaffHTML(html) { return STAFF_PLACEHOLDER.test(String(html)); }

const STAFF_DATA = /<div class="staff"[^>]* data-staff="([^"]*)"/g;

function staffSpecs(html) {
  return [...String(html).matchAll(STAFF_DATA)].map((m) => JSON.parse(unescapeAttr(m[1])));
}

function plainText(html, skipStaves) {
  return String(html).replace(TAG_OR_STAFF, (_, label) => (label === undefined || skipStaves ? "" : ` ${unescapeAttr(label)} `))
    .replace(/\s+/g, " ").trim();
}

// --- Loading -------------------------------------------------------------

let _loading = null;
let _ready = false;

function isReady() { return _ready; }

function injectVendor() {
  return new Promise((resolve, reject) => {
    const doc = globalThis.document;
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
  _loading = (globalThis.VexFlow ? Promise.resolve() : injectVendor())
    // The bundle registers both fonts from embedded data URIs on load;
    // VexFlow.loadFonts would fetch second copies from a CDN.
    .then(() => {
      const fonts = globalThis.document && globalThis.document.fonts;
      if (!fonts || !fonts.load) return; // jsdom: glyphs lay out from VexFlow's metrics
      return Promise.all(FONTS.map((f) => fonts.load('16px "' + f + '"'))).catch(() => {});
    })
    .then(() => {
      globalThis.VexFlow.setFonts(...FONTS);
      _ready = true;
      const root = globalThis.document && globalThis.document.documentElement;
      if (root) root.classList.add("music-font");
    });
  _loading.catch(() => { _loading = null; });
  return _loading;
}

// --- Drawing -------------------------------------------------------------

function topLine(clef) { return M.diatonic(TOP_LINE[clef]); }
function middleLine(clef) { return topLine(clef || "treble") - 4; }

function vfKey(n) { return n.letter.toLowerCase() + ACC_KEY[String(n.accidental)] + "/" + n.octave; }

// Where each sign of a key signature sits, in stave spaces below the top
// line, in the order the signs are written. These are VexFlow's own tables,
// so a signature the learner writes is judged against the one it engraves:
// the other clefs shift the treble pattern, and tenor-clef sharps start low
// to keep the sharps inside the stave.
const SIG_LINES = { sharp: [0, 1.5, -0.5, 1, 2.5, 0.5, 2], flat: [2, 0.5, 2.5, 1, 3, 1.5, 3.5] };
const SIG_SHIFT = { treble: 0, alto: 0.5, bass: 1, tenor: -0.5 };
const TENOR_SHARP_LINES = [3, 1, 2.5, 0.5, 2, 0, 1.5];
const SIG_STEP = 11; // horizontal room for one sign, in VexFlow units
const SIG_CODE = { 1: GLYPHS.sharp[0], "-1": GLYPHS.flat[0], 0: GLYPHS.natural[0] };

// The notes a key signature marks, in writing order and at their standard
// line or space for `clef`: [{ letter, accidental, octave }].
function keySignatureNotes(sig, clef) {
  if (!sig || !sig.count) return [];
  const type = sig.count > 0 ? "sharp" : "flat";
  const c = clef || "treble";
  const lines = c === "tenor" && type === "sharp" ? TENOR_SHARP_LINES : SIG_LINES[type].map((l) => l + SIG_SHIFT[c]);
  const top = topLine(c);
  return sig.accidentals.map((letter, i) => {
    const n = M.fromDiatonic(top - Math.round(lines[i] * 2));
    if (n.letter !== letter) throw new Error(`Key signature position mismatch: ${letter} in ${c}`);
    return { letter, accidental: type === "sharp" ? 1 : -1, octave: n.octave };
  });
}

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
  if (head.rest) return withDots(VF, withMark(VF, new VF.StaveNote({ keys: [REST_KEY[clef]], duration: duration + "r", clef }), head), head);
  const opts = { keys: col.map(vfKey), duration, clef };
  if (stem) opts.stemDirection = stem; else opts.autoStem = true;
  const note = new VF.StaveNote(opts);
  if (head.grace) note.addModifier(graceGroup(VF, head.grace, clef, accidentals), 0);
  col.forEach((n, i) => {
    const acc = accidentals.of(n);
    if (acc) note.addModifier(new VF.Accidental(acc), i);
  });
  if (head.ornament) note.addModifier(new VF.Ornament(ORNAMENT[head.ornament].code), 0);
  if (head.arpeggio) note.addStroke(0, new VF.Stroke(VF.Stroke.Type.ARPEGGIO_DIRECTIONLESS));
  if (head.text) {
    note.addModifier(new VF.Annotation(head.text).setFont("Academico", 14, "normal", "italic")
      .setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
  }
  if (head.dynamic) {
    const letters = isDynamicLetters(head.dynamic);
    note.addModifier(new VF.Annotation(head.dynamic).setFont("Academico", letters ? 16 : 14, letters ? "bold" : "normal", "italic")
      .setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0);
  }
  return withDots(VF, withMark(VF, note, head), head);
}

function withMark(VF, note, head) {
  if (head.mark) {
    note.addModifier(new VF.Annotation("*").setFont("Academico", 16, "bold")
      .setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
  }
  return note;
}

// Goes on after any beam has settled the stem: a mark sits on the notehead side.
function addArticulation(VF, note, head) {
  const art = ARTICULATION[head.articulation];
  const below = !art.above && note.getStemDirection() === 1;
  note.addModifier(new VF.Articulation(art.code).setPosition(below ? VF.Modifier.Position.BELOW : VF.Modifier.Position.ABOVE), 0);
}

function timeSig(spec) {
  if (TIME_SIGN[spec.timeSignature]) return TIME_SIGN[spec.timeSignature].ts;
  const m = /^(\d+)\/(\d+)$/.exec(spec.timeSignature || "");
  return m ? { numBeats: +m[1], beatValue: +m[2] } : { numBeats: 4, beatValue: 4 };
}

// Builds one stave's voices; `notes[v][c]` is the VexFlow note for column c.
function buildStave(VF, spec) {
  const clef = spec.clef || "treble";
  const sig = spec.keySignature || null;
  const mode = spec.accidentals || "auto";
  const columns = voicesOf(spec);
  const autoStem = columns.length === 1;
  const stemFor = (v) => (autoStem ? null : v === 0 ? 1 : -1);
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
  (spec.beams || []).forEach(([a, b]) => extras.push(new VF.Beam(notes[0].slice(a, b + 1), autoStem)));
  columns.forEach((cols, v) => cols.forEach((col, c) => {
    if (col[0].articulation && !col[0].rest && !col[0].gap) addArticulation(VF, notes[v][c], col[0]);
  }));
  columns.forEach((cols, v) => cols.forEach((col, c) => {
    if (!col[0].tieToNext || !notes[v][c + 1]) return;
    const count = Math.min(col.length, columns[v][c + 1].length);
    const idx = Array.from({ length: count }, (_, i) => i);
    extras.push(new VF.StaveTie({ firstNote: notes[v][c], lastNote: notes[v][c + 1], firstIndexes: idx, lastIndexes: idx }));
  }));
  const first = notes[0];
  // A slur over articulated notes clears the marks on the notehead side.
  const marked = (a, b) => columns[0].slice(a, b + 1).some(([h]) => h.articulation && !ARTICULATION[h.articulation].above);
  (spec.slurs || []).forEach(([a, b]) => {
    const down = first[a].getStemDirection() === -1;
    extras.push(new VF.Curve(first[a], first[b], Object.assign(down ? { invert: true } : {}, marked(a, b) ? { yShift: 20 } : {})));
  });
  (spec.hairpins || []).forEach(([a, b, kind]) => {
    const pin = new VF.StaveHairpin({ firstNote: first[a], lastNote: first[b] },
      kind === "dim" ? VF.StaveHairpin.type.DECRESC : VF.StaveHairpin.type.CRESC);
    const inset = (c) => (columns[0][c][0].dynamic ? 16 : 0);
    pin.setPosition(VF.Modifier.Position.BELOW)
      .setRenderOptions({ height: 10, yShift: 0, leftShiftPx: inset(a), rightShiftPx: -inset(b) });
    extras.push(pin);
  });
  (spec.ottava || []).forEach(([a, b]) => {
    extras.push(new VF.TextBracket({ start: first[a], stop: first[b], text: "8", superscript: "va", position: VF.TextBracketPosition.TOP }));
  });
  (spec.pedal || []).forEach(([a, b]) => {
    extras.push(new VF.PedalMarking([first[a], first[b]]).setType(VF.PedalMarking.type.MIXED));
  });
  const lowest = notes[notes.length - 1];
  (spec.figures || []).forEach((figs, c) => {
    if (!lowest[c] || !figs) return;
    figs.forEach((f) => lowest[c].addModifier(new VF.Annotation(String(f)).setFont("Academico", 12)
      .setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0));
  });

  const ts = timeSig(spec);
  const barNotes = {}; // first-voice column -> the bar line drawn after it
  const voices = notes.filter((list) => list.length).map((list, v) => {
    const tickables = [];
    list.forEach((n, c) => {
      tickables.push(n);
      if (v !== 0 || c >= list.length - 1) return;
      const style = (spec.barStyles || {})[c];
      const bar = style ? new VF.BarNote(VF.BarlineType[BAR_STYLE[style].type]) : bars.has(c) ? new VF.BarNote() : null;
      if (bar) tickables.push(barNotes[c] = bar);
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
  const heads = columns.flatMap((cols) => cols.map((col) => col[0]));
  const hasAbove = heads.some((h) => h.ornament || h.mark || h.text || (h.articulation && ARTICULATION[h.articulation].above))
    || !!(spec.ottava || []).length || !!(spec.voltas || []).length || !!spec.tempo;
  const hasBelow = heads.some((h) => h.dynamic) || !!(spec.hairpins || []).length || !!(spec.pedal || []).length;
  const signAbove = hasAbove ? 2.5 : 0;
  const signBelow = hasBelow ? 3 : 0;
  // Spelled to reach the furthest letter: a flat at the top, a sharp at the bottom.
  const reachAbove = spec.reach ? (M.diatonic(M.midiToSpelled(spec.reach.maxMidi, true)) - topLine(clef)) / 2 + 0.5 : 0;
  const reachBelow = spec.reach ? (topLine(clef) - M.diatonic(M.midiToSpelled(spec.reach.minMidi, false))) / 2 - 3.5 : 0;
  return {
    spec, clef, sig, columns, notes, voices, extras, barNotes,
    above: Math.max(3.5, -hi + 3.5, reachAbove) + signAbove,
    below: Math.max(3.5, lo - 4 + 3.5, reachBelow) + figureRows * 1.6 + signBelow,
  };
}

// Lays the voices out across `width`, or wider when they run past it, and
// returns the width used. The formatter keeps every note's own minimum width
// while spacing by duration, so a bar that mixes demisemiquavers with long
// values can need more room than its minimum total suggests.
function layOut(formatter, voices, width) {
  if (!voices.length) return width;
  formatter.format(voices, width);
  const used = Math.max(...voices.flatMap((v) => v.getTickables()).map((t) => {
    const tc = t.getTickContext();
    return tc.getX() + tc.getWidth();
  }));
  if (used <= width) return width;
  formatter.format(voices, used * 1.05);
  return used * 1.05;
}

// On a single-voice stave, a rest alone in its bar that lasts at least the
// bar (as a semibreve rest does in any shorter metre) is a whole-bar rest,
// engraved midway between the bar lines rather than on the first beat.
// VexFlow's own centre alignment spans the whole voice, which holds every
// bar, so the shift is set here once the bar lines have their places.
function centreWholeBarRests(b, stave) {
  if (b.notes.length !== 1 || !b.voices.length) return;
  const list = b.notes[0];
  const barTicks = b.voices[0].getTotalTicks().value();
  const placed = (t) => t.setStave(stave).getAbsoluteX();
  list.forEach((note, c) => {
    const head = b.columns[0][c][0];
    if (!head.rest || head.gap) return;
    const before = b.barNotes[c - 1], after = b.barNotes[c];
    const alone = (c === 0 || before) && (c === list.length - 1 || after);
    if (!alone || note.getTicks().value() < barTicks) return;
    const left = before ? placed(before) : stave.getNoteStartX();
    const right = after ? placed(after) : stave.getNoteEndX();
    const shift = (left + right) / 2 - note.setStave(stave).getCenterGlyphX();
    note.setCenterAlignment(true).setCenterXShift(shift);
  });
}

// Draws `spec` into `host` (replacing its content). Needs isReady().
function render(host, spec) {
  const VF = globalThis.VexFlow;
  const specs = spec.staves || [spec];
  const braced = !!(spec.staves && spec.brace);
  const left = braced ? 26 : 4;
  const built = specs.map((s) => buildStave(VF, s));

  let y = 0;
  const staves = built.map((b) => {
    const top = y + (b.above - 4) * SPACE; // VexFlow puts the top line 4 spaces below the stave's y
    const stave = new VF.Stave(left, top, 200);
    if (b.spec.startBar) stave.setBegBarType(VF.BarlineType[BAR_STYLE[b.spec.startBar].type]);
    if (b.spec.endBar) stave.setEndBarType(VF.BarlineType[BAR_STYLE[b.spec.endBar].type]);
    if (!b.spec.hideClef) stave.addClef(b.clef);
    const key = vexKeySignature(b.sig);
    if (key) stave.addKeySignature(key);
    if (b.spec.timeSignature) stave.addTimeSignature(b.spec.timeSignature);
    if (b.spec.tempo) stave.setTempo(b.spec.tempo, 0);
    if (b.spec.barNumber) stave.setMeasure(b.spec.barNumber);
    y += (b.above + 4 + b.below) * SPACE;
    return stave;
  });
  const height = y;

  const allVoices = built.flatMap((b) => b.voices);
  const formatter = new VF.Formatter();
  built.forEach((b) => { if (b.voices.length) formatter.joinVoices(b.voices); });
  const columnCount = Math.max(1, ...built.map((b) => Math.max(...b.columns.map((c) => c.length))));
  const minWidth = allVoices.length ? formatter.preCalculateMinTotalWidth(allVoices) : 0;
  const restWidth = specs.some((s) => s.multiRest) ? 120 : 0;
  const noteWidth = layOut(formatter, allVoices, Math.max(minWidth * 1.25, columnCount * 34, restWidth));
  const sigRoom = (b) => (b.spec.signature ? Math.max(b.spec.signature.length, b.spec.signatureRoom || 0) * SIG_STEP + 6 : 0);
  const sigX = staves.map((s) => s.getNoteStartX() + 4);
  const startX = Math.max(...staves.map((s, i) => s.getNoteStartX() + sigRoom(built[i])));
  staves.forEach((s) => {
    s.setNoteStartX(startX);
    s.setWidth(startX - left + noteWidth + 18);
  });
  const width = left + staves[0].getWidth() + 4;
  built.forEach((b, i) => centreWholeBarRests(b, staves[i]));

  host.innerHTML = "";
  const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
  renderer.resize(width, height);
  const ctx = renderer.getContext();
  ctx.setFillStyle("currentColor");
  ctx.setStrokeStyle("currentColor");
  staves.forEach((s) => s.setContext(ctx).draw());
  built.forEach((b, i) => {
    if (b.spec.multiRest) new VF.MultiMeasureRest(b.spec.multiRest, {}).setStave(staves[i]).setContext(ctx).draw();
  });
  if (staves.length > 1) {
    const types = braced ? ["brace", "singleLeft", "singleRight"] : ["singleLeft"];
    types.forEach((t) => new VF.StaveConnector(staves[0], staves[staves.length - 1]).setType(t).setContext(ctx).draw());
  }

  const signHeads = drawSignature(ctx, built[0], staves[0], sigX[0]);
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
    drawVoltas(ctx, b, staves[i]);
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
    signHeads,
    signX: signHeads.map((_, i) => sigX[0] + i * SIG_STEP),
    topY: stave.getYForLine(0),
    diatonicAt: (y) => topLine(first.clef) - Math.round((y - stave.getYForLine(0)) / half),
    yForDiatonic: (d) => stave.getYForLine(0) + (topLine(first.clef) - d) * half,
  };
}

// A signature written sign by sign (spec.signature), which may be wrong or
// out of order. Each sign is its own group, returned in order.
function drawSignature(ctx, b, stave, x0) {
  const signs = b.spec.signature || [];
  const top = topLine(b.clef);
  const half = (stave.getYForLine(1) - stave.getYForLine(0)) / 2;
  return signs.map((n, i) => {
    const group = ctx.openGroup("key-sign");
    ctx.save();
    ctx.setFont("Bravura", 30);
    ctx.fillText(SIG_CODE[n.accidental] || SIG_CODE[0], x0 + i * SIG_STEP, stave.getYForLine(0) + (top - M.diatonic(n)) * half);
    ctx.restore();
    ctx.closeGroup();
    return group;
  });
}

// VexFlow's own Volta spans a whole stave; these span columns of one stave.
function drawVoltas(ctx, b, stave) {
  const first = b.notes[0];
  (b.spec.voltas || []).forEach(([a, z, label, open]) => {
    const x0 = first[a].getAbsoluteX() - 10;
    const x1 = z + 1 < first.length ? first[z + 1].getAbsoluteX() - 12 : stave.getX() + stave.getWidth();
    const y = stave.getYForLine(0) - 2.2 * SPACE;
    const hook = 1.4 * SPACE;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y + hook);
    ctx.lineTo(x0, y);
    ctx.lineTo(x1, y);
    if (!open) ctx.lineTo(x1, y + hook);
    ctx.stroke();
    ctx.setFont("Academico", 12, "bold");
    ctx.fillText(label, x0 + 4, y + 11);
    ctx.restore();
  });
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
    if (globalThis.console) globalThis.console.warn("Staff could not be drawn:", err);
  }
}

function pending(root) {
  const list = [];
  if (root.matches && root.matches(".staff[data-staff]:not([data-rendered])")) list.push(root);
  if (root.querySelectorAll) list.push(...root.querySelectorAll(".staff[data-staff]:not([data-rendered])"));
  return list;
}

function hasGlyphs(root) {
  return !!((root.matches && root.matches(".music-glyph")) || (root.querySelector && root.querySelector(".music-glyph")));
}

// One attempt: unlike a stave, a glyph is never marked done, so retrying
// after a failed load would inject the bundle again on every re-render.
let _glyphFontRequested = false;

function hydrate(root) {
  if (root && !_ready && !_glyphFontRequested && hasGlyphs(root)) {
    _glyphFontRequested = true;
    load().catch(() => {});
  }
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
  if (typeof globalThis.MutationObserver !== "function") return null;
  const obs = new globalThis.MutationObserver(() => { hydrate(root); });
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
  staff, staffHTML, plainText, isStaffHTML, staffSpecs, glyph, glyphBeside, glyphNames, signValues, isValueName, describe, hydrate, autoHydrate, load, isReady, render, wrap,
  noteName, keyboardHTML, isDynamicLetters, keySignatureNotes, topLine, middleLine, voicesOf,
};

export default api;
