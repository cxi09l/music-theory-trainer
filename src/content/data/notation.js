/* content/data/notation.js - note pools for reading each clef, and the
 * enharmonic pairs.
 */
(function (global) {
  "use strict";

  const N = global.MTT.notation;
  const P = global.MTT.contentParts;

  const READ_RANGES = {
    treble: [["C", 4], ["E", 4], ["G", 4], ["B", 4], ["D", 5], ["F", 5], ["A", 5], ["F", 4], ["A", 4], ["C", 5], ["E", 5], ["G", 5]],
    bass: [["G", 2], ["B", 2], ["D", 3], ["F", 3], ["A", 3], ["C", 3], ["E", 3], ["G", 3], ["C", 4], ["A", 2], ["E", 2], ["F", 2]],
  };

  const ALTO_NOTES = [
    ["C", 3], ["D", 3], ["E", 3],
    ["F", 3], ["G", 3], ["A", 3], ["B", 3], ["C", 4], ["D", 4], ["E", 4],
    ["F", 4], ["G", 4], ["A", 4], ["B", 4], ["C", 5], ["D", 5], ["E", 5],
  ];

  const ENHARM = [
    { a: "F𝄪", b: "G", play: "G", why: `a double sharp ${N.glyphBeside("double sharp")} raises a note two semitones, so F𝄪 is two above F` },
    { a: "C𝄪", b: "D", play: "D", why: "C𝄪 is two semitones above C" },
    { a: "G𝄪", b: "A", play: "A", why: "G𝄪 is two semitones above G" },
    { a: "A𝄪", b: "B", play: "B", why: "A𝄪 is two semitones above A" },
    { a: "B𝄫", b: "A", play: "A", why: `a double flat ${N.glyphBeside("double flat")} lowers a note two semitones` },
    { a: "D𝄫", b: "C", play: "C", why: "D𝄫 is two semitones below D" },
    { a: "E♯", b: "F", play: "F", why: "E to F is already only a semitone, so E♯ is F" },
    { a: "B♯", b: "C", play: "C", _oct: [4, 5], why: "B to C is only a semitone, so B♯ is C" },
    { a: "C♭", b: "B", play: "B", _oct: [5, 4], why: "C down to B is a semitone, so C♭ is B" },
    { a: "F♭", b: "E", play: "E", why: "F down to E is a semitone, so F♭ is E" },
    { a: "G♯", b: "A♭", play: "Ab", why: "the black key between G and A, spelled either way" },
    { a: "A♯", b: "B♭", play: "Bb", why: "the same black key, spelled up from A or down from B" },
    { a: "C♯", b: "D♭", play: "Db", why: "the black key between C and D" },
    { a: "D♯", b: "E♭", play: "Eb", why: "the black key between D and E" },
    { a: "F♯", b: "G♭", play: "Gb", why: "the black key between F and G" },
  ];

  const CLEFS = ["treble", "alto", "tenor", "bass"];
  const TENOR_NOTES = [["D", 3], ["E", 3], ["F", 3], ["G", 3], ["A", 3], ["B", 3], ["C", 4], ["D", 4], ["E", 4], ["F", 4], ["G", 4]];

  const api = { READ_RANGES, ALTO_NOTES, ENHARM, CLEFS, TENOR_NOTES };

  Object.assign(P.data, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
