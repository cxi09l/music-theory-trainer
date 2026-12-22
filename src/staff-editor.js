/* staff-editor.js - an interactive, keyboard-first music staff.
 *
 * Draws through notation.js's render (VexFlow) and turns every selectable
 * notehead (or rest) into a focusable `.note-slot` so a learner can CONSTRUCT
 * an answer on the staff rather than pick from a list:
 *   - Up / Down           shift the focused note by one staff step (pitch),
 *                         passing over steps other notes of its chord hold
 *   - Shift + Up / Down   raise / lower its accidental (sharps & flats)
 *   - Left / Right        move between selectable notes
 *   - click               select a note; in a resizable editor, click an empty
 *                         line or space to add one. A touch within a step of
 *                         a note selects it, since a finger is wider than a step
 *   - Delete / Backspace  remove the selected note (resizable editors) or the
 *                         selected beat (the "insert" tool)
 *   - R                   respell the selected note (F♯ -> G♭ -> E𝄪 ...)
 * Rhythm tools, each on only when listed in `tools`:
 *   - duration  2-8 set the value, as notation software numbers them:
 *               8 breve, 7 semibreve, 6 minim, 5 crotchet, 4 quaver,
 *               3 semiquaver, 2 demisemiquaver
 *   - dot       . cycles the dots (up to `maxDots`)
 *   - rest      0 turns a note into a rest and back, keeping its pitch
 *   - tie       T ties the note to the next, which takes its pitch
 *   - insert    I (or Insert) adds a note after the selected one
 *   - barline   B adds or removes a bar line after the selected note
 *   - beam      G beams the selected note to the next, or splits them
 *   - tuplet    U groups `tuplet.notes` equal values from the selected note
 *               as a tuplet, or ungroups it
 *   - keysig    # and b (or the buttons) add a sharp or flat to the key
 *               signature after the selected sign; ↑ ↓ move the selected
 *               sign, Shift+← → move it earlier or later in the signature
 *               and Delete removes it
 * Bar lines, beams and tuplets may be placed on fixed notes; the other tools
 * change only editable ones.
 * play(midis) writes notes played on a piano: a chord replaces a resizable
 * column, otherwise each note fills the selected slot and moves to the next.
 * toggle(midi) adds or removes one pitch in a resizable column, for a piano
 * that cannot hold a chord down.
 * A compact on-screen control row mirrors those keys for touch/pointer users,
 * and on a touch-first device the help line names those buttons instead.
 *
 * With a `keySignature`, a step lands on the key's version of the letter, as a
 * notehead written on that line or space would read.
 * Notes are plain `music.js` spelled-note objects ({letter, accidental,
 * octave}); `getNotes()` reads them back. `getModel()` reads the whole answer,
 * rhythm included, as a rhythm-model.js model. `setValidity` styles
 * individual notes (e.g. flag a wrong interval red, marked ✗ and labelled)
 * and `setMarks` marks whole events and the gaps between them, until the next
 * edit. `destroy()` freezes the editor once the question is answered,
 * leaving the staff visible. `snapshot()` reads the answer as plain data and
 * the `restore` option starts an editor from it, so work can outlive a screen.
 * `reset()` puts back the staff the question set, whatever `restore` held.
 *
 * A melody too long for the stage wraps onto several systems, each holding
 * as many columns as the stage's width leaves a comfortable spacing for.
 *
 * Default export: the module's API object.
 *   create(options) -> { el, getNotes, getModel, snapshot, setValidity, setMarks,
 *                        focusFirst, play, toggle, takesChord, reset, destroy }
 *   grade(notes, target, opts) -> boolean
 *   slotValidity(notes, target, opts) -> ("ok"|"error")[]
 *
 * @typedef {{ duration: string, dots?: number, rest?: boolean, tie?: boolean }} Beat
 * @typedef {{ clef?: string, keySignature?: object|null,
 *   columns: Array<Array<object>>, editableCols?: number[],
 *   range?: { minMidi: number, maxMidi: number }, allowAccidentals?: boolean,
 *   resizable?: boolean, onChange?: Function, label?: string,
 *   rhythm?: Beat[], timeSignature?: string, barlines?: number[],
 *   beams?: number[][], tuplets?: number[][], tools?: string[],
 *   durations?: string[], maxDots?: number,
 *   tuplet?: { notes: number, occupied: number }, endBar?: string,
 *   restore?: object|null }} EditorOptions
 * `resizable` lets editable columns gain and lose notes (one to MAX_PER_COLUMN);
 * it defaults to true when exactly one column is editable, i.e. a chord.
 * `rhythm` gives each column a value; without it every column is a crotchet.
 * `keySignature` is a fixed key signature; the keysig tool writes one.
 */
import M from "./music.js";
import N from "./notation.js";
import RM from "./rhythm-model.js";

const MAX_PER_COLUMN = 6;
const MAX_COLUMNS = 24;
const MAX_SYSTEM_COLUMNS = 16;
const MIN_SYSTEM_COLUMNS = 4;
const COLUMN_PX = 48; // on screen, per column
const SYSTEM_HEADER_PX = 150; // clef, key and time signatures
const TOUCH_SNAP_STEPS = 1;
const SVG_NS = "http://www.w3.org/2000/svg";
const VALIDITY_LABEL = { ok: "fits the answer", error: "not in the answer" };
const MARK_DX = 16; // clears a notehead and its stem
const MARK_DY = 4; // centres the glyph on the line or space
const MARK_ABOVE = 14; // a column or gap mark, above the top line
const GAP_BAND_HALF = 7;
const EDIT_BAND_HALF = 12;
const HEAD_HALF = 6;
const DURATION_KEYS = { 8: "breve", 7: "w", 6: "h", 5: "q", 4: "8", 3: "16", 2: "32" };
const DURATION_GLYPH = RM.VALUE_NAME;
const RHYTHM_TOOLS = ["duration", "dot", "rest", "tie", "insert", "barline", "beam", "tuplet"];
const TOOLS = RHYTHM_TOOLS.concat("keysig");
const MAX_SIGNS = 7;
const SIGN_REACH = 6; // steps either side of the middle line a sign may sit
const SHAPE_TOOLS = ["barline", "beam", "tuplet"];

// A staff step lands on the adjacent line/space with the accidental the key
// signature gives it (a natural without one); others are added separately,
// as when writing by hand.
function stepNote(n, dir, keySignature) {
  const next = M.fromDiatonic(M.diatonic(n) + dir);
  return withAccidental(next, M.keyAccidental(keySignature, next.letter));
}

function withAccidental(n, acc) {
  return { letter: n.letter, accidental: Math.max(-2, Math.min(2, acc)), octave: n.octave };
}

function inRange(n, range) {
  if (!range) return true;
  const midi = M.spelledToMidi(n);
  return midi >= range.minMidi && midi <= range.maxMidi;
}

// Every spelling of a sounding pitch (double flat to double sharp), lowest
// letter first: 66 -> E𝄪, F♯, G♭.
function spellingsOf(midi, allowAccidentals) {
  return M.spellingsOf(midi).filter((n) => allowAccidentals || n.accidental === 0);
}

// A played pitch arrives without a spelling. It is written as a natural or
// a sharp, and the learner respells it where the answer needs a flat or a
// double accidental, so spelling stays part of the task.
function plainSpelling(midi, allowAccidentals) {
  const all = spellingsOf(midi, allowAccidentals);
  return all.find((n) => n.accidental === 0) || all.find((n) => n.accidental === 1) || null;
}

function copyNote(n) { return { letter: n.letter, accidental: n.accidental, octave: n.octave }; }
const sameNote = M.sameSpelling;
function sameNotes(a, b) { return a.length === b.length && a.every((n, i) => sameNote(n, b[i])); }
function copyBeat(b) {
  return { duration: b.duration || "q", dots: b.dots || 0, rest: !!b.rest, tie: !!b.tie };
}

// --- Grading (pure; shared by quiz + content authoring) -------------------

// A comparison key for one note under the chosen policy:
//   spelling "exact" -> letter + accidental (+ octave unless ignoreOctave)
//   spelling "pitch" -> sounding pitch, enharmonics equal (mod 12 if ignoreOctave)
function noteKey(n, spelling, ignoreOctave) {
  if (spelling === "pitch") {
    const midi = M.spelledToMidi(n);
    return "p" + (ignoreOctave ? ((midi % 12) + 12) % 12 : midi);
  }
  return "s" + n.letter + n.accidental + (ignoreOctave ? "" : "@" + n.octave);
}

function keyFor(opts) {
  const spelling = (opts && opts.spelling) || "exact";
  const ignoreOctave = !!(opts && opts.ignoreOctave);
  return (n) => noteKey(n, spelling, ignoreOctave);
}

// True when the built notes match the target. Order-insensitive by default (a
// triad is a set of pitches); pass opts.ordered for melodic answers where the
// sequence matters.
function grade(notes, target, opts) {
  if (!Array.isArray(notes) || notes.length !== target.length) return false;
  const key = keyFor(opts);
  if (opts && opts.ordered) return notes.every((n, i) => key(n) === key(target[i]));
  const a = notes.map(key).sort();
  const b = target.map(key).sort();
  return a.every((k, i) => k === b[i]);
}

// Per-note "ok"/"error" aligned to `notes`, for live feedback. With
// opts.ordered a note is ok when it matches the target at its position;
// otherwise when its key appears in the (multiset of) target keys, consuming
// each target slot once so duplicates aren't over-credited.
function slotValidity(notes, target, opts) {
  const key = keyFor(opts);
  if (opts && opts.ordered) return notes.map((n, i) => (target[i] && key(n) === key(target[i]) ? "ok" : "error"));
  const remaining = target.map(key);
  return notes.map((n) => {
    const k = key(n);
    const at = remaining.indexOf(k);
    if (at === -1) return "error";
    remaining.splice(at, 1);
    return "ok";
  });
}

// --- Saved answers --------------------------------------------------------

const isInt = Number.isInteger;
const validNote = (n) => !!n && M.LETTERS.includes(n.letter) && isInt(n.accidental) && Math.abs(n.accidental) <= 2
  && isInt(n.octave) && n.octave >= 0 && n.octave <= 9;
const validBeat = (e) => !!DURATION_GLYPH[e.duration] && isInt(e.dots) && e.dots >= 0 && e.dots <= 2
  && typeof e.rest === "boolean" && typeof e.tie === "boolean";
const validRanges = (list, n, width) => Array.isArray(list) && list.every((r) => Array.isArray(r) && r.length >= 2
  && r.length <= width && r.every(isInt) && r[0] >= 0 && r[0] <= r[1] && r[1] < n);

// A saved answer (see snapshot()) the editor seeded with `columns` and
// `editable` can take up: well formed, and keeping the seed's fixed notes in
// order. A saved copy may be stale or corrupt, so anything else is refused
// and the editor starts from its seed.
function restorable(state, columns, editable, rhythmic) {
  if (!state || !Array.isArray(state.events) || !Array.isArray(state.editable)) return null;
  const { events } = state;
  const n = events.length;
  if (!n || n > Math.max(MAX_COLUMNS, columns.length) || state.editable.length !== n) return null;
  if (!rhythmic && n !== columns.length) return null;
  const wellFormed = events.every((e) => e && Array.isArray(e.notes) && e.notes.length >= 1
    && e.notes.length <= MAX_PER_COLUMN && e.notes.every(validNote) && validBeat(e))
    && state.editable.every((x) => typeof x === "boolean")
    && Array.isArray(state.barlines) && state.barlines.every((i) => isInt(i) && i >= 0 && i < n)
    && validRanges(state.beams, n, 2) && validRanges(state.tuplets, n, 3)
    && Array.isArray(state.signature) && state.signature.every(validNote);
  if (!wellFormed) return null;
  const fixed = (cols, flags) => cols.filter((_, i) => !flags[i]);
  const seedFixed = fixed(columns, editable);
  const savedFixed = fixed(events.map((e) => e.notes), state.editable);
  const same = seedFixed.length === savedFixed.length && seedFixed.every((col, i) => sameNotes(col, savedFixed[i]));
  return same ? state : null;
}

// --- The editor -----------------------------------------------------------

// Matches the coarse-pointer rules in styles.css.
function prefersTouch() {
  const mq = globalThis.matchMedia;
  return typeof mq === "function" && mq("(pointer: coarse)").matches;
}

function create(options) {
  const opts = options || {};
  const clef = opts.clef || "treble";
  const keySignature = opts.keySignature || null;
  const range = opts.range || null;
  const allowAccidentals = opts.allowAccidentals !== false;
  const onChange = typeof opts.onChange === "function" ? opts.onChange : null;
  const tools = new Set((opts.tools || []).filter((t) => TOOLS.includes(t)));
  const rhythmic = !!opts.rhythm || RHYTHM_TOOLS.some((t) => tools.has(t));
  const shapes = SHAPE_TOOLS.some((t) => tools.has(t));
  const durations = (opts.durations || ["w", "h", "q", "8", "16"]).filter((d) => DURATION_GLYPH[d]);
  const maxDots = opts.maxDots === undefined ? 1 : opts.maxDots;
  const tupletShape = opts.tuplet || { notes: 3, occupied: 2 };
  const timeSignature = opts.timeSignature || null;

  const seedColumns = (opts.columns || []).map((col) => col.map(copyNote));
  const seedEditable = opts.editableCols ? new Set(opts.editableCols) : null;
  const seedFlags = seedColumns.map((_, i) => (seedEditable ? seedEditable.has(i) : true));
  const editableCount = seedFlags.filter(Boolean).length;
  const resizable = !rhythmic && (opts.resizable !== undefined ? !!opts.resizable : editableCount === 1);

  let columns, editable, rhythm, barlines, joins, tuplets, signature;
  load(restorable(opts.restore, seedColumns, seedFlags, rhythmic));

  let active = null;
  let validity = null; // last flat "ok"/"error" array, re-applied after re-render
  let marks = null; // last { columns, boundaries }, re-applied after re-render
  let drawn = []; // one { first, last, layout } per system, columns first..last
  let wrapAt = 0;
  let focusWhenDrawn = false;
  let coarsePointer = prefersTouch();
  let locked = false;

  const el = document.createElement("div");
  el.className = "staff-editor";

  const help = document.createElement("p");
  help.className = "staff-editor-help muted";
  help.textContent = helpText();
  el.appendChild(help);

  const stage = document.createElement("div");
  stage.className = "staff-editor-stage staff-wrap";
  const surface = document.createElement("div");
  surface.className = "staff";
  surface.setAttribute("role", "group");
  surface.setAttribute("aria-label", opts.label || "Staff editor");
  stage.appendChild(surface);
  el.appendChild(stage);

  const controls = document.createElement("div");
  controls.className = "staff-editor-controls";
  el.appendChild(controls);

  const status = document.createElement("p");
  status.className = "sr-only";
  status.setAttribute("aria-live", "polite");
  el.appendChild(status);

  // Sets the answer to a saved one, or to the seed when given null.
  function load(state) {
    const from = state ? Object.assign({ rhythm: state.events }, state) : opts;
    columns = (state ? state.events.map((e) => e.notes) : seedColumns).map((col) => col.map(copyNote));
    editable = (state ? state.editable : seedFlags).slice();
    rhythm = rhythmic ? columns.map((_, i) => copyBeat((from.rhythm || [])[i] || {})) : null;
    barlines = new Set(from.barlines || []);
    joins = RM.joinSet(from.beams);
    tuplets = (from.tuplets || []).map((t) => [t[0], t[1], t[2] || 2]);
    signature = state && tools.has("keysig") ? state.signature.slice(0, MAX_SIGNS).map(copyNote) : [];
  }

  function helpText() {
    const say = (keys, taps) => (coarsePointer ? taps : keys);
    const parts = [];
    if (editableCount > 0) {
      parts.push(say(
        "Use ↑ ↓ to change pitch, ← → to move between notes"
          + (allowAccidentals ? ", Shift+↑ ↓ for sharps & flats, R to respell (F♯ as G♭)" : ""),
        "Tap a note to select it. ▲ ▼ change its pitch, ◀ ▶ move between notes"
          + (allowAccidentals ? ", ♯ ♮ ♭ set the accidental and ⇄ respells it (F♯ as G♭)" : "")));
    } else if (columns.length > 1) {
      parts.push(say("Use ← → to move between notes", "Tap a note to select it, or use ◀ ▶ to move between notes"));
    }
    if (resizable) {
      parts.push(say("Click a line or space to add a note; Delete removes the selected one",
        "Tap a line or space to add a note; ✕ removes the selected one"));
    } else if (editableCount > 0 && !rhythmic) {
      parts.push(say("Click a line or space to move the selected note there",
        "Tap a line or space to move the selected note there"));
    }
    const n = tupletShape.notes;
    const durationKeys = Object.keys(DURATION_KEYS).filter((k) => durations.includes(DURATION_KEYS[k]))
      .sort((x, y) => Number(y) - Number(x)).map((k) => `${k} ${DURATION_GLYPH[DURATION_KEYS[k]]}`).join(", ");
    const toolHelp = {
      duration: ["Keys " + durationKeys + " set the value", "The note-value buttons set its length"],
      dot: [". adds a dot", "• adds a dot"],
      rest: ["0 swaps note and rest", "Rest swaps note and rest"],
      tie: ["T ties to the next note", "⁀ ties it to the next note"],
      insert: ["I adds a note after this one, Delete removes it", "+ adds a note after it and ✕ removes it"],
      barline: ["B adds or removes a bar line after the selected note", "Tap | to add or remove a bar line after the selected note"],
      beam: ["G beams the selected note to the next, or splits them", "Beam joins the selected note to the next, or splits them"],
      tuplet: [`U marks ${n} notes from here as a ${tupletName()}`, `The ${n} button marks ${n} notes from the selected one as a ${tupletName()}`],
      keysig: ["# adds a sharp and b a flat to the key signature; ↑ ↓ move the selected sign, ← → move between signs, Shift+← → move it earlier or later, Delete removes it",
        "♯ and ♭ add a sign to the key signature; tap a sign to select it, ▲ ▼ move it up or down, ⇠ ⇢ move it earlier or later and ✕ removes it"],
    };
    TOOLS.filter((t) => tools.has(t)).forEach((t) => parts.push(say(toolHelp[t][0], toolHelp[t][1])));
    return parts.join(". ") + ".";
  }

  function tupletName() { return tupletShape.notes === 2 ? "duplet" : tupletShape.notes === 3 ? "triplet" : "tuplet"; }

  function ctlBtn(glyph, aria, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "staff-editor-btn";
    b.textContent = glyph;
    b.setAttribute("aria-label", aria);
    b.addEventListener("click", () => { fn(); });
    return b;
  }
  const ACC_CHAR = { sharp: "♯", natural: "♮", flat: "♭" };
  function glyphBtn(sign, fallback, aria, fn) {
    const b = ctlBtn("", aria, fn);
    b.innerHTML = N.glyph(sign, { fallback });
    return b;
  }
  controls.appendChild(ctlBtn("◀", "Previous note", () => moveActive(-1)));
  controls.appendChild(ctlBtn("▶", "Next note", () => moveActive(1)));
  if (editableCount > 0) {
    controls.appendChild(ctlBtn("▲", "Raise pitch a step", () => nudgeActive(1)));
    controls.appendChild(ctlBtn("▼", "Lower pitch a step", () => nudgeActive(-1)));
    if (allowAccidentals) {
      ["sharp", "natural", "flat"].forEach((sign) => {
        const aria = { sharp: "Sharpen", natural: "Natural", flat: "Flatten" }[sign];
        const fn = sign === "natural" ? () => naturalActive() : () => accidentalActive(sign === "sharp" ? 1 : -1);
        controls.appendChild(glyphBtn(sign, ACC_CHAR[sign], aria, fn));
      });
      controls.appendChild(ctlBtn("⇄", "Respell: same pitch, another letter name", () => respellActive()));
    }
  }
  if (resizable) {
    controls.appendChild(ctlBtn("+", "Add a note", () => addToActiveColumn()));
    controls.appendChild(ctlBtn("✕", "Remove note", () => removeActive()));
  }
  if (tools.has("duration")) {
    durations.forEach((d) => controls.appendChild(
      glyphBtn(DURATION_GLYPH[d], DURATION_GLYPH[d], "Make it a " + DURATION_GLYPH[d], () => setDuration(d))));
  }
  if (tools.has("dot")) controls.appendChild(ctlBtn("•", "Add or remove a dot", () => cycleDots()));
  if (tools.has("rest")) controls.appendChild(ctlBtn("Rest", "Swap between note and rest", () => toggleRest()));
  if (tools.has("tie")) controls.appendChild(ctlBtn("⁀", "Tie to the next note", () => toggleTie()));
  if (tools.has("insert")) {
    controls.appendChild(ctlBtn("+", "Add a note after this one", () => insertAfter()));
    controls.appendChild(ctlBtn("✕", "Remove this note", () => removeColumn()));
  }
  if (tools.has("barline")) controls.appendChild(ctlBtn("|", "Add or remove a bar line after this note", () => toggleBarline()));
  if (tools.has("beam")) controls.appendChild(ctlBtn("Beam", "Beam to the next note, or split the beam", () => toggleBeam()));
  if (tools.has("keysig")) {
    controls.appendChild(ctlBtn("▲", "Move the sign up a step", () => nudgeActive(1)));
    controls.appendChild(ctlBtn("▼", "Move the sign down a step", () => nudgeActive(-1)));
    controls.appendChild(ctlBtn("⇠", "Move the sign earlier in the key signature", () => shiftSign(-1)));
    controls.appendChild(ctlBtn("⇢", "Move the sign later in the key signature", () => shiftSign(1)));
    controls.appendChild(glyphBtn("sharp", "♯", "Add a sharp to the key signature", () => addSign(1)));
    controls.appendChild(glyphBtn("flat", "♭", "Add a flat to the key signature", () => addSign(-1)));
    controls.appendChild(ctlBtn("✕", "Remove the selected sign", () => removeSign()));
  }
  if (tools.has("tuplet")) {
    controls.appendChild(ctlBtn(String(tupletShape.notes), `Mark ${tupletShape.notes} notes as a ${tupletName()}, or remove it`, () => toggleTuplet()));
  }

  stage.addEventListener("keydown", onKeydown);
  stage.addEventListener("click", onClick);
  stage.addEventListener("pointerdown", onPointerDown);
  stage.addEventListener("focusin", onFocusin);
  const resize = typeof globalThis.ResizeObserver === "function"
    ? new globalThis.ResizeObserver(() => { if (drawn.length && systemColumns() !== wrapAt) render(); }) : null;
  if (resize) resize.observe(stage);

  function onPointerDown(e) {
    const coarse = e.pointerType === "touch" || e.pointerType === "pen";
    if (coarse === coarsePointer) return;
    coarsePointer = coarse;
    help.textContent = helpText();
  }

  function isRest(ci) { return !!(rhythm && rhythm[ci].rest); }
  function selectable(ci) { return editable[ci] || shapes; }

  // Column-major order shared by getNotes / setValidity, so a flat validity
  // array lines up with the notes read back. A rest shows one slot.
  function flatSlots() {
    const out = [];
    columns.forEach((col, ci) => {
      if (isRest(ci)) out.push({ col: ci, note: 0 });
      else col.forEach((_, ni) => out.push({ col: ci, note: ni }));
    });
    return out;
  }
  function selectableSlots() { return flatSlots().filter((s) => selectable(s.col)); }
  // Every focusable slot in reading order: key-signature signs, then notes.
  function navSlots() { return signature.map((_, i) => ({ sign: i })).concat(selectableSlots()); }
  function sameSlot(a, b) {
    if (!a || !b) return false;
    return a.sign !== undefined ? a.sign === b.sign : a.col === b.col && a.note === b.note;
  }
  function isSign(slot) { return !!slot && slot.sign !== undefined; }

  normalize();
  active = navSlots()[0] || null;
  if (tools.has("keysig")) surface.setAttribute("tabindex", "0");
  if (N.isReady()) render();
  else N.load().then(render, () => { surface.textContent = opts.label || ""; });

  function activeIndex() {
    if (!active) return -1;
    return navSlots().findIndex((s) => sameSlot(s, active));
  }

  function slotOf(el) {
    const node = el && el.closest && el.closest(".note-slot");
    if (!node || node.classList.contains("fixed")) return null;
    return node.dataset.sign !== undefined ? { sign: +node.dataset.sign } : { col: +node.dataset.col, note: +node.dataset.note };
  }

  // Tabbing to a slot selects it, so the control buttons act on what has focus.
  function onFocusin(e) {
    const slot = slotOf(e.target);
    if (!slot || sameSlot(slot, active)) return;
    active = slot;
    surface.querySelectorAll(".note-slot.active").forEach((n) => n.classList.remove("active"));
    e.target.closest(".note-slot").classList.add("active");
  }

  function onKeydown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || locked) return;
    const k = e.key;
    const slot = slotOf(e.target);
    if (slot) active = slot;
    if (tools.has("keysig") && (k === "#" || (k === "b" && !tools.has("barline")))) {
      e.preventDefault();
      addSign(k === "#" ? 1 : -1);
      return;
    }
    if (!slot) return;
    const lower = k.length === 1 ? k.toLowerCase() : k;
    let handled = true;
    if (isSign(active) && (k === "Delete" || k === "Backspace")) removeSign();
    else if (isSign(active) && !k.startsWith("Arrow")) handled = false;
    else if (k === "ArrowUp" || k === "ArrowDown") {
      const dir = k === "ArrowUp" ? 1 : -1;
      if (e.shiftKey && noteActive()) accidentalActive(dir); else nudgeActive(dir);
    } else if (k === "ArrowLeft" || k === "ArrowRight") {
      const dir = k === "ArrowLeft" ? -1 : 1;
      if (e.shiftKey && isSign(active)) shiftSign(dir); else moveActive(dir);
    }
    else if (lower === "r" && allowAccidentals) respellActive();
    else if ((k === "Delete" || k === "Backspace") && resizable) removeActive();
    else if ((k === "Delete" || k === "Backspace") && tools.has("insert")) removeColumn();
    else if (tools.has("duration") && DURATION_KEYS[k] && durations.includes(DURATION_KEYS[k])) setDuration(DURATION_KEYS[k]);
    else if (k === "." && tools.has("dot")) cycleDots();
    else if (k === "0" && tools.has("rest")) toggleRest();
    else if (lower === "t" && tools.has("tie")) toggleTie();
    else if ((lower === "i" || k === "Insert") && tools.has("insert")) insertAfter();
    else if (lower === "b" && tools.has("barline")) toggleBarline();
    else if (lower === "g" && tools.has("beam")) toggleBeam();
    else if (lower === "u" && tools.has("tuplet")) toggleTuplet();
    else handled = false;
    if (handled) e.preventDefault();
  }

  // Maps a click to a staff position: the nearest selectable column, and the
  // diatonic step under the pointer.
  function onClick(e) {
    if (!drawn.length || locked) return;
    const boxes = drawn.map((sys) => sys.layout.svg.getBoundingClientRect());
    const off = (b) => (e.clientY < b.top ? b.top - e.clientY : Math.max(0, e.clientY - b.top - b.height));
    const at = boxes.reduce((best, b, i) => (off(b) < off(boxes[best]) ? i : best), 0);
    const { first, layout } = drawn[at];
    const box = boxes[at];
    if (!box.width || !box.height) return;
    const x = (e.clientX - box.left) * (layout.width / box.width);
    const y = (e.clientY - box.top) * (layout.height / box.height);
    if (at === 0 && signature.length && (!columns.length || x < layout.columnX[0] - 8)) {
      const near = layout.signX.reduce((b, sx, i) => (Math.abs(sx - x) < Math.abs(layout.signX[b] - x) ? i : b), 0);
      active = { sign: near };
      focusActive();
      return;
    }
    let col = -1, best = Infinity;
    layout.columnX.forEach((cx, k) => {
      if (selectable(first + k) && Math.abs(cx - x) < best) { best = Math.abs(cx - x); col = first + k; }
    });
    if (col === -1) return;
    if (isRest(col) || rhythmic) {
      active = { col, note: 0 };
      focusActive();
      return;
    }
    const d = layout.diatonicAt(y);
    const gap = (i) => Math.abs(M.diatonic(columns[col][i]) - d);
    const nearest = columns[col].reduce((b, _, i) => (gap(i) < gap(b) ? i : b), 0);
    const offNote = gap(nearest) > (coarsePointer ? TOUCH_SNAP_STEPS : 0);
    if (resizable && offNote) {
      addNote(col, M.fromDiatonic(d));
      return;
    }
    active = { col, note: nearest };
    focusActive();
    if (offNote) setActiveNote(stepNote(M.fromDiatonic(d), 0, keySignature));
  }

  function changed() {
    validity = null; // marks describe the answer that was checked, not this edit
    marks = null;
    normalize();
    render();
    focusActive();
    if (onChange) onChange(getNotes());
  }

  function moveActive(dir) {
    const slots = navSlots();
    if (!slots.length) return;
    let i = activeIndex();
    i = i === -1 ? 0 : Math.max(0, Math.min(slots.length - 1, i + dir));
    active = slots[i];
    focusActive();
  }

  function occupied(col, d, exceptIndex) {
    return columns[col].some((n, i) => i !== exceptIndex && M.diatonic(n) === d);
  }

  function editableActive() { return active && !isSign(active) && editable[active.col] && !locked; }

  function setActiveNote(next) {
    if (!editableActive() || next == null || isRest(active.col)) return;
    if (sameNote(next, columns[active.col][active.note]) || !inRange(next, range)) return;
    if (occupied(active.col, M.diatonic(next), active.note)) return;
    columns[active.col][active.note] = next;
    changed();
  }

  function nudgeActive(dir) {
    if (!active) { moveActive(0); if (!active) return; }
    if (isSign(active)) { moveSign(dir); return; }
    let next = columns[active.col][active.note];
    do next = stepNote(next, dir, keySignature);
    while (occupied(active.col, M.diatonic(next), active.note));
    setActiveNote(next);
  }

  function noteActive() { return allowAccidentals && !!active && !isSign(active); }

  function accidentalActive(delta) {
    if (!noteActive()) return;
    const n = columns[active.col][active.note];
    setActiveNote(withAccidental(n, n.accidental + delta));
  }

  function naturalActive() {
    if (!noteActive()) return;
    setActiveNote(withAccidental(columns[active.col][active.note], 0));
  }

  function respellActive() {
    if (!noteActive()) return;
    const n = columns[active.col][active.note];
    const options = spellingsOf(M.spelledToMidi(n), true)
      .filter((s) => sameNote(s, n) || !occupied(active.col, M.diatonic(s), active.note));
    const next = options[(options.findIndex((s) => sameNote(s, n)) + 1) % options.length];
    setActiveNote(next);
  }

  // --- Rhythm tools ---------------------------------------------------------

  function setDuration(d) {
    if (!editableActive()) return;
    const beat = rhythm[active.col];
    if (beat.duration === d) return;
    beat.duration = d;
    changed();
  }

  function cycleDots() {
    if (!editableActive()) return;
    const beat = rhythm[active.col];
    beat.dots = ((beat.dots || 0) + 1) % (maxDots + 1);
    changed();
  }

  function toggleRest() {
    if (!editableActive()) return;
    rhythm[active.col].rest = !rhythm[active.col].rest;
    active = { col: active.col, note: 0 };
    changed();
  }

  function toggleTie() {
    if (!editableActive()) return;
    const c = active.col;
    const beat = rhythm[c];
    if (beat.tie) { beat.tie = false; changed(); return; }
    if (c + 1 >= columns.length || beat.rest || rhythm[c + 1].rest) return;
    if (!sameNotes(columns[c], columns[c + 1])) {
      if (!editable[c + 1]) return;
      columns[c + 1] = columns[c].map(copyNote);
    }
    beat.tie = true;
    changed();
  }

  // Shifts every index-keyed mark after `at` by `by` (+1 insert, -1 delete).
  function shiftAfter(at, by) {
    const move = (set) => {
      const next = [...set].map((i) => (i > at ? i + by : i)).filter((i) => i >= 0);
      set.clear();
      next.forEach((i) => set.add(i));
    };
    move(barlines);
    move(joins);
    tuplets = tuplets.map(([a, b, o]) => [a > at ? a + by : a, b > at ? b + by : b, o]);
  }

  function insertAfter() {
    if (!editableActive() || columns.length >= MAX_COLUMNS) return;
    const c = active.col;
    shiftAfter(c, 1);
    if (joins.has(c)) joins.add(c + 1);
    if (barlines.has(c)) { barlines.delete(c); barlines.add(c + 1); }
    columns.splice(c + 1, 0, columns[c].map(copyNote));
    rhythm.splice(c + 1, 0, Object.assign(copyBeat(rhythm[c]), { tie: false }));
    editable.splice(c + 1, 0, true);
    tuplets = tuplets.filter(([a, b]) => !(a <= c && b > c));
    active = { col: c + 1, note: 0 };
    changed();
  }

  function removeColumn() {
    if (!editableActive() || editable.filter(Boolean).length <= 1) return;
    const c = active.col;
    tuplets = tuplets.filter(([a, b]) => c < a || c > b);
    const barAfter = barlines.delete(c);
    joins.delete(c);
    joins.delete(c - 1);
    if (c > 0) rhythm[c - 1].tie = false;
    columns.splice(c, 1);
    rhythm.splice(c, 1);
    editable.splice(c, 1);
    shiftAfter(c, -1);
    if (barAfter && c > 0) barlines.add(c - 1);
    const slots = selectableSlots();
    active = slots.find((s) => s.col === Math.min(c, columns.length - 1)) || slots[slots.length - 1] || null;
    changed();
  }

  function toggleBarline() {
    if (!active || locked || active.col >= columns.length - 1) return;
    if (barlines.has(active.col)) barlines.delete(active.col); else barlines.add(active.col);
    changed();
  }

  function canBeam(c) {
    return c + 1 < columns.length && RM.beamable(rhythm[c]) && RM.beamable(rhythm[c + 1]);
  }

  function toggleBeam() {
    if (!active || locked) return;
    const c = active.col;
    if (joins.has(c)) joins.delete(c);
    else if (canBeam(c)) joins.add(c);
    else return;
    changed();
  }

  function toggleTuplet() {
    if (!active || locked) return;
    const c = active.col;
    const at = tuplets.findIndex(([a, b]) => c >= a && c <= b);
    if (at !== -1) { tuplets.splice(at, 1); changed(); return; }
    const last = c + tupletShape.notes - 1;
    if (last >= columns.length) return;
    const first = rhythm[c];
    for (let i = c; i <= last; i++) {
      if (rhythm[i].duration !== first.duration || rhythm[i].dots !== first.dots) return;
      if (tuplets.some(([a, b]) => i >= a && i <= b)) return;
    }
    tuplets.push([c, last, tupletShape.occupied]);
    tuplets.sort((a, b) => a[0] - b[0]);
    changed();
  }

  // --- Key signature --------------------------------------------------------

  // A new sign starts on the middle line, so where it goes is the learner's call.
  function addSign(acc) {
    if (locked || signature.length >= MAX_SIGNS) return;
    const at = isSign(active) ? active.sign + 1 : signature.length;
    signature.splice(at, 0, withAccidental(M.fromDiatonic(N.middleLine(clef)), acc));
    active = { sign: at };
    changed();
  }

  function shiftSign(dir) {
    if (locked || !isSign(active)) return;
    const from = active.sign, to = from + dir;
    if (to < 0 || to >= signature.length) return;
    [signature[from], signature[to]] = [signature[to], signature[from]];
    active = { sign: to };
    changed();
  }

  function moveSign(dir) {
    if (locked) return;
    const sign = signature[active.sign];
    const d = M.diatonic(sign) + dir;
    if (Math.abs(d - N.middleLine(clef)) > SIGN_REACH) return;
    signature[active.sign] = withAccidental(M.fromDiatonic(d), sign.accidental);
    changed();
  }

  function removeSign() {
    if (locked || !isSign(active)) return;
    signature.splice(active.sign, 1);
    const slots = navSlots();
    active = slots[Math.min(active.sign, signature.length - 1)] || slots[0] || null;
    changed();
    if (!active) surface.focus();
  }

  // Drops beams, ties, bar lines and tuplets that no longer fit the notes.
  function normalize() {
    if (!rhythm) return;
    [...joins].forEach((i) => { if (!canBeam(i)) joins.delete(i); });
    [...barlines].forEach((i) => { if (i < 0 || i >= columns.length - 1) barlines.delete(i); });
    rhythm.forEach((beat, i) => {
      if (!beat.tie) return;
      const next = rhythm[i + 1];
      if (!next || beat.rest || next.rest || !sameNotes(columns[i], columns[i + 1])) beat.tie = false;
    });
    tuplets = tuplets.filter(([a, b]) => a >= 0 && b < columns.length
      && rhythm.slice(a, b + 1).every((r) => r.duration === rhythm[a].duration && r.dots === rhythm[a].dots));
  }

  // --- Piano input ---------------------------------------------------------

  // Moves a played pitch by octaves into the editor's range.
  function fitRange(midi) {
    if (!range) return midi;
    let m = midi;
    while (m > range.maxMidi) m -= 12;
    while (m < range.minMidi) m += 12;
    return m <= range.maxMidi ? m : null;
  }

  // Keeps the spelling of a note already in the column at that pitch, so a
  // respelt note survives being played again.
  function spellPlayed(midi, existing, taken) {
    const same = existing.find((n) => M.spelledToMidi(n) === midi && !taken.has(M.diatonic(n)));
    if (same) return copyNote(same);
    const plain = plainSpelling(midi, allowAccidentals);
    if (plain && !taken.has(M.diatonic(plain))) return plain;
    return spellingsOf(midi, allowAccidentals)
      .sort((a, b) => Math.abs(a.accidental) - Math.abs(b.accidental))
      .find((s) => !taken.has(M.diatonic(s))) || null;
  }

  function editableSlots() { return flatSlots().filter((s) => editable[s.col]); }

  function play(midis) {
    if (locked) return;
    const pitches = [...new Set(midis.map(fitRange).filter((m) => m !== null))].sort((a, b) => a - b);
    if (!pitches.length) return;
    if (resizable) {
      const col = active ? active.col : editable.indexOf(true);
      const taken = new Set();
      const notes = [];
      pitches.slice(0, MAX_PER_COLUMN).forEach((m) => {
        const n = spellPlayed(m, columns[col], taken);
        if (!n) return;
        taken.add(M.diatonic(n));
        notes.push(n);
      });
      if (!notes.length) return;
      columns[col] = notes;
      active = { col, note: notes.length - 1 };
      changed();
      return;
    }
    pitches.forEach((m) => {
      if (!active || !editable[active.col]) active = editableSlots()[0] || null;
      if (!active) return;
      const others = new Set(columns[active.col].filter((_, i) => i !== active.note).map(M.diatonic));
      const n = spellPlayed(m, [columns[active.col][active.note]], others);
      if (!n) return;
      columns[active.col][active.note] = n;
      if (rhythm) rhythm[active.col].rest = false;
      const slots = editableSlots();
      const i = slots.findIndex((s) => s.col === active.col && s.note === active.note);
      if (i < slots.length - 1) active = slots[i + 1];
    });
    changed();
  }

  // Adds a played pitch to a chord column, or removes it if already there.
  function toggle(midi) {
    if (locked) return;
    if (!resizable) { play([midi]); return; }
    const m = fitRange(midi);
    if (m === null) return;
    const col = active ? active.col : editable.indexOf(true);
    const at = columns[col].findIndex((n) => M.spelledToMidi(n) === m);
    if (at !== -1) {
      if (columns[col].length <= 1) return;
      columns[col].splice(at, 1);
      active = { col, note: Math.min(at, columns[col].length - 1) };
      changed();
      return;
    }
    const n = spellPlayed(m, [], new Set(columns[col].map(M.diatonic)));
    if (n) addNote(col, n);
  }

  function addNote(col, n) {
    if (!resizable || !editable[col] || columns[col].length >= MAX_PER_COLUMN) return;
    if (!inRange(n, range) || occupied(col, M.diatonic(n), -1)) return;
    columns[col].push(n);
    active = { col, note: columns[col].length - 1 };
    changed();
  }

  // Adds a 3rd above the column's highest note, or below its lowest when
  // that would leave the range.
  function addToActiveColumn() {
    const col = active ? active.col : editable.indexOf(true);
    if (col === -1 || !columns[col]) return;
    const steps = columns[col].map(M.diatonic);
    const up = M.fromDiatonic(Math.max(...steps) + 2);
    const down = M.fromDiatonic(Math.min(...steps) - 2);
    addNote(col, inRange(up, range) ? up : down);
  }

  function removeActive() {
    if (!resizable || !active || columns[active.col].length <= 1) return;
    columns[active.col].splice(active.note, 1);
    active = { col: active.col, note: Math.min(active.note, columns[active.col].length - 1) };
    changed();
  }

  // --- Drawing -------------------------------------------------------------

  /** @param {Iterable<number>} [gaps] */
  function beamRanges(gaps = joins) {
    const out = [];
    [...gaps].sort((a, b) => a - b).forEach((i) => {
      const last = out[out.length - 1];
      if (last && last[1] === i) last[1] = i + 1; else out.push([i, i + 1]);
    });
    return out;
  }

  // A beam never crosses a bar line, so a bar line placed inside a beamed
  // group is drawn with the beam broken there. Where the learner writes the
  // beams, they are drawn as written, mistakes included.
  function beamsWithinBars() {
    return tools.has("beam") ? beamRanges() : beamRanges([...joins].filter((i) => !barlines.has(i)));
  }

  function staffSpec() {
    const spec = { clef, keySignature, accidentals: rhythmic ? "bar" : "all" };
    if (tools.has("keysig")) Object.assign(spec, { signature: signature.map(copyNote), signatureRoom: MAX_SIGNS });
    if (!rhythmic) return Object.assign(spec, { notes: columns });
    spec.notes = columns.map((col, i) => {
      const r = rhythm[i];
      const head = Object.assign(copyNote(col[0]), { duration: r.duration, dots: r.dots, rest: r.rest, tieToNext: r.tie });
      return r.rest ? [head] : [head].concat(col.slice(1).map(copyNote));
    });
    if (timeSignature) spec.timeSignature = timeSignature;
    spec.barlines = [...barlines].sort((a, b) => a - b);
    spec.beams = beamsWithinBars();
    spec.tuplets = tuplets.map((t) => t.slice());
    if (opts.endBar) spec.endBar = opts.endBar;
    return spec;
  }

  // Columns a system holds at the stage's width, so a long melody wraps at
  // a size that stays readable and leaves a finger's width between notes.
  function systemColumns() {
    const width = stage.clientWidth;
    if (!width) return MAX_SYSTEM_COLUMNS;
    const fit = Math.floor((width - SYSTEM_HEADER_PX) / COLUMN_PX);
    return Math.max(MIN_SYSTEM_COLUMNS, Math.min(MAX_SYSTEM_COLUMNS, fit));
  }

  function systemOf(ci) { return drawn.find((sys) => ci <= sys.last); }
  function headAt(ci, ni) {
    const sys = systemOf(ci);
    const col = sys && sys.layout.heads[ci - sys.first];
    return (col && col[ni]) || null;
  }
  function xOf(ci) { const sys = systemOf(ci); return sys.layout.columnX[ci - sys.first]; }

  function render() {
    if (!N.isReady()) return;
    wrapAt = systemColumns();
    const parts = N.wrap(Object.assign(staffSpec(), range && { reach: range }), wrapAt);
    surface.innerHTML = "";
    drawn = parts.map((part) => {
      const host = document.createElement("div");
      host.className = "staff-system";
      surface.appendChild(host);
      const layout = N.render(host, part.spec);
      layout.svg.removeAttribute("aria-hidden");
      return { first: part.first, last: part.last, layout };
    });
    const signs = drawn[0].layout;
    flatSlots().forEach(({ col: ci, note: ni }) => {
      const head = headAt(ci, ni);
      if (!head) return;
      head.classList.add("note-slot");
      head.dataset.col = String(ci);
      head.dataset.note = String(ni);
      if (selectable(ci) && !locked) {
        head.setAttribute("tabindex", "0");
        head.setAttribute("role", "button");
      } else {
        head.classList.add("fixed");
        head.setAttribute("tabindex", "-1");
      }
      head.setAttribute("aria-label", slotLabel(ci, ni));
      if (active && active.col === ci && active.note === ni) head.classList.add("active");
    });
    signs.signHeads.forEach((g, i) => {
      g.classList.add("note-slot", "key-sign-slot");
      g.dataset.sign = String(i);
      g.setAttribute("tabindex", locked ? "-1" : "0");
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", signLabel(i));
      if (sameSlot(active, { sign: i })) g.classList.add("active");
    });
    if (!locked && editable.includes(true) && editable.includes(false)) markEditable();
    if (validity) applyValidity(validity);
    if (marks) applyMarks();
    if (focusWhenDrawn) { focusWhenDrawn = false; focusActive(); }
  }

  function noteName(n) { return M.spokenAccidentals(N.noteName(n)); }

  function slotName(ci, ni) {
    if (!rhythm) return noteName(columns[ci][ni]);
    const r = rhythm[ci];
    if (r.rest) return RM.valueName(r);
    const parts = [noteName(columns[ci][ni])];
    if (ni === 0) {
      parts.push(RM.valueName(r));
      if (r.tie) parts.push("tied to the next");
      if (joins.has(ci)) parts.push("beamed to the next");
      if (tuplets.some(([a, b]) => ci >= a && ci <= b)) parts.push("in a " + tupletName());
      if (barlines.has(ci)) parts.push("then a bar line");
    }
    return parts.join(", ");
  }

  function slotLabel(ci, ni, mark) {
    const extra = [];
    if (!selectable(ci)) extra.push("fixed");
    if (VALIDITY_LABEL[mark]) extra.push(VALIDITY_LABEL[mark]);
    if (marks && ni === 0) {
      if (marks.columns[ci]) extra.push(marks.columns[ci]);
      if (marks.boundaries[ci]) extra.push("after it, " + marks.boundaries[ci]);
    }
    const name = slotName(ci, ni);
    return extra.length ? `${name} (${extra.join(", ")})` : name;
  }

  function signLabel(i) {
    const n = signature[i];
    const text = `Sign ${i + 1}: ${M.ACCIDENTAL_WORD[n.accidental]} on ${n.letter}${n.octave}`;
    return marks && marks.signs && marks.signs[i] ? `${text} (${marks.signs[i]})` : text;
  }

  /** @returns {HTMLElement | null} */
  function slotEl(s) {
    if (isSign(s)) return /** @type {HTMLElement | null} */ (surface.querySelector(`.note-slot[data-sign="${s.sign}"]`));
    return /** @type {HTMLElement | null} */ (surface.querySelector(`.note-slot[data-col="${s.col}"][data-note="${s.note}"]`));
  }

  function focusActive() {
    if (!active) return;
    if (!drawn.length) { focusWhenDrawn = true; return; }
    surface.querySelectorAll(".note-slot.active").forEach((n) => n.classList.remove("active"));
    const node = slotEl(active);
    if (node) {
      node.classList.add("active");
      try { node.focus(); } catch { /* detached */ }
    }
  }

  function markText(x, y, cls) {
    const t = document.createElementNS(SVG_NS, "text");
    t.setAttribute("x", String(x));
    t.setAttribute("y", String(y));
    t.setAttribute("class", cls);
    t.textContent = "✗";
    return t;
  }

  // A tinted strip down the staff, wide enough to see at a glance.
  function band(sysLayout, cx, half, cls) {
    const top = sysLayout.topY - 4;
    const bottom = sysLayout.yForDiatonic(N.topLine(clef) - 8) + 4;
    const r = document.createElementNS(SVG_NS, "rect");
    r.setAttribute("x", String(cx - half));
    r.setAttribute("y", String(top));
    r.setAttribute("width", String(2 * half));
    r.setAttribute("height", String(bottom - top));
    r.setAttribute("rx", "3");
    r.setAttribute("class", cls);
    return r;
  }

  // When only some notes may change, a greyer notehead is too faint a cue:
  // the editable ones sit on a band and the others fade, stems and all.
  function markEditable() {
    drawn.forEach((sys) => {
      for (let ci = sys.first; ci <= sys.last; ci++) {
        if (editable[ci]) {
          const r = band(sys.layout, xOf(ci) + HEAD_HALF, EDIT_BAND_HALF, "edit-band");
          r.setAttribute("aria-hidden", "true");
          sys.layout.svg.insertBefore(r, sys.layout.svg.firstChild);
        } else {
          const note = headAt(ci, 0) && headAt(ci, 0).closest(".vf-stavenote");
          if (note) note.classList.add("fixed-note");
        }
      }
    });
  }

  // Colour alone can't carry right/wrong: a wrong note is also marked ✗
  // beside its head and named in its label.
  function applyValidity(arr) {
    if (!drawn.length) return;
    const groups = markGroups("validity-marks");
    flatSlots().forEach((s, i) => {
      const node = headAt(s.col, s.note);
      if (!node) return;
      node.classList.remove("error", "ok");
      if (arr[i] === "error" || arr[i] === "ok") node.classList.add(arr[i]);
      node.setAttribute("aria-label", slotLabel(s.col, s.note, arr[i]));
      if (arr[i] !== "error") return;
      const sys = systemOf(s.col);
      const y = isRest(s.col) ? sys.layout.topY + 2 * MARK_DY : sys.layout.yForDiatonic(M.diatonic(columns[s.col][s.note])) + MARK_DY;
      groups.get(sys).appendChild(markText(xOf(s.col) + MARK_DX, y, "validity-mark"));
    });
  }

  // An empty group of marks in each system, replacing any earlier one.
  function markGroups(cls) {
    return new Map(drawn.map((sys) => {
      const old = sys.layout.svg.querySelector("." + cls);
      if (old) old.remove();
      const group = document.createElementNS(SVG_NS, "g");
      group.setAttribute("class", cls);
      group.setAttribute("aria-hidden", "true");
      sys.layout.svg.appendChild(group);
      return [sys, group];
    }));
  }

  // Marks whole events (a ✗ above the column) and the gaps between them (a ✗
  // above the gap), each also named in the neighbouring slot's label.
  function applyMarks() {
    if (!drawn.length) return;
    const groups = markGroups("rhythm-marks");
    const markAt = (sys, x, cls) => groups.get(sys).appendChild(markText(x, sys.layout.topY - MARK_ABOVE, cls));
    Object.keys(marks.columns).forEach((k) => {
      const i = +k;
      const node = headAt(i, 0);
      if (node) node.classList.add("error");
      markAt(systemOf(i), xOf(i) + 2, "validity-mark");
    });
    const signs = drawn[0].layout;
    Object.keys(marks.signs || {}).forEach((i) => {
      const node = signs.signHeads[i];
      if (node) { node.classList.add("error"); node.setAttribute("aria-label", signLabel(+i)); }
      if (signs.signX[i] !== undefined) markAt(drawn[0], signs.signX[i], "validity-mark");
    });
    Object.keys(marks.boundaries).forEach((k) => {
      const i = +k;
      const sys = systemOf(i);
      const x = i + 1 <= sys.last ? (xOf(i) + xOf(i + 1)) / 2 + MARK_DX / 2 : xOf(i) + MARK_DX;
      groups.get(sys).appendChild(band(sys.layout, x + 5, GAP_BAND_HALF, "gap-band"));
      markAt(sys, x, "validity-mark gap-mark");
    });
    flatSlots().forEach((s) => {
      const node = headAt(s.col, s.note);
      if (node) node.setAttribute("aria-label", slotLabel(s.col, s.note));
    });
  }

  // Names the selected note's verdict, so a screen reader hears what the
  // colour shows.
  function announceActive(arr) {
    if (!active) return;
    const i = flatSlots().findIndex((s) => s.col === active.col && s.note === active.note);
    if (i === -1 || !VALIDITY_LABEL[arr[i]]) return;
    status.textContent = noteName(columns[active.col][active.note]) + ", " + VALIDITY_LABEL[arr[i]];
  }

  function focusFirst() {
    const first = navSlots()[0];
    if (first) { active = first; focusActive(); } else if (tools.has("keysig")) surface.focus();
  }

  function reset() {
    if (locked) return;
    load(null);
    active = null;
    changed();
    focusFirst();
    status.textContent = "Back to the start.";
  }

  function lock() {
    locked = true;
    controls.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    el.classList.add("locked");
    render();
  }

  function getNotes() {
    return flatSlots().map((s) => copyNote(columns[s.col][s.note]));
  }

  function getModel() {
    return {
      timeSignature,
      events: columns.map((col, i) => Object.assign({ notes: col.map(copyNote) }, rhythm ? copyBeat(rhythm[i]) : copyBeat({}))),
      barlines: [...barlines].sort((a, b) => a - b),
      beams: beamRanges(),
      tuplets: tuplets.map((t) => t.slice()),
      signature: signature.map(copyNote),
    };
  }

  return {
    el,
    getNotes,
    getModel,
    // The answer as plain data: getModel() and which columns are editable.
    // create({ restore }) takes it up again.
    snapshot() { return Object.assign(getModel(), { editable: editable.slice() }); },
    play,
    toggle,
    takesChord: resizable,
    reset,
    getStaffSpec() { return JSON.parse(JSON.stringify(staffSpec())); },
    // Accepts a flat "ok"/"error"/"" array aligned to getNotes() order.
    setValidity(arr) {
      validity = arr ? arr.slice() : null;
      applyValidity(validity || []);
      if (validity) announceActive(validity);
    },
    // Accepts { columns, boundaries, signs }, each {i: reason}, and an
    // optional message to announce, or null to clear.
    setMarks(next, message) {
      marks = next ? {
        columns: Object.assign({}, next.columns),
        boundaries: Object.assign({}, next.boundaries),
        signs: Object.assign({}, next.signs),
      } : null;
      render();
      if (message) status.textContent = message;
    },
    focusFirst,
    destroy() {
      lock();
      stage.removeEventListener("keydown", onKeydown);
      stage.removeEventListener("click", onClick);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("focusin", onFocusin);
      if (resize) resize.disconnect();
    },
  };
}

const api = { create, grade, slotValidity };

export default api;
