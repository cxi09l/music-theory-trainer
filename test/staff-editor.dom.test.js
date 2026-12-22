// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { families } from "./choice-checks.js";

const { music: M, notation: N, staffEditor: SE } = globalThis.MTT;

const note = (letter, accidental, octave) => ({ letter, accidental, octave });
const C4 = note("C", 0, 4);
const trebleRange = { minMidi: M.noteToMidi("C4"), maxMidi: M.noteToMidi("C6") };

function key(el, k, opts = {}) {
  el.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true }, opts)));
}

function pointerDown(el, pointerType) {
  const down = new MouseEvent("pointerdown", { bubbles: true });
  Object.defineProperty(down, "pointerType", { value: pointerType });
  el.dispatchEvent(down);
}

describe("staffEditor - notehead slots", () => {
  it("tags each editable notehead with a focusable, labelled slot", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4]] });
    const slot = ed.el.querySelector(".note-slot");
    expect(slot.dataset.col).toBe("0");
    expect(slot.dataset.note).toBe("0");
    expect(slot.getAttribute("tabindex")).toBe("0");
    expect(slot.getAttribute("role")).toBe("button");
    expect(slot.getAttribute("aria-label")).toBe("C4");
  });

  it("tags every note of a chord column separately", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4, note("E", 0, 4), note("G", 0, 4)]] });
    const slots = ed.el.querySelectorAll(".note-slot");
    expect(slots.length).toBe(3);
    expect([...slots].map((s) => s.getAttribute("aria-label"))).toEqual(["C4", "E4", "G4"]);
  });

  it("leaves static staves free of editor markup", () => {
    const host = document.createElement("div");
    host.innerHTML = N.staffHTML({ clef: "treble", notes: [[C4]] });
    return N.hydrate(host).then(() => {
      expect(host.querySelector("svg")).toBeTruthy();
      expect(host.querySelector(".note-slot")).toBeNull();
    });
  });
});

describe("staffEditor.grade / slotValidity", () => {
  it("grades exact spelling and enharmonic pitch differently", () => {
    expect(SE.grade([C4], [C4])).toBe(true);
    // B#4 sounds like C5, not C4 - wrong pitch and wrong spelling.
    expect(SE.grade([note("B", 1, 4)], [C4], { spelling: "exact" })).toBe(false);
    // C and B# (same octave region) are the same pitch: accepted only under pitch.
    const bSharp = note("B", 1, 3); // B#3 == C4
    expect(SE.grade([bSharp], [C4], { spelling: "pitch" })).toBe(true);
    expect(SE.grade([bSharp], [C4], { spelling: "exact" })).toBe(false);
  });

  it("honours ignoreOctave", () => {
    expect(SE.grade([note("C", 0, 5)], [C4], { spelling: "exact" })).toBe(false);
    expect(SE.grade([note("C", 0, 5)], [C4], { spelling: "exact", ignoreOctave: true })).toBe(true);
  });

  it("is order-insensitive by default and order-sensitive when asked", () => {
    const cMaj = [C4, note("E", 0, 4), note("G", 0, 4)];
    const scrambled = [note("G", 0, 4), C4, note("E", 0, 4)];
    expect(SE.grade(scrambled, cMaj)).toBe(true);
    expect(SE.grade(scrambled, cMaj, { ordered: true })).toBe(false);
  });

  it("flags per-note validity for live feedback", () => {
    const built = [C4, note("F", 0, 4)];
    const target = [C4, note("E", 0, 4)];
    expect(SE.slotValidity(built, target, { spelling: "exact", ordered: true })).toEqual(["ok", "error"]);
  });
});

describe("staffEditor - interactive editing", () => {
  let onChange, ed;
  beforeEach(() => {
    document.body.innerHTML = "";
    onChange = vi.fn();
  });

  function mount(opts) {
    ed = SE.create(Object.assign({ clef: "treble", range: trebleRange, onChange }, opts));
    document.body.appendChild(ed.el);
    return ed;
  }

  it("shifts pitch a diatonic step with Up/Down and fires onChange", () => {
    mount({ columns: [[C4]], editableCols: [0] });
    const slot = ed.el.querySelector(".note-slot");
    key(slot, "ArrowUp");
    expect(ed.getNotes()[0]).toMatchObject({ letter: "D", accidental: 0, octave: 4 });
    expect(onChange).toHaveBeenCalled();
    key(ed.el.querySelector(".note-slot"), "ArrowDown");
    expect(ed.getNotes()[0]).toMatchObject({ letter: "C", accidental: 0, octave: 4 });
  });

  it("adds sharps and flats with Shift+Up/Down, clamped to a double accidental", () => {
    mount({ columns: [[note("F", 0, 4)]], editableCols: [0] });
    const slot = () => ed.el.querySelector(".note-slot");
    key(slot(), "ArrowUp", { shiftKey: true });
    expect(ed.getNotes()[0]).toMatchObject({ letter: "F", accidental: 1, octave: 4 });
    key(slot(), "ArrowUp", { shiftKey: true }); // double sharp
    key(slot(), "ArrowUp", { shiftKey: true }); // clamped, still +2
    expect(ed.getNotes()[0].accidental).toBe(2);
  });

  it("refuses a nudge outside the allowed range", () => {
    // Min is C4; a step down from C4 would be B3, out of range - rejected.
    mount({ columns: [[C4]], editableCols: [0] });
    key(ed.el.querySelector(".note-slot"), "ArrowDown");
    expect(ed.getNotes()[0]).toMatchObject({ letter: "C", accidental: 0, octave: 4 });
  });

  it("moves focus between editable notes with Left/Right", () => {
    mount({ columns: [[C4], [note("E", 0, 4)]], editableCols: [0, 1] });
    ed.focusFirst();
    expect(document.activeElement.dataset.col).toBe("0");
    key(document.activeElement, "ArrowRight");
    expect(document.activeElement.dataset.col).toBe("1");
    key(document.activeElement, "ArrowLeft");
    expect(document.activeElement.dataset.col).toBe("0");
  });

  it("marks non-editable notes as fixed and not focusable", () => {
    mount({ columns: [[C4], [note("E", 0, 4)]], editableCols: [1] });
    const fixed = ed.el.querySelector('.note-slot[data-col="0"]');
    expect(fixed.classList.contains("fixed")).toBe(true);
    expect(fixed.getAttribute("tabindex")).toBe("-1");
  });

  it("sets the editable note on a band and fades the fixed ones whole", () => {
    mount({ columns: [[C4], [note("E", 0, 4)], [note("G", 0, 4)]], editableCols: [1] });
    expect(ed.el.querySelectorAll(".edit-band").length).toBe(1);
    const faded = [...ed.el.querySelectorAll(".fixed-note")];
    expect(faded.length).toBe(2);
    expect(faded.every((g) => g.querySelector('.note-slot[data-col="1"]') === null)).toBe(true);
    ed.destroy();
    expect(ed.el.querySelectorAll(".edit-band, .fixed-note").length).toBe(0);
  });

  it("draws no band when every note is editable", () => {
    mount({ columns: [[C4], [note("E", 0, 4)]], editableCols: [0, 1] });
    expect(ed.el.querySelectorAll(".edit-band, .fixed-note").length).toBe(0);
  });

  it("keeps validity classes when locked, and drops them on an edit", () => {
    mount({ columns: [[C4], [note("E", 0, 4)]], editableCols: [0, 1] });
    ed.setValidity(["error", "ok"]);
    expect(ed.el.querySelector('.note-slot[data-col="0"]').classList.contains("error")).toBe(true);
    expect(ed.el.querySelector('.note-slot[data-col="1"]').classList.contains("ok")).toBe(true);
    key(ed.el.querySelector('.note-slot[data-col="1"]'), "ArrowUp");
    expect(ed.el.querySelector(".note-slot.error, .note-slot.ok")).toBeNull();
    ed.setValidity(["error", "ok"]);
    ed.destroy();
    expect(ed.el.querySelector('.note-slot[data-col="0"]').classList.contains("error")).toBe(true);
  });

  it("never mutates the caller's seed columns", () => {
    const seed = [[C4]];
    mount({ columns: seed, editableCols: [0] });
    key(ed.el.querySelector(".note-slot"), "ArrowUp");
    expect(seed[0][0]).toMatchObject({ letter: "C", accidental: 0, octave: 4 });
  });
});

describe("staffEditor - adding and removing notes", () => {
  const E4 = note("E", 0, 4), G4 = note("G", 0, 4);
  let ed, onChange;
  beforeEach(() => {
    document.body.innerHTML = "";
    onChange = vi.fn();
  });

  function mount(opts) {
    ed = SE.create(Object.assign({ clef: "treble", range: trebleRange, onChange }, opts));
    document.body.appendChild(ed.el);
    return ed;
  }
  // Maps client coordinates 1:1 onto the SVG's viewBox and finds the top
  // staff line, which is the stave's first path.
  function stageAt() {
    const svg = ed.el.querySelector("svg");
    const vb = svg.getAttribute("viewBox").split(" ").map(Number);
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: vb[2], height: vb[3] });
    const topY = Math.floor(Number(/^M[\d.]+ ([\d.]+)/.exec(ed.el.querySelector(".vf-stave path").getAttribute("d"))[1]));
    return { stage: ed.el.querySelector(".staff-editor-stage"), svg, vb, topY };
  }
  const button = (label) => ed.el.querySelector(`button[aria-label="${label}"]`);
  const names = () => ed.getNotes().map((n) => M.spelledName(n, { unicode: false }) + n.octave);

  it("is resizable by default only when one column is editable", () => {
    mount({ columns: [[C4, E4]] });
    expect(button("Add a note")).toBeTruthy();
    mount({ columns: [[C4], [E4]] });
    expect(button("Add a note")).toBeNull();
    expect(button("Remove note")).toBeNull();
  });

  it("adds a 3rd above the highest note", () => {
    mount({ columns: [[C4, E4]] });
    button("Add a note").click();
    expect(names()).toEqual(["C4", "E4", "G4"]);
    expect(onChange).toHaveBeenLastCalledWith(ed.getNotes());
    expect(document.activeElement.getAttribute("aria-label")).toBe("G4");
  });

  it("adds below the lowest note when above would leave the range", () => {
    mount({ columns: [[note("A", 0, 5), note("C", 0, 6)]] });
    button("Add a note").click();
    expect(names()).toEqual(["A5", "C6", "F5"]);
  });

  it("removes the selected note with the button or Delete, keeping at least one", () => {
    mount({ columns: [[C4, E4, G4]] });
    ed.focusFirst();
    key(document.activeElement, "ArrowRight");
    key(document.activeElement, "Delete");
    expect(names()).toEqual(["C4", "G4"]);
    button("Remove note").click();
    button("Remove note").click();
    expect(names()).toEqual(["C4"]);
  });

  it("steps a note past others in its column", () => {
    mount({ columns: [[C4, E4, G4]] });
    ed.focusFirst();
    key(document.activeElement, "ArrowUp");
    key(document.activeElement, "ArrowUp");
    expect(names()).toEqual(["F4", "E4", "G4"]);
    key(document.activeElement, "ArrowUp");
    expect(names()).toEqual(["A4", "E4", "G4"]);
    key(document.activeElement, "ArrowDown");
    expect(names()).toEqual(["F4", "E4", "G4"]);
  });

  it("leaves a note in place when the free step past its neighbours is out of range", () => {
    mount({ columns: [[C4, note("D", 0, 4)]] });
    ed.focusFirst();
    key(document.activeElement, "ArrowRight");
    key(document.activeElement, "ArrowDown");
    expect(names()).toEqual(["C4", "D4"]);
  });

  it("adds a note where the staff is clicked, and selects one that is already there", () => {
    mount({ columns: [[C4]] });
    const { stage, topY } = stageAt();
    // B4 is two spaces below the top line (F5).
    const click = (y) => stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: y }));
    click(topY + 20);
    expect(names()).toEqual(["C4", "B4"]);
    click(topY + 20);
    expect(names()).toEqual(["C4", "B4"]);
  });

  const keyCases = [
    { tonic: "B", triad: [note("B", 0, 4), note("D", 1, 5), note("F", 1, 5)], below: note("E", 0, 5) },
    { tonic: "Eb", triad: [note("E", -1, 4), note("G", 0, 4), note("B", -1, 4)], below: note("A", -1, 4) },
  ];

  it.each(keyCases)("adds the notes of a $tonic major triad with +", ({ tonic, triad }) => {
    mount({ columns: [[triad[0]]], keySignature: M.keySignature(tonic, "major") });
    button("Add a note").click();
    button("Add a note").click();
    expect(ed.getNotes()).toEqual(triad);
  });

  it.each(keyCases)("adds the note in $tonic major when tapping an empty staff position", ({ tonic, triad }) => {
    mount({ columns: [[triad[0], triad[1]]], keySignature: M.keySignature(tonic, "major") });
    const { stage, topY } = stageAt();
    const steps = N.topLine("treble") - M.diatonic(triad[2]);
    pointerDown(stage, "touch");
    stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: topY + 5 * steps }));
    expect(ed.getNotes()).toEqual(triad);
  });

  it.each(keyCases)("moves onto the same pitch in $tonic major with the arrow keys", ({ tonic, triad, below }) => {
    mount({ columns: [[triad[0], triad[1], below]], keySignature: M.keySignature(tonic, "major") });
    key(ed.el.querySelector('.note-slot[data-note="2"]'), "ArrowUp");
    expect(ed.getNotes()).toEqual(triad);
  });

  it("shows only the raised third of a minor dominant, not the written key's sharp", () => {
    const triad = [note("B", 0, 4), note("D", 1, 5), note("F", 1, 5)];
    mount({ columns: [triad], keySignature: M.keySignature("E", "minor") });
    const sharps = (selector) => [...ed.el.querySelectorAll(selector)].map((t) => t.textContent.codePointAt(0)).filter((g) => g === 0xe262);
    expect(sharps(".vf-keysignature text")).toHaveLength(1); // F sharp in the signature
    expect(sharps(".vf-stavenote text")).toHaveLength(1); // D sharp on the note
    mount({ columns: [triad] });
    expect(sharps(".vf-stavenote text")).toHaveLength(2);
  });

  it("adds the in-key third below when the third above would exceed the range", () => {
    const range = { minMidi: M.noteToMidi("F#5"), maxMidi: M.noteToMidi("C6") };
    mount({ columns: [[note("A", 1, 5)]], keySignature: M.keySignature("B", "major"), range });
    button("Add a note").click();
    expect(ed.getNotes()).toEqual([note("A", 1, 5), note("F", 1, 5)]);
  });

  it("keeps the natural sign when the learner cancels a key-signature sharp", () => {
    mount({ columns: [[note("F", 1, 5)]], keySignature: M.keySignature("B", "major") });
    key(ed.el.querySelector(".note-slot"), "ArrowDown", { shiftKey: true });
    expect(ed.getNotes()).toEqual([note("F", 0, 5)]);
    const glyphs = [...ed.el.querySelectorAll(".vf-stavenote text")].map((t) => t.textContent.codePointAt(0));
    expect(glyphs).toContain(0xe261);
  });

  it("moves a single note to the line or space clicked, in the key", () => {
    mount({ columns: [[C4]], resizable: false, keySignature: M.keySignature("D", "major") });
    const click = (steps) => {
      const { stage, topY } = stageAt();
      stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: topY + 5 * steps }));
    };
    // The top line is F5, which D major sharpens; two steps down is D5.
    click(0);
    expect(names()).toEqual(["F#5"]);
    click(2);
    expect(names()).toEqual(["D5"]);
    expect(onChange).toHaveBeenLastCalledWith(ed.getNotes());
    expect(ed.el.querySelector(".staff-editor-help").textContent).toMatch(/Click a line or space to move the selected note there/);
  });

  it("selects the nearest note on a touch a step off, where a mouse click adds one", () => {
    mount({ columns: [[note("E", 0, 4)]] });
    const { stage, topY } = stageAt();
    // Each step is half a space (5 units); F4 is seven steps below the top line (F5).
    const f4 = topY + 7 * 5;
    const tap = (pointerType) => {
      pointerDown(stage, pointerType);
      stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: f4 }));
    };
    tap("touch");
    expect(names()).toEqual(["E4"]);
    tap("mouse");
    expect(names()).toEqual(["E4", "F4"]);
  });

  it("makes room to click every pitch of its range, ledger lines above and below the stave", () => {
    const ranges = {
      treble: { minMidi: M.noteToMidi("A2"), maxMidi: M.noteToMidi("C7") },
      bass: { minMidi: M.noteToMidi("C1"), maxMidi: M.noteToMidi("E5") },
    };
    for (const clef of ["treble", "bass"]) {
      for (const steps of [8, 10, -16, -18]) {
        mount({ clef, range: ranges[clef], columns: [[M.fromDiatonic(N.middleLine(clef))]], resizable: false });
        const { stage, vb, topY } = stageAt();
        const y = topY - steps * 5;
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(vb[3]);
        stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: y }));
        expect(ed.getNotes()).toEqual([M.fromDiatonic(N.topLine(clef) + steps)]);
        const ledgers = [...stageAt().svg.querySelectorAll(".vf-stavenote path")].filter((p) => !p.closest(".vf-stem"));
        const beyond = steps > 0 ? steps : -8 - steps;
        expect(ledgers).toHaveLength(beyond / 2);
      }
    }
  });

  it("places every ledger-line construction target with one click", () => {
    const fams = families(globalThis.MTT.content.grades).filter((f) => /^notation\.ledger-lines\.construct\./.test(f.id));
    expect(fams).toHaveLength(2);
    const placed = new Set();
    for (const fam of fams) {
      for (let seed = 0; seed < 60; seed++) {
        const q = fam.topic.questions.forObjective(fam.id, globalThis.MTT.rng.create("ledger-click-" + seed));
        const [target] = q.buildTask.target;
        mount(q.buildTask);
        const { stage, vb, topY } = stageAt();
        const y = topY - (M.diatonic(target) - N.topLine(q.buildTask.clef)) * 5;
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(vb[3]);
        stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: y }));
        expect(ed.getNotes()).toEqual([target]);
        placed.add(q.buildTask.clef + names()[0]);
      }
    }
    expect(placed.size).toBe(24);
  });

  it("marks a wrong note with a ✗ and its label, and announces the selected note's verdict", () => {
    mount({ columns: [[C4], [note("E", 0, 4)]], editableCols: [0, 1] });
    ed.focusFirst();
    ed.setValidity(["error", "ok"]);
    expect(ed.el.querySelectorAll(".validity-mark").length).toBe(1);
    expect(ed.el.querySelector('.note-slot[data-col="0"]').getAttribute("aria-label")).toBe("C4 (not in the answer)");
    expect(ed.el.querySelector('.note-slot[data-col="1"]').getAttribute("aria-label")).toBe("E4 (fits the answer)");
    expect(ed.el.querySelector("[aria-live]").textContent).toBe("C4, not in the answer");
    ed.setValidity(null);
    expect(ed.el.querySelectorAll(".validity-mark").length).toBe(0);
    expect(ed.el.querySelector('.note-slot[data-col="0"]').getAttribute("aria-label")).toBe("C4");
  });

  it("freezes on destroy: notes, controls and piano input stop editing", () => {
    mount({ columns: [[C4]] });
    ed.destroy();
    const slot = ed.el.querySelector(".note-slot");
    expect(slot.getAttribute("tabindex")).toBe("-1");
    key(slot, "ArrowUp");
    ed.play([67]);
    ed.toggle(64);
    expect(names()).toEqual(["C4"]);
    expect([...ed.el.querySelectorAll(".staff-editor-btn")].every((b) => b.disabled)).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("staffEditor - piano entry and respelling", () => {
  const names = (ed) => ed.getNotes().map((n) => M.spelledName(n) + n.octave);

  it("writes a played chord as naturals and sharps, replacing the column", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4, note("E", 0, 4), note("G", 0, 4)]], range: trebleRange });
    ed.play([65, 69, 72]);
    expect(names(ed)).toEqual(["F4", "A4", "C5"]);
    ed.play([66, 70, 61]);
    expect(names(ed)).toEqual(["C♯4", "F♯4", "A♯4"]);
  });

  it("respells a note and keeps that spelling when the same pitch is played again", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4, note("E", 0, 4), note("G", 0, 4)]], range: trebleRange });
    ed.play([65, 70, 72]);
    const slot = [...ed.el.querySelectorAll(".note-slot")].find((s) => s.getAttribute("aria-label") === "A sharp 4");
    key(slot, "r");
    expect(names(ed)).toEqual(["F4", "B♭4", "C5"]);
    ed.play([65, 70, 72]);
    expect(names(ed)).toEqual(["F4", "B♭4", "C5"]);
  });

  it("spells two notes on one letter differently so both fit the column", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4]], range: trebleRange });
    ed.play([65, 66]);
    expect(names(ed)).toEqual(["F4", "G♭4"]);
  });

  it("fills the selected slot and moves on in a fixed-size answer", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4], [C4]], editableCols: [0, 1], range: trebleRange });
    ed.play([64]);
    ed.play([67]);
    expect(names(ed)).toEqual(["E4", "G4"]);
  });

  it("moves a played pitch by octaves into range", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4]], editableCols: [0], resizable: false, range: trebleRange });
    ed.play([40]);
    expect(names(ed)).toEqual(["E4"]);
  });

  it("toggles single pitches in and out of a chord", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4, note("E", 0, 4)]], range: trebleRange });
    ed.toggle(67);
    expect(names(ed)).toEqual(["C4", "E4", "G4"]);
    ed.toggle(60);
    expect(names(ed)).toEqual(["E4", "G4"]);
  });

  it("ignores black keys when accidentals are off", () => {
    const ed = SE.create({ clef: "treble", columns: [[C4]], range: trebleRange, allowAccidentals: false, resizable: false });
    ed.play([61]);
    expect(names(ed)).toEqual(["C4"]);
  });
});

describe("staffEditor - rhythm tools", () => {
  const n = (letter) => note(letter, 0, 4);
  beforeEach(() => { document.body.innerHTML = ""; });

  function rhythmEditor(extra) {
    const ed = SE.create(Object.assign({
      clef: "treble", timeSignature: "2/4", columns: [[n("C")], [n("D")], [n("E")]],
      rhythm: [{ duration: "q" }, { duration: "8" }, { duration: "8" }],
    }, extra));
    document.body.appendChild(ed.el);
    return ed;
  }
  const slots = (ed) => [...ed.el.querySelectorAll(".note-slot")];
  const press = (ed, i, k) => key(slots(ed)[i], k);

  it("sets values with the duration keys and cycles dots", () => {
    const ed = rhythmEditor({ tools: ["duration", "dot"] });
    press(ed, 0, "6");
    expect(ed.getModel().events[0].duration).toBe("h");
    press(ed, 0, ".");
    expect(ed.getModel().events[0].dots).toBe(1);
    press(ed, 0, ".");
    expect(ed.getModel().events[0].dots).toBe(0);
    expect(slots(ed)[0].getAttribute("aria-label")).toBe("C4, minim");
  });

  it("writes a breve with 8 and a second dot when two are allowed", () => {
    const ed = rhythmEditor({ tools: ["duration", "dot"], durations: ["breve", "w", "h", "q", "8"], maxDots: 2, timeSignature: "4/2" });
    press(ed, 0, "8");
    expect(ed.getModel().events[0].duration).toBe("breve");
    expect(slots(ed)[0].getAttribute("aria-label")).toBe("C4, breve");
    press(ed, 1, "6");
    press(ed, 1, ".");
    press(ed, 1, ".");
    expect(ed.getModel().events[1]).toMatchObject({ duration: "h", dots: 2 });
    expect(slots(ed)[1].getAttribute("aria-label")).toBe("D4, double-dotted minim");
    press(ed, 1, ".");
    expect(ed.getModel().events[1].dots).toBe(0);
  });

  it("ignores a duration key the task does not offer", () => {
    const ed = rhythmEditor({ tools: ["duration"], durations: ["q", "8"] });
    press(ed, 0, "6");
    expect(ed.getModel().events[0].duration).toBe("q");
    expect(ed.el.querySelectorAll(".staff-editor-btn[aria-label^='Make it']").length).toBe(2);
  });

  it("centres a rest made into a whole-bar rest, and a tap on it selects it", () => {
    const ed = rhythmEditor({
      tools: ["duration"], columns: [[n("C")], [n("D")], [n("B")], [n("E")], [n("F")]], editableCols: [0, 2], barlines: [1, 2],
      rhythm: [{ duration: "q" }, { duration: "q" }, { duration: "h", rest: true }, { duration: "q" }, { duration: "q" }],
    });
    press(ed, 2, "7");
    const svg = ed.el.querySelector("svg");
    const vb = svg.getAttribute("viewBox").split(" ").map(Number);
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: vb[2], height: vb[3] });
    const lines = [...svg.querySelectorAll(".vf-stavebarline rect")].map((r) => Number(r.getAttribute("x"))).sort((a, b) => a - b);
    const rest = slots(ed)[2].querySelector("text");
    const half = new globalThis.VexFlow.StaveNote({ keys: ["b/4"], duration: "wr" }).getGlyphWidth() / 2;
    const centre = Number(rest.getAttribute("x")) + half;
    expect(centre).toBeCloseTo((lines[1] + lines[2]) / 2, 0);
    slots(ed)[0].focus();
    ed.el.querySelector(".staff-editor-stage").dispatchEvent(new MouseEvent("click", {
      bubbles: true, clientX: centre, clientY: Number(rest.getAttribute("y")),
    }));
    expect(document.activeElement).toBe(slots(ed)[2]);
    expect(slots(ed)[2].getAttribute("aria-label")).toMatch(/^semibreve rest/);
  });

  it("turns a note into a rest and back, keeping its pitch", () => {
    const ed = rhythmEditor({ tools: ["rest"] });
    press(ed, 1, "0");
    expect(ed.getModel().events[1]).toMatchObject({ rest: true, notes: [n("D")] });
    expect(slots(ed)[1].getAttribute("aria-label")).toBe("quaver rest");
    press(ed, 1, "0");
    expect(ed.getModel().events[1].rest).toBe(false);
  });

  it("inserts after the selected note and deletes it, moving bar lines with it", () => {
    const ed = rhythmEditor({ tools: ["insert", "barline"] });
    press(ed, 0, "b");
    expect(ed.getModel().barlines).toEqual([0]);
    press(ed, 0, "i");
    expect(ed.getModel().events.length).toBe(4);
    expect(ed.getModel().barlines).toEqual([1]);
    press(ed, 1, "Delete");
    expect(ed.getModel().events.length).toBe(3);
    expect(ed.getModel().barlines).toEqual([0]);
  });

  it("refuses a bar line after the last note", () => {
    const ed = rhythmEditor({ tools: ["barline"] });
    press(ed, 2, "b");
    expect(ed.getModel().barlines).toEqual([]);
  });

  it("ties a note to the next, which takes its pitch", () => {
    const ed = rhythmEditor({ tools: ["tie"] });
    press(ed, 1, "t");
    const m = ed.getModel();
    expect(m.events[1].tie).toBe(true);
    expect(m.events[2].notes).toEqual([n("D")]);
  });

  it("beams only notes shorter than a crotchet, and splits a beam", () => {
    const ed = rhythmEditor({ tools: ["beam"], editableCols: [] });
    press(ed, 0, "g");
    expect(ed.getModel().beams).toEqual([]);
    press(ed, 1, "g");
    expect(ed.getModel().beams).toEqual([[1, 2]]);
    expect(slots(ed)[1].getAttribute("aria-label")).toBe("D4, quaver, beamed to the next");
    press(ed, 1, "g");
    expect(ed.getModel().beams).toEqual([]);
  });

  it("draws a beam broken at a bar line placed inside it, and keeps the beam in the model", () => {
    const ed = rhythmEditor({
      tools: ["barline"], editableCols: [], beams: [[0, 3]],
      columns: [[n("C")], [n("D")], [n("E")], [n("F")]],
      rhythm: [{ duration: "8" }, { duration: "8" }, { duration: "8" }, { duration: "8" }],
    });
    press(ed, 1, "b");
    expect(ed.getModel().beams).toEqual([[0, 3]]);
    expect(ed.getStaffSpec().beams).toEqual([[0, 1], [2, 3]]);
  });

  it("draws the beams the learner writes as written, across a bar line too", () => {
    const ed = rhythmEditor({ tools: ["beam"], editableCols: [], barlines: [1] });
    press(ed, 1, "g");
    expect(ed.getStaffSpec().beams).toEqual([[1, 2]]);
  });

  it("selects fixed notes for shape tools but never changes their pitch or value", () => {
    const ed = rhythmEditor({ tools: ["barline", "duration"], editableCols: [] });
    expect(slots(ed).every((s) => s.getAttribute("tabindex") === "0")).toBe(true);
    press(ed, 0, "ArrowUp");
    press(ed, 0, "6");
    expect(ed.getModel().events[0]).toMatchObject({ duration: "q", notes: [n("C")] });
  });

  it("groups equal values as a tuplet and ungroups them", () => {
    const ed = rhythmEditor({
      tools: ["tuplet"], editableCols: [],
      columns: [[n("C")], [n("D")], [n("E")], [n("F")]],
      rhythm: [{ duration: "8" }, { duration: "8" }, { duration: "8" }, { duration: "q" }],
    });
    press(ed, 1, "u");
    expect(ed.getModel().tuplets).toEqual([]);
    press(ed, 0, "u");
    expect(ed.getModel().tuplets).toEqual([[0, 2, 2]]);
    press(ed, 2, "u");
    expect(ed.getModel().tuplets).toEqual([]);
  });

  it("marks wrong events and gaps with a ✗ and names them in labels", () => {
    const ed = rhythmEditor({ tools: ["barline"] });
    ed.setMarks({ columns: { 2: "this goes past the end of the bar" }, boundaries: { 0: "a bar line is missing here" } }, "Not yet");
    expect(ed.el.querySelectorAll(".rhythm-marks .validity-mark").length).toBe(2);
    expect(ed.el.querySelectorAll(".rhythm-marks .gap-band").length).toBe(1);
    expect(slots(ed)[2].getAttribute("aria-label")).toMatch(/goes past the end of the bar/);
    expect(slots(ed)[0].getAttribute("aria-label")).toMatch(/after it, a bar line is missing here/);
    expect(ed.el.querySelector("[aria-live]").textContent).toBe("Not yet");
    ed.setMarks(null);
    expect(ed.el.querySelector(".rhythm-marks")).toBeNull();
  });

  it("reads back a model that survives JSON", () => {
    const ed = rhythmEditor({ tools: ["beam"], beams: [[1, 2]], barlines: [] });
    const m = ed.getModel();
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
    expect(m).toMatchObject({ timeSignature: "2/4", beams: [[1, 2]], tuplets: [] });
  });
});

describe("staffEditor - key signatures", () => {
  beforeEach(() => { document.body.innerHTML = ""; });
  const signs = (ed) => [...ed.el.querySelectorAll(".key-sign-slot")];
  const btn = (ed, label) => ed.el.querySelector(`.staff-editor-btn[aria-label="${label}"]`);

  function sigEditor() {
    const ed = SE.create({ clef: "treble", columns: [], tools: ["keysig"] });
    document.body.appendChild(ed.el);
    return ed;
  }

  it("adds sharps and flats from the keyboard, starting on the middle line", () => {
    const ed = sigEditor();
    key(ed.el.querySelector(".staff"), "#");
    key(signs(ed)[0], "b");
    expect(ed.getModel().signature).toEqual([note("B", 1, 4), note("B", -1, 4)]);
    expect(signs(ed)[1].getAttribute("aria-label")).toBe("Sign 2: flat on B4");
    expect(document.activeElement).toBe(signs(ed)[1]);
  });

  it("moves the selected sign by steps and removes it", () => {
    const ed = sigEditor();
    key(ed.el.querySelector(".staff"), "#");
    for (let i = 0; i < 4; i++) key(signs(ed)[0], "ArrowUp");
    expect(ed.getModel().signature).toEqual([note("F", 1, 5)]);
    key(signs(ed)[0], "Delete");
    expect(ed.getModel().signature).toEqual([]);
  });

  it("works from the buttons alone", () => {
    const ed = sigEditor();
    btn(ed, "Add a flat to the key signature").click();
    btn(ed, "Move the sign up a step").click();
    expect(ed.getModel().signature).toEqual([note("C", -1, 5)]);
  });

  it("moves the selected sign earlier or later with Shift+arrows and the buttons", () => {
    const ed = sigEditor();
    key(ed.el.querySelector(".staff"), "#");
    key(signs(ed)[0], "b");
    key(signs(ed)[1], "ArrowLeft", { shiftKey: true });
    expect(ed.getModel().signature).toEqual([note("B", -1, 4), note("B", 1, 4)]);
    expect(document.activeElement).toBe(signs(ed)[0]);
    key(signs(ed)[0], "ArrowLeft", { shiftKey: true });
    expect(ed.getModel().signature).toEqual([note("B", -1, 4), note("B", 1, 4)]);
    btn(ed, "Move the sign later in the key signature").click();
    expect(ed.getModel().signature).toEqual([note("B", 1, 4), note("B", -1, 4)]);
    expect(signs(ed)[1].classList.contains("active")).toBe(true);
  });

  it("adds a new sign straight after the selected one", () => {
    const ed = sigEditor();
    key(ed.el.querySelector(".staff"), "#");
    key(signs(ed)[0], "#");
    key(signs(ed)[0], "b");
    expect(ed.getModel().signature).toEqual([note("B", 1, 4), note("B", -1, 4), note("B", 1, 4)]);
    expect(document.activeElement).toBe(signs(ed)[1]);
  });

  it("acts on a sign reached by Tab", () => {
    const ed = sigEditor();
    key(ed.el.querySelector(".staff"), "#");
    key(signs(ed)[0], "b");
    signs(ed)[0].focus();
    btn(ed, "Move the sign later in the key signature").click();
    expect(ed.getModel().signature).toEqual([note("B", -1, 4), note("B", 1, 4)]);
  });

  it("stops at seven signs", () => {
    const ed = sigEditor();
    for (let i = 0; i < 9; i++) key(ed.el.querySelector(".staff"), "#");
    expect(ed.getModel().signature.length).toBe(7);
  });

  it("marks a wrong sign with a ✗ and names the problem", () => {
    const ed = sigEditor();
    key(ed.el.querySelector(".staff"), "#");
    ed.setMarks({ signs: { 0: "the first sharp is F♯" } });
    expect(ed.el.querySelectorAll(".rhythm-marks .validity-mark").length).toBe(1);
    expect(signs(ed)[0].getAttribute("aria-label")).toBe("Sign 1: sharp on B4 (the first sharp is F♯)");
  });
});

describe("staffEditor - help line", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  const shapes = () => SE.create({
    clef: "treble", timeSignature: "2/4", columns: [[C4], [note("D", 0, 4)]],
    rhythm: [{ duration: "q" }, { duration: "q" }], editableCols: [], tools: ["barline", "beam", "tuplet"],
  });
  const help = (ed) => ed.el.querySelector(".staff-editor-help").textContent;
  const buttons = (ed) => [...ed.el.querySelectorAll(".staff-editor-btn")].map((b) => b.textContent);
  function touchScreen(matches) {
    vi.stubGlobal("matchMedia", (q) => ({ matches: matches && q === "(pointer: coarse)" }));
  }
  const pointer = (ed, pointerType) => pointerDown(ed.el.querySelector(".staff-editor-stage"), pointerType);

  it("names the keys on a device with a mouse", () => {
    touchScreen(false);
    const text = help(shapes());
    expect(text).toContain("B adds or removes a bar line");
    expect(text).toContain("G beams");
    expect(text).not.toMatch(/\bTap\b/);
  });

  it("names the on-screen buttons on a touch screen, and no keys", () => {
    touchScreen(true);
    const text = help(shapes());
    expect(text).toContain("Tap | to add or remove a bar line after the selected note");
    expect(text).toContain("Beam joins");
    expect(text).toContain("The 3 button marks 3 notes");
    expect(text).not.toMatch(/\b[BGU] /);
  });

  it("only names buttons the editor draws", () => {
    touchScreen(true);
    const ed = SE.create({
      clef: "treble", timeSignature: "2/4", columns: [[C4], [note("D", 0, 4)]],
      rhythm: [{ duration: "q" }, { duration: "q" }], tools: ["duration", "dot", "rest", "tie", "insert", "barline", "beam", "tuplet"],
    });
    const text = help(ed);
    ["▲", "▼", "◀", "▶", "⇄", "•", "Rest", "⁀", "+", "✕", "|", "Beam"].forEach((glyph) => {
      expect(text).toContain(glyph);
      expect(buttons(ed)).toContain(glyph);
    });
  });

  it("follows the pointer the learner actually uses", () => {
    touchScreen(false);
    const ed = shapes();
    pointer(ed, "touch");
    expect(help(ed)).toContain("Tap |");
    pointer(ed, "mouse");
    expect(help(ed)).toContain("B adds");
  });
});

describe("staffEditor - writing in a key", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("steps onto the key's version of each letter", () => {
    const ed = SE.create({ clef: "treble", keySignature: M.keySignature("D", "major"), columns: [[note("E", 0, 4)]], range: trebleRange });
    document.body.appendChild(ed.el);
    key(ed.el.querySelector(".note-slot"), "ArrowUp");
    expect(ed.getNotes()).toEqual([note("F", 1, 4)]);
    key(ed.el.querySelector(".note-slot"), "ArrowUp");
    expect(ed.getNotes()).toEqual([note("G", 0, 4)]);
  });

  it("judges ordered answers note by note for live feedback", () => {
    const target = [C4, note("D", 0, 4)];
    expect(SE.slotValidity([note("D", 0, 4), C4], target, { ordered: true })).toEqual(["error", "error"]);
    expect(SE.slotValidity([note("D", 0, 4), C4], target)).toEqual(["ok", "ok"]);
  });
});

describe("staffEditor - saved answers", () => {
  const n = (letter) => note(letter, 0, 4);
  beforeEach(() => { document.body.innerHTML = ""; });
  const seed = () => ({
    clef: "treble", timeSignature: "2/4", tools: ["insert", "barline", "beam", "keysig"],
    columns: [[n("C")], [n("D")], [n("E")]], editableCols: [1, 2],
    rhythm: [{ duration: "q" }, { duration: "8" }, { duration: "8" }],
  });
  const slots = (ed) => [...ed.el.querySelectorAll(".note-slot")];

  it("starts again from a snapshot as it was left, through JSON", () => {
    const ed = SE.create(seed());
    document.body.appendChild(ed.el);
    key(slots(ed)[2], "i");
    key(slots(ed)[2], "ArrowUp");
    key(slots(ed)[0], "b");
    key(slots(ed)[1], "g");
    key(ed.el.querySelector(".staff"), "#");
    const saved = JSON.parse(JSON.stringify(ed.snapshot()));
    expect(saved.editable).toEqual([false, true, true, true]);

    const again = SE.create(Object.assign(seed(), { restore: saved }));
    document.body.appendChild(again.el);
    expect(again.snapshot()).toEqual(saved);
    expect(slots(again).map((s) => s.getAttribute("aria-label"))).toEqual(slots(ed).map((s) => s.getAttribute("aria-label")));
    expect(slots(again)[0].getAttribute("tabindex")).toBe("0");
    key(slots(again)[0], "ArrowUp");
    expect(again.getModel().events[0].notes).toEqual([n("C")]);
  });

  it("starts from the seed when the snapshot is corrupt or belongs to other notes", () => {
    const fresh = SE.create(seed()).snapshot();
    const tampered = (change) => {
      const s = JSON.parse(JSON.stringify(fresh));
      change(s);
      return SE.create(Object.assign(seed(), { restore: s })).snapshot();
    };
    expect(tampered((s) => { s.events[1].notes[0].letter = "H"; })).toEqual(fresh);
    expect(tampered((s) => { s.events[0].notes = [n("G")]; })).toEqual(fresh);
    expect(tampered((s) => { s.editable[0] = true; })).toEqual(fresh);
    expect(tampered((s) => { s.beams = [[2, 9]]; })).toEqual(fresh);
    expect(tampered((s) => { s.events[1].duration = "x"; })).toEqual(fresh);
    expect(SE.create(Object.assign(seed(), { restore: { events: "no" } })).snapshot()).toEqual(fresh);
    expect(tampered((s) => { s.events[2].notes = [n("A")]; }).events[2].notes).toEqual([n("A")]);
  });
});

describe("staffEditor - reset", () => {
  const n = (letter) => note(letter, 0, 4);
  beforeEach(() => { document.body.innerHTML = ""; });
  const mount = (options) => {
    const ed = SE.create(options);
    document.body.appendChild(ed.el);
    return ed;
  };
  const slots = (ed) => [...ed.el.querySelectorAll(".note-slot")];
  const rhythmTask = () => ({
    clef: "treble", timeSignature: "2/4", tools: ["insert", "duration", "barline", "beam", "tuplet", "keysig"],
    columns: [[n("C")], [n("D")], [n("E")], [n("F")]], editableCols: [1, 2, 3],
    rhythm: [{ duration: "q" }, { duration: "8" }, { duration: "8" }, { duration: "8" }],
    barlines: [0], beams: [[1, 2]], tuplets: [[1, 3, 2]],
  });

  it("puts back notes, rhythm, bar lines, beams, tuplets and key signature, every time", () => {
    const onChange = vi.fn();
    const ed = mount(Object.assign(rhythmTask(), { onChange }));
    const start = ed.snapshot();
    for (let round = 0; round < 2; round++) {
      key(slots(ed)[1], "ArrowUp");
      key(slots(ed)[1], "g");
      key(slots(ed)[2], "u");
      key(slots(ed)[2], "i");
      key(slots(ed)[2], "5");
      key(slots(ed)[0], "b");
      key(ed.el.querySelector(".staff"), "#");
      const edited = ed.snapshot();
      ["events", "editable", "barlines", "beams", "tuplets", "signature"].forEach((k) => expect(edited[k]).not.toEqual(start[k]));
      onChange.mockClear();
      ed.reset();
      expect(ed.snapshot()).toEqual(start);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(slots(ed)[0]);
    }
  });

  it("goes back to the seed, not to a restored answer", () => {
    const start = SE.create(rhythmTask()).snapshot();
    const other = mount(rhythmTask());
    key(slots(other)[1], "ArrowUp");
    const ed = mount(Object.assign(rhythmTask(), { restore: other.snapshot() }));
    expect(ed.snapshot()).not.toEqual(start);
    ed.reset();
    expect(ed.snapshot()).toEqual(start);
  });

  it("clears marks, and does nothing once locked", () => {
    const ed = mount({ clef: "treble", columns: [[C4]] });
    key(slots(ed)[0], "ArrowUp");
    ed.setValidity(["error"]);
    ed.reset();
    expect(ed.getNotes()).toEqual([C4]);
    expect(ed.el.querySelector(".note-slot.error, .validity-mark")).toBeNull();
    key(slots(ed)[0], "ArrowUp");
    ed.destroy();
    ed.reset();
    expect(ed.getNotes()).toEqual([n("D")]);
  });

  it("keeps focus on an empty key-signature staff", () => {
    const ed = mount({ clef: "treble", columns: [], tools: ["keysig"] });
    key(ed.el.querySelector(".staff"), "#");
    ed.reset();
    expect(ed.snapshot().signature).toEqual([]);
    expect(document.activeElement).toBe(ed.el.querySelector(".staff"));
  });
});

describe("staffEditor - long melodies", () => {
  const steps = ["C", "D", "E", "F", "G", "A", "B"];
  const melody = (count) => Array.from({ length: count }, (_, i) => [note(steps[i % 7], 0, 4 + Math.floor(i / 7) % 2)]);
  beforeEach(() => { document.body.innerHTML = ""; });

  function longEditor(count, extra) {
    const ed = SE.create(Object.assign({
      clef: "treble", timeSignature: "7/4", columns: melody(count), editableCols: [],
      rhythm: Array.from({ length: count }, () => ({ duration: "q" })), tools: ["barline"], endBar: "final",
    }, extra));
    document.body.appendChild(ed.el);
    return ed;
  }
  const systems = (ed) => [...ed.el.querySelectorAll(".staff-system")];

  it("wraps onto systems of at most 16 columns, sized alike, with every note a slot", () => {
    const ed = longEditor(65);
    const drawn = systems(ed);
    expect(drawn.length).toBe(5);
    const counts = drawn.map((s) => s.querySelectorAll(".note-slot").length);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(65);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(Math.max(...counts)).toBeLessThanOrEqual(16);
    const cols = [...ed.el.querySelectorAll(".note-slot")].map((s) => Number(s.dataset.col));
    expect(cols).toEqual(Array.from({ length: 65 }, (_, i) => i));
    expect(drawn[0].querySelectorAll(".vf-timesignature").length).toBe(1);
    expect(drawn.slice(1).every((s) => s.querySelectorAll(".vf-timesignature").length === 0)).toBe(true);
    expect(drawn.every((s) => s.querySelectorAll(".vf-clef").length === 1)).toBe(true);
  });

  it("keeps a short melody on one system", () => {
    expect(systems(longEditor(16)).length).toBe(1);
  });

  it("puts a bar line on a later system and moves between systems from the keyboard", () => {
    const ed = longEditor(65);
    const slot = (i) => ed.el.querySelector(`.note-slot[data-col="${i}"]`);
    key(slot(40), "b");
    expect(ed.getModel().barlines).toEqual([40]);
    expect(slot(40).getAttribute("aria-label")).toBe("A5, crotchet, then a bar line");
    const last = Number([...systems(ed)[0].querySelectorAll(".note-slot")].pop().dataset.col);
    key(slot(last), "ArrowRight");
    expect(document.activeElement).toBe(slot(last + 1));
    expect(systems(ed)[1].contains(document.activeElement)).toBe(true);
  });

  it("selects a note by clicking on its own system", () => {
    const ed = longEditor(65);
    const drawn = systems(ed);
    drawn.forEach((sys, i) => {
      const svg = sys.querySelector("svg");
      const vb = svg.getAttribute("viewBox").split(" ").map(Number);
      svg.getBoundingClientRect = () => ({ left: 0, top: i * 1000, width: vb[2], height: vb[3] });
    });
    const target = drawn[2].querySelector(".note-slot");
    const x = Number(target.querySelector("text").getAttribute("x")) + 4;
    ed.el.querySelector(".staff-editor-stage").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: 2000 + 60 }));
    expect(document.activeElement).toBe(target);
  });

  it("marks errors on whichever system holds them", () => {
    const ed = longEditor(65);
    ed.setMarks({ columns: { 60: "too long" }, boundaries: { 3: "a bar line is missing here" } });
    const drawn = systems(ed);
    expect(drawn[0].querySelectorAll(".rhythm-marks .validity-mark").length).toBe(1);
    expect(drawn[4].querySelectorAll(".rhythm-marks .validity-mark").length).toBe(1);
  });
});
