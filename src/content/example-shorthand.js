/* content/example-shorthand.js - a short way to write the notated examples in
 * lessons: notes as text, staves and scales built from them, and example(),
 * which times a stave's sound.
 *
 * Default export: the helpers.
 */
import M from "../music.js";
import N from "../notation.js";
import staffSound from "../staff-sound.js";
import buildTasks from "./build-tasks.js";

const { paceFor } = buildTasks;

// "C4 F#4:h. C4+E4+G4 -:q Eb5:8~" - pitch, then ":" and a duration with its
// dots; "+" stacks a chord, "-" is a rest. A final "~" ties to the
// next column and "*" marks one with an asterisk.
function line(text) {
  return text.trim().split(/\s+/).map((token) => {
    const [, pitches, duration, dots, flag] = /^([^:~*]+)(?::(\w+)(\.*))?([~*])?$/.exec(token);
    const rhythm = Object.assign({}, duration && { duration }, dots && { dots: dots.length }, flag && { [flag === "~" ? "tieToNext" : "mark"]: true });
    if (pitches === "-") return Object.assign({ rest: true }, rhythm);
    const chord = pitches.split("+").map((p) => {
      const [, name, octave] = /^(.+?)(\d)$/.exec(p);
      return M.parseSpelled(name, Number(octave));
    });
    Object.assign(chord[0], rhythm);
    return chord.length > 1 ? chord : chord[0];
  });
}

// Prints `texts` above the columns, one each; a null leaves its column bare.
function above(notes, texts) {
  return notes.map((column, i) => {
    if (texts[i] == null) return column;
    const [head, ...others] = [].concat(column);
    const labelled = Object.assign({}, head, { text: String(texts[i]) });
    return others.length ? [labelled, ...others] : labelled;
  });
}

const letters = (notes) => notes.map((n) => M.spelledName(n));
const treble = (notes, extra) => Object.assign({ clef: "treble", notes }, extra);
const bass = (notes, extra) => Object.assign({ clef: "bass", notes }, extra);
const inKey = (key, mode, extra) => Object.assign({ keySignature: M.keySignature(key, mode) }, extra);

const grand = (upper, lower) => ({ brace: true, staves: [upper, lower] });
const signature = (key) => grand(treble([], inKey(key, "major")), bass([], inKey(key, "major")));
const keyScale = (key, type, texts = []) => treble(above(M.scale(key, type), texts), inKey(key, type === "major" ? "major" : "minor"));

// Prints every note's letter above it, and describes the spec without the repeats.
function lettered(spec) {
  const withLetters = (stave) => Object.assign({}, stave, { notes: above(stave.notes, letters(stave.notes)) });
  const shown = spec.staves ? Object.assign({}, spec, { staves: spec.staves.map(withLetters) }) : withLetters(spec);
  return Object.assign(shown, { label: N.describe(spec) });
}
const named = (clef, notes, extra) => lettered(Object.assign({ clef, notes }, extra));

const DEGREES = [1, 2, 3, 4, 5, 6, 7, 8];

function example(caption, spec, sound = staffSound.soundOf(spec)) {
  if (!sound) return { caption, spec, sound };
  const total = Math.max(...sound.map((e) => e.at + e.beats));
  return { caption, spec, sound, beatSec: paceFor(total, Math.min(...sound.map((e) => e.beats))) };
}

const api = { line, above, treble, bass, inKey, grand, signature, keyScale, lettered, named, DEGREES, example };

export default api;
