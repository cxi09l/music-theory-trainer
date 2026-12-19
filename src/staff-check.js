/* staff-check.js - grades an answer built in the staff editor.
 *
 * check(spec, model) takes a build task's `check` spec and the editor's
 * getModel() and returns { correct, marks, message }: `marks.columns[i]`,
 * `marks.boundaries[i]` and `marks.signs[i]` say what is wrong at that event,
 * gap or key-signature sign, for the editor's setMarks().
 *
 * Rhythm checks ("barlines", "bar-total", "beams", "tuplets") live in
 * rhythm-model.js. The pitch checks here:
 *   "notes"      { target }        each event's note, in order, exactly
 *   "chord"      { target }        one chord: the target's notes from the
 *                                   bottom up, in any octave
 *   "enharmonic" { given }         one note at the same pitch as `given`,
 *                                   spelt with another letter
 *   "signature"  { target, label } a key signature's signs, in order, each on
 *                                   its standard line or space
 *
 * Default export: the module's API object.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

const SIGN = { 1: "sharp", "-1": "flat" };
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh"];

function name(n) { return M.spelledName(n) + n.octave; }
function same(a, b) { return a.letter === b.letter && a.accidental === b.accidental && a.octave === b.octave; }
function pitchClass(n) { return M.spelledName(n); }

function marksOf() { return { columns: {}, boundaries: {}, signs: {} }; }

function result(marks, message) {
  const correct = ["columns", "boundaries", "signs"].every((k) => !Object.keys(marks[k]).length);
  return { correct, marks, message: correct ? "" : message };
}

function checkNotes(model, spec) {
  const marks = marksOf();
  const notes = model.events.map((e) => e.notes[0]);
  notes.forEach((n, i) => {
    const want = spec.target[i];
    if (!want || !same(n, want)) marks.columns[i] = want ? `should be ${name(want)}` : "not needed";
  });
  const wrong = Object.keys(marks.columns).length;
  return result(marks, `${wrong} note${wrong === 1 ? " is" : "s are"} not right yet.`);
}

function checkChord(model, spec) {
  const marks = marksOf();
  const built = M.byPitch(model.events[0].notes);
  const want = spec.target.map(pitchClass);
  const have = built.map(pitchClass);
  let message = "";
  if (have.length !== want.length || [...have].sort().join() !== [...want].sort().join()) {
    message = `The chord needs ${want.join(", ")}.`;
  } else if (have.join() !== want.join()) {
    message = `The notes are right, but ${want[0]} belongs at the bottom, then ${want.slice(1).join(", then ")} above it.`;
  }
  if (message) marks.columns[0] = message;
  return result(marks, message);
}

function checkEnharmonic(model, spec) {
  const marks = marksOf();
  const n = model.events[0].notes[0];
  const given = spec.given;
  let message = "";
  if (M.spelledToMidi(n) !== M.spelledToMidi(given)) message = `${name(n)} is not the same pitch as ${name(given)}.`;
  else if (n.letter === given.letter) message = "That is the same spelling: use another letter name.";
  if (message) marks.columns[0] = message;
  return result(marks, message);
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
  return result(marks, answer);
}

const CHECKS = { notes: checkNotes, chord: checkChord, enharmonic: checkEnharmonic, signature: checkSignature };

function check(spec, model) {
  if (CHECKS[spec.check]) return CHECKS[spec.check](model, spec);
  return RM.check(spec, model);
}

const api = { check };

export default api;
