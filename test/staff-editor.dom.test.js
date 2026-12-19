// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

const { music: M, notation: N, staffEditor: SE } = globalThis.MTT;

const note = (letter, accidental, octave) => ({ letter, accidental, octave });
const C4 = note("C", 0, 4);
const trebleRange = { minMidi: M.noteToMidi("C4"), maxMidi: M.noteToMidi("C6") };

function key(el, k, opts = {}) {
  el.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true }, opts)));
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

  it("applies validity classes and survives a re-render", () => {
    mount({ columns: [[C4], [note("E", 0, 4)]], editableCols: [0, 1] });
    ed.setValidity(["error", "ok"]);
    expect(ed.el.querySelector('.note-slot[data-col="0"]').classList.contains("error")).toBe(true);
    expect(ed.el.querySelector('.note-slot[data-col="1"]').classList.contains("ok")).toBe(true);
    // A nudge re-renders the SVG; the validity styling must be re-applied.
    key(ed.el.querySelector('.note-slot[data-col="1"]'), "ArrowUp");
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

  it("refuses to move a note onto a line or space another note in the column holds", () => {
    mount({ columns: [[C4, note("D", 0, 4)]] });
    ed.focusFirst();
    key(document.activeElement, "ArrowUp");
    expect(names()).toEqual(["C4", "D4"]);
    key(document.activeElement, "ArrowUp", { shiftKey: true });
    expect(names()).toEqual(["C#4", "D4"]);
  });

  it("adds a note where the staff is clicked, and selects one that is already there", () => {
    mount({ columns: [[C4]] });
    const svg = ed.el.querySelector("svg");
    const vb = svg.getAttribute("viewBox").split(" ").map(Number);
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: vb[2], height: vb[3] });
    const stage = ed.el.querySelector(".staff-editor-stage");
    // The stave's first path is its top line (F5); B4 is two spaces lower.
    const topY = Math.floor(Number(/^M[\d.]+ ([\d.]+)/.exec(ed.el.querySelector(".vf-stave path").getAttribute("d"))[1]));
    const click = (y) => stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: y }));
    click(topY + 20);
    expect(names()).toEqual(["C4", "B4"]);
    click(topY + 20);
    expect(names()).toEqual(["C4", "B4"]);
  });

  it("selects the nearest note on a touch a step off, where a mouse click adds one", () => {
    mount({ columns: [[note("E", 0, 4)]] });
    const svg = ed.el.querySelector("svg");
    const vb = svg.getAttribute("viewBox").split(" ").map(Number);
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: vb[2], height: vb[3] });
    const stage = ed.el.querySelector(".staff-editor-stage");
    // Top line F5 to E4 is eight steps of half a space (5 units) each; F4 is one step above E4.
    const topY = Math.floor(Number(/^M[\d.]+ ([\d.]+)/.exec(ed.el.querySelector(".vf-stave path").getAttribute("d"))[1]));
    const f4 = topY + 7 * 5;
    const tap = (pointerType) => {
      const down = new MouseEvent("pointerdown", { bubbles: true });
      Object.defineProperty(down, "pointerType", { value: pointerType });
      stage.dispatchEvent(down);
      stage.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: f4 }));
    };
    tap("touch");
    expect(names()).toEqual(["E4"]);
    tap("mouse");
    expect(names()).toEqual(["E4", "F4"]);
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
