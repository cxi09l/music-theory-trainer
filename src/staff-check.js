/* staff-check.js - grades an answer built in the staff editor.
 *
 * check(spec, model) takes a build task's `check` spec and the editor's
 * getModel() and returns { correct, marks, message, hint, hintMarks }: `marks.columns[i]`,
 * `marks.boundaries[i]` and `marks.signs[i]` say what is wrong at that event,
 * gap or key-signature sign, for the editor's setMarks(). `hint` and
 * `hintMarks` are their answer-free counterparts, for a learner trying again.
 *
 * Rhythm checks ("barlines", "bar-total", "gap", "whole-bar-rest", "beams",
 * "tuplets") live in rhythm-model.js. The pitch checks here:
 *   "notes"      { target }        each event's note, in order, exactly
 *   "chord"      { target }        one chord: the target's notes from the
 *                                   bottom up, in any octave
 *   "enharmonic" { given }         one note at the same pitch as `given`,
 *                                   spelt with another letter
 *   "signature"  { target, label } a key signature's signs, in order, each on
 *                                   its standard line or space
 *   "chromatic"  { tonic, descending } a chromatic scale over an octave in
 *                                   any spelling that keeps the rules: every
 *                                   step a semitone, no letter name more than
 *                                   twice, and the same spelling at each end
 *
 * whyWrong(pairs) says what is wrong with some of the learner's notes, given as
 * [note, the note wanted there or null], naming only notes they wrote.
 *
 * Default export: the module's API object.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

const SIGN = M.ACCIDENTAL_WORD;
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh"];
const name = M.spelledNoteName;

function marksOf() { return { columns: {}, boundaries: {}, signs: {} }; }

const { result } = RM;

// A one-note answer is marked on its only column.
function singleMark(message, hint) {
  const marks = marksOf();
  if (message) marks.columns[0] = message;
  return result(marks, message, { hint });
}

function wrongNotes(count) { return `${count} note${count === 1 ? " is" : "s are"} not right yet.`; }

/** @type {[(n: any, want: any) => boolean, string, string][]} */
const SLIPS = [
  [(n, want) => !want || n.letter !== want.letter, "is not the letter you need", "are not the letters you need"],
  [(n, want) => n.accidental !== want.accidental, "has the right letter, so check its sharp or flat", "have the right letters, so check their sharps or flats"],
  [() => true, "is the right note in the wrong octave", "are the right notes in the wrong octave"],
];
const MAX_NAMED = 3;

function whyWrong(pairs) {
  const groups = SLIPS.map(() => []);
  pairs.forEach(([n, want]) => groups[SLIPS.findIndex(([is]) => is(n, want))].push(M.spelledName(n)));
  return groups.map((names, i) => {
    const each = [...new Set(names)];
    if (!each.length) return "";
    const who = each.length > MAX_NAMED ? `${names.length} notes` : M.andList(each.map((x) => `<b>${x}</b>`));
    return `${who} ${SLIPS[i][each.length > 1 ? 2 : 1]}.`;
  }).filter(Boolean).join(" ");
}

function checkNotes(model, spec) {
  const marks = marksOf();
  const notes = model.events.map((e) => e.notes[0]);
  notes.forEach((n, i) => {
    const want = spec.target[i];
    if (!want || !M.sameSpelling(n, want)) marks.columns[i] = want ? `should be ${name(want)}` : "not needed";
  });
  const wrong = Object.keys(marks.columns).map(Number);
  return result(marks, wrongNotes(wrong.length), { hint: whyWrong(wrong.map((i) => [notes[i], spec.target[i]])) });
}

function checkChord(model, spec) {
  const want = spec.target.map(M.spelledName);
  const notes = M.byPitch(model.events[0].notes);
  const have = notes.map(M.spelledName);
  if (have.length !== want.length || [...have].sort().join() !== [...want].sort().join()) {
    const strays = notes.filter((n) => !want.includes(M.spelledName(n)));
    return singleMark(`The chord needs ${want.join(", ")}.`, have.length !== want.length ? `The chord needs ${want.length} notes.`
      : strays.length ? whyWrong(strays.map((n) => [n, spec.target.find((t) => t.letter === n.letter)])) : "One note is there twice.");
  }
  if (have.join() !== want.join()) {
    return singleMark(`The notes are right, but ${want[0]} belongs at the bottom, then ${want.slice(1).join(", then ")} above it.`,
      "The notes are right, but they are stacked in the wrong order.");
  }
  return singleMark("");
}

function checkEnharmonic(model, spec) {
  const n = model.events[0].notes[0];
  const given = spec.given;
  let message = "";
  if (M.spelledToMidi(n) !== M.spelledToMidi(given)) message = `${name(n)} is not the same pitch as ${name(given)}.`;
  else if (n.letter === given.letter) message = "That is the same spelling: use another letter name.";
  return singleMark(message, message);
}

function checkSignature(model, spec) {
  const marks = marksOf();
  const have = model.signature || [];
  const want = spec.target;
  have.forEach((n, i) => {
    const w = want[i];
    if (!w) { marks.signs[i] = "not part of this key signature"; return; }
    if (n.accidental !== w.accidental) marks.signs[i] = `should be a ${SIGN[w.accidental]}`;
    else if (n.letter !== w.letter) marks.signs[i] = `the ${ORDINAL[i]} ${SIGN[w.accidental]} is ${M.spelledName(w)}`;
    else if (n.octave !== w.octave) marks.signs[i] = `${M.spelledName(w)} goes an octave ${n.octave > w.octave ? "lower" : "higher"} in this clef`;
  });
  const missing = want.length - have.length;
  const list = want.map((w) => M.spelledName(w)).join(", ");
  const answer = want.length ? `${spec.label} has ${want.length} ${SIGN[want[0].accidental]}${want.length === 1 ? "" : "s"}: ${list}.` : `${spec.label} has no sharps or flats.`;
  if (missing > 0) marks.signs[have.length] = `${missing} sign${missing === 1 ? " is" : "s are"} missing`;
  const hint = missing > 0 ? "There are too few signs." : missing < 0 ? "There are too many signs."
    : have.some((n, i) => n.accidental !== want[i].accidental) ? "Check whether this key takes sharps or flats."
      : "The number of signs is right. Check their order, and the line or space each one sits on.";
  return result(marks, answer, { hint, missing: { signs: [have.length] } });
}

function checkChromatic(model, spec) {
  const marks = marksOf();
  const notes = model.events.map((e) => e.notes[0]);
  const dir = spec.descending ? -1 : 1;
  notes.forEach((n, i) => {
    if (i === 0) return;
    const prev = notes[i - 1];
    if (M.spelledToMidi(n) - M.spelledToMidi(prev) !== dir) {
      marks.columns[i] = `should be a semitone ${dir > 0 ? "above" : "below"} ${name(prev)}`;
    }
  });
  const last = notes.length - 1;
  const top = Object.assign({}, spec.tonic, { octave: spec.tonic.octave + dir });
  if (!marks.columns[last] && !M.sameSpelling(notes[last], top)) marks.columns[last] = `should be spelled ${name(top)}, like the first note`;
  // The end notes' spelling is fixed, so a letter used too often is marked
  // on the inner notes that take it past two.
  M.LETTERS.forEach((letter) => {
    const at = notes.map((n, i) => (n.letter === letter ? i : -1)).filter((i) => i >= 0);
    const inner = at.filter((i) => i !== 0 && i !== last);
    inner.slice(Math.max(0, 2 - (at.length - inner.length))).forEach((i) => {
      if (!marks.columns[i]) marks.columns[i] = `${letter} is already used twice: spell this note with another letter`;
    });
  });
  const wrong = Object.keys(marks.columns).length;
  const message = `${wrong} note${wrong === 1 ? " needs" : "s need"} changing. Every step must be a semitone, no letter name may be used more than twice, and the scale must end on the same spelling it starts on.`;
  return result(marks, message, { hint: message });
}

const CHECKS = { chromatic: checkChromatic, notes: checkNotes, chord: checkChord, enharmonic: checkEnharmonic, signature: checkSignature };

function check(spec, model) {
  if (CHECKS[spec.check]) return CHECKS[spec.check](model, spec);
  return RM.check(spec, model);
}

const api = { check, whyWrong };

export default api;
