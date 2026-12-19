/* staff-editor.js - an interactive, keyboard-first music staff.
 *
 * Draws through MTT.notation.render (VexFlow) and turns every editable
 * notehead into a focusable `.note-slot` so a learner can CONSTRUCT an answer
 * on the staff rather than pick from a list:
 *   - Up / Down           shift the focused note by one staff step (pitch)
 *   - Shift + Up / Down   raise / lower its accidental (sharps & flats)
 *   - Left / Right        move between editable notes
 *   - click               select a note; in a resizable editor, click an empty
 *                         line or space to add one. A touch within a step of
 *                         a note selects it, since a finger is wider than a step
 *   - Delete / Backspace  remove the selected note (resizable editors)
 *   - R                   respell the selected note (F♯ -> G♭ -> E𝄪 ...)
 * play(midis) writes notes played on a piano: a chord replaces a resizable
 * column, otherwise each note fills the selected slot and moves to the next.
 * toggle(midi) adds or removes one pitch in a resizable column, for a piano
 * that cannot hold a chord down.
 * A compact on-screen control row mirrors those keys for touch/pointer users.
 *
 * Notes are plain `music.js` spelled-note objects ({letter, accidental,
 * octave}); the editor's `columns` array IS the answer state, so reading it back
 * needs no parsing. `setValidity` styles individual notes (e.g. flag a wrong
 * interval red, marked ✗ and labelled) for a real-time feedback loop.
 * `destroy()` freezes the editor once the question is answered, leaving the
 * staff visible.
 *
 * Public surface: global `MTT.staffEditor`.
 *   MTT.staffEditor.create(options) -> { el, getNotes, setValidity, focusFirst, play, toggle, takesChord, destroy }
 *   MTT.staffEditor.grade(notes, target, opts) -> boolean
 *   MTT.staffEditor.slotValidity(notes, target, opts) -> ("ok"|"error")[]
 *
 * @typedef {{ clef?: string, keySignature?: object|null,
 *   columns: Array<Array<object>>, editableCols?: number[],
 *   range?: { minMidi: number, maxMidi: number }, allowAccidentals?: boolean,
 *   resizable?: boolean, onChange?: Function, label?: string }} EditorOptions
 * `resizable` lets editable columns gain and lose notes (one to MAX_PER_COLUMN);
 * it defaults to true when exactly one column is editable, i.e. a chord.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const N = global.MTT.notation;
  const MAX_PER_COLUMN = 6;
  const TOUCH_SNAP_STEPS = 1;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const VALIDITY_LABEL = { ok: "fits the answer", error: "not in the answer" };
  const MARK_DX = 16; // clears a notehead and its stem
  const MARK_DY = 4; // centres the glyph on the line or space

  // A staff step lands on the adjacent line/space with a natural accidental;
  // sharps and flats are added separately, as when writing by hand.
  function stepNote(n, dir) { return M.fromDiatonic(M.diatonic(n) + dir); }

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
    const out = [];
    M.LETTERS.forEach((letter) => {
      for (let acc = -2; acc <= 2; acc++) {
        if (!allowAccidentals && acc !== 0) continue;
        const rest = midi - acc - M.LETTER_SEMITONES[letter];
        if (rest % 12 === 0) out.push({ letter, accidental: acc, octave: rest / 12 - 1 });
      }
    });
    return out.sort((a, b) => M.diatonic(a) - M.diatonic(b));
  }

  // A played pitch arrives without a spelling. It is written as a natural or
  // a sharp, and the learner respells it where the answer needs a flat or a
  // double accidental, so spelling stays part of the task.
  function plainSpelling(midi, allowAccidentals) {
    const all = spellingsOf(midi, allowAccidentals);
    return all.find((n) => n.accidental === 0) || all.find((n) => n.accidental === 1) || null;
  }

  function copyNote(n) { return { letter: n.letter, accidental: n.accidental, octave: n.octave }; }
  function sameNote(a, b) { return a.letter === b.letter && a.accidental === b.accidental && a.octave === b.octave; }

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

  // Per-note "ok"/"error" aligned to `notes`, for live feedback: a note is ok
  // when its key appears in the (multiset of) target keys, consuming each target
  // slot once so duplicates aren't over-credited.
  function slotValidity(notes, target, opts) {
    const key = keyFor(opts);
    const remaining = target.map(key);
    return notes.map((n) => {
      const k = key(n);
      const at = remaining.indexOf(k);
      if (at === -1) return "error";
      remaining.splice(at, 1);
      return "ok";
    });
  }

  // --- The editor -----------------------------------------------------------

  function create(options) {
    const opts = options || {};
    const clef = opts.clef || "treble";
    const keySignature = opts.keySignature || null;
    const range = opts.range || null;
    const allowAccidentals = opts.allowAccidentals !== false;
    const onChange = typeof opts.onChange === "function" ? opts.onChange : null;
    const columns = (opts.columns || []).map((col) => col.map(copyNote));
    const editableCols = opts.editableCols
      ? new Set(opts.editableCols)
      : new Set(columns.map((_, i) => i));
    const resizable = opts.resizable !== undefined ? !!opts.resizable : editableCols.size === 1;

    let active = null;
    let validity = null; // last flat "ok"/"error" array, re-applied after re-render
    let layout = null;
    let focusWhenDrawn = false;
    let coarsePointer = false;
    let locked = false;

    const el = document.createElement("div");
    el.className = "staff-editor";

    const help = document.createElement("p");
    help.className = "staff-editor-help muted";
    help.textContent = "Use ↑ ↓ to change pitch, ← → to move between notes, Shift+↑ ↓ for sharps & flats"
      + (allowAccidentals ? ", R to respell (F♯ as G♭)." : ".")
      + (resizable ? " Click a line or space to add a note; Delete removes the selected one." : "");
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
    function accBtn(sign, aria, fn) {
      const b = ctlBtn("", aria, fn);
      b.innerHTML = N.glyph(sign, { fallback: ACC_CHAR[sign] });
      return b;
    }
    controls.appendChild(ctlBtn("◀", "Previous note", () => moveActive(-1)));
    controls.appendChild(ctlBtn("▶", "Next note", () => moveActive(1)));
    controls.appendChild(ctlBtn("▲", "Raise pitch a step", () => nudgeActive(1)));
    controls.appendChild(ctlBtn("▼", "Lower pitch a step", () => nudgeActive(-1)));
    if (allowAccidentals) {
      controls.appendChild(accBtn("sharp", "Sharpen", () => accidentalActive(1)));
      controls.appendChild(accBtn("natural", "Natural", () => naturalActive()));
      controls.appendChild(accBtn("flat", "Flatten", () => accidentalActive(-1)));
      controls.appendChild(ctlBtn("⇄", "Respell: same pitch, another letter name", () => respellActive()));
    }
    if (resizable) {
      controls.appendChild(ctlBtn("+", "Add a note", () => addToActiveColumn()));
      controls.appendChild(ctlBtn("✕", "Remove note", () => removeActive()));
    }

    stage.addEventListener("keydown", onKeydown);
    stage.addEventListener("click", onClick);
    stage.addEventListener("pointerdown", onPointerDown);

    function onPointerDown(e) { coarsePointer = e.pointerType === "touch" || e.pointerType === "pen"; }

    // Column-major order shared by getNotes / setValidity, so a flat validity
    // array lines up with the notes read back.
    function flatSlots() {
      const out = [];
      columns.forEach((col, ci) => col.forEach((_, ni) => out.push({ col: ci, note: ni })));
      return out;
    }
    function editableSlots() { return flatSlots().filter((s) => editableCols.has(s.col)); }

    active = editableSlots()[0] || null;
    if (N.isReady()) render();
    else N.load().then(render, () => { surface.textContent = opts.label || ""; });

    function activeIndex() {
      if (!active) return -1;
      return editableSlots().findIndex((s) => s.col === active.col && s.note === active.note);
    }

    function onKeydown(e) {
      const slot = e.target.closest && e.target.closest(".note-slot");
      if (!slot || slot.classList.contains("fixed")) return;
      active = { col: +slot.dataset.col, note: +slot.dataset.note };
      const k = e.key;
      if (k === "ArrowUp" || k === "ArrowDown") {
        e.preventDefault();
        const dir = k === "ArrowUp" ? 1 : -1;
        if (e.shiftKey && allowAccidentals) accidentalActive(dir); else nudgeActive(dir);
      } else if (k === "ArrowLeft") {
        e.preventDefault(); moveActive(-1);
      } else if (k === "ArrowRight") {
        e.preventDefault(); moveActive(1);
      } else if ((k === "r" || k === "R") && allowAccidentals && !e.metaKey && !e.ctrlKey) {
        e.preventDefault(); respellActive();
      } else if ((k === "Delete" || k === "Backspace") && resizable) {
        e.preventDefault(); removeActive();
      }
    }

    // Maps a click to a staff position: the nearest editable column, and the
    // diatonic step under the pointer.
    function onClick(e) {
      const svg = surface.querySelector("svg");
      if (!layout || !svg) return;
      const box = svg.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const x = (e.clientX - box.left) * (layout.width / box.width);
      const y = (e.clientY - box.top) * (layout.height / box.height);
      let col = -1, best = Infinity;
      layout.columnX.forEach((cx, ci) => {
        if (editableCols.has(ci) && Math.abs(cx - x) < best) { best = Math.abs(cx - x); col = ci; }
      });
      if (col === -1) return;
      const d = layout.diatonicAt(y);
      const gap = (i) => Math.abs(M.diatonic(columns[col][i]) - d);
      const nearest = columns[col].reduce((b, _, i) => (gap(i) < gap(b) ? i : b), 0);
      if (resizable && gap(nearest) > (coarsePointer ? TOUCH_SNAP_STEPS : 0)) {
        addNote(col, M.fromDiatonic(d));
      } else {
        active = { col, note: nearest };
        focusActive();
      }
    }

    function changed() {
      render();
      focusActive();
      if (onChange) onChange(getNotes());
    }

    function moveActive(dir) {
      const slots = editableSlots();
      if (!slots.length) return;
      let i = activeIndex();
      i = i === -1 ? 0 : Math.max(0, Math.min(slots.length - 1, i + dir));
      active = slots[i];
      focusActive();
    }

    function occupied(col, d, exceptIndex) {
      return columns[col].some((n, i) => i !== exceptIndex && M.diatonic(n) === d);
    }

    function setActiveNote(next) {
      if (!active || next == null) return;
      if (sameNote(next, columns[active.col][active.note]) || !inRange(next, range)) return;
      if (occupied(active.col, M.diatonic(next), active.note)) return;
      columns[active.col][active.note] = next;
      changed();
    }

    function nudgeActive(dir) {
      if (!active) { moveActive(0); if (!active) return; }
      setActiveNote(stepNote(columns[active.col][active.note], dir));
    }

    function accidentalActive(delta) {
      if (!allowAccidentals || !active) return;
      const n = columns[active.col][active.note];
      setActiveNote(withAccidental(n, n.accidental + delta));
    }

    function naturalActive() {
      if (!allowAccidentals || !active) return;
      setActiveNote(withAccidental(columns[active.col][active.note], 0));
    }

    function respellActive() {
      if (!allowAccidentals || !active) return;
      const n = columns[active.col][active.note];
      const options = spellingsOf(M.spelledToMidi(n), true)
        .filter((s) => sameNote(s, n) || !occupied(active.col, M.diatonic(s), active.note));
      const next = options[(options.findIndex((s) => sameNote(s, n)) + 1) % options.length];
      setActiveNote(next);
    }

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

    function play(midis) {
      if (locked) return;
      const pitches = [...new Set(midis.map(fitRange).filter((m) => m !== null))].sort((a, b) => a - b);
      if (!pitches.length) return;
      if (resizable) {
        const col = active ? active.col : [...editableCols][0];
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
        if (!active) moveActive(0);
        if (!active) return;
        const others = new Set(columns[active.col].filter((_, i) => i !== active.note).map(M.diatonic));
        const n = spellPlayed(m, [columns[active.col][active.note]], others);
        if (!n) return;
        columns[active.col][active.note] = n;
        const slots = editableSlots();
        const i = activeIndex();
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
      const col = active ? active.col : [...editableCols][0];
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
      if (!resizable || !editableCols.has(col) || columns[col].length >= MAX_PER_COLUMN) return;
      if (!inRange(n, range) || occupied(col, M.diatonic(n), -1)) return;
      columns[col].push(n);
      active = { col, note: columns[col].length - 1 };
      changed();
    }

    // Adds a 3rd above the column's highest note, or below its lowest when
    // that would leave the range.
    function addToActiveColumn() {
      const col = active ? active.col : [...editableCols][0];
      if (col === undefined || !columns[col]) return;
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

    function render() {
      if (!N.isReady()) return;
      layout = N.render(surface, { clef, keySignature, notes: columns, accidentals: "all" });
      columns.forEach((col, ci) => col.forEach((n, ni) => {
        const head = layout.heads[ci][ni];
        if (!head) return;
        head.classList.add("note-slot");
        head.dataset.col = String(ci);
        head.dataset.note = String(ni);
        if (editableCols.has(ci) && !locked) {
          head.setAttribute("tabindex", "0");
          head.setAttribute("role", "button");
        } else {
          head.classList.add("fixed");
          head.setAttribute("tabindex", "-1");
        }
        head.setAttribute("aria-label", slotLabel(ci, ni));
        if (active && active.col === ci && active.note === ni) head.classList.add("active");
      }));
      layout.svg.removeAttribute("aria-hidden");
      if (validity) applyValidity(validity);
      if (focusWhenDrawn) { focusWhenDrawn = false; focusActive(); }
    }

    function noteName(n) { return M.spokenAccidentals(N.noteName(n)); }

    function slotLabel(ci, ni, mark) {
      const name = noteName(columns[ci][ni]);
      const extra = [];
      if (!editableCols.has(ci)) extra.push("fixed");
      if (VALIDITY_LABEL[mark]) extra.push(VALIDITY_LABEL[mark]);
      return extra.length ? `${name} (${extra.join(", ")})` : name;
    }

    function slotEl(s) {
      return surface.querySelector(`.note-slot[data-col="${s.col}"][data-note="${s.note}"]`);
    }

    function focusActive() {
      if (!active) return;
      if (!layout) { focusWhenDrawn = true; return; }
      surface.querySelectorAll(".note-slot.active").forEach((n) => n.classList.remove("active"));
      const node = slotEl(active);
      if (node) {
        node.classList.add("active");
        try { node.focus(); } catch { /* detached */ }
      }
    }

    // Colour alone can't carry right/wrong: a wrong note is also marked ✗
    // beside its head and named in its label.
    function applyValidity(arr) {
      if (!layout) return;
      const old = layout.svg.querySelector(".validity-marks");
      if (old) old.remove();
      const marks = document.createElementNS(SVG_NS, "g");
      marks.setAttribute("class", "validity-marks");
      marks.setAttribute("aria-hidden", "true");
      flatSlots().forEach((s, i) => {
        const node = layout.heads[s.col][s.note];
        if (!node) return;
        node.classList.remove("error", "ok");
        if (arr[i] === "error" || arr[i] === "ok") node.classList.add(arr[i]);
        node.setAttribute("aria-label", slotLabel(s.col, s.note, arr[i]));
        if (arr[i] !== "error") return;
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("x", String(layout.columnX[s.col] + MARK_DX));
        t.setAttribute("y", String(layout.yForDiatonic(M.diatonic(columns[s.col][s.note])) + MARK_DY));
        t.setAttribute("class", "validity-mark");
        t.textContent = "✗";
        marks.appendChild(t);
      });
      layout.svg.appendChild(marks);
    }

    // Names the selected note's verdict, so a screen reader hears what the
    // colour shows.
    function announceActive(arr) {
      if (!active) return;
      const i = flatSlots().findIndex((s) => s.col === active.col && s.note === active.note);
      if (i === -1 || !VALIDITY_LABEL[arr[i]]) return;
      status.textContent = noteName(columns[active.col][active.note]) + ", " + VALIDITY_LABEL[arr[i]];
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

    return {
      el,
      getNotes,
      play,
      toggle,
      takesChord: resizable,
      // Accepts a flat "ok"/"error"/"" array aligned to getNotes() order.
      setValidity(arr) {
        validity = arr ? arr.slice() : null;
        applyValidity(validity || []);
        if (validity) announceActive(validity);
      },
      focusFirst() {
        const first = editableSlots()[0];
        if (first) { active = first; focusActive(); }
      },
      destroy() {
        lock();
        stage.removeEventListener("keydown", onKeydown);
        stage.removeEventListener("click", onClick);
        stage.removeEventListener("pointerdown", onPointerDown);
      },
    };
  }

  const api = { create, grade, slotValidity };

  global.MTT = global.MTT || {};
  global.MTT.staffEditor = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
