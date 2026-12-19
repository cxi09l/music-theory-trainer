/* content/data/keys.js - the key pools each grade draws its keys from.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const P = global.MTT.contentParts;

  // Grade 4 caps at five sharps/flats; M.MAJOR_SIGNATURES goes further (to
  // support Grade 5's g5-key-id), so filter down to this topic's own scope.
  const GRADE3_MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES).filter((k) => Math.abs(M.MAJOR_SIGNATURES[k]) <= 4);
  const GRADE3_MINOR_KEYS = ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"];
  const GRADE2_MAJOR_KEYS = ["C", "G", "D", "A", "F", "Bb", "Eb"];
  const GRADE2_MINOR_KEYS = ["A", "E", "D"];
  const GRADE3_NEW_MAJORS = GRADE3_MAJOR_KEYS.filter((k) => !GRADE2_MAJOR_KEYS.includes(k));
  const GRADE3_NEW_MINORS = GRADE3_MINOR_KEYS.filter((k) => !GRADE2_MINOR_KEYS.includes(k));
  const GRADE4_MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES).filter((k) => Math.abs(M.MAJOR_SIGNATURES[k]) <= 5);
  const GRADE4_MINOR_KEYS = ["A", "E", "B", "F#", "C#", "G#", "D", "G", "C", "F", "Bb"];

  // Grade 5 caps at six sharps/flats, so both key pools exclude the 7-accidental
  // extremes (C#/Cb major, A#/Ab minor) that M.MAJOR_SIGNATURES also carries.
  const ALL_MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES).filter((k) => Math.abs(M.MAJOR_SIGNATURES[k]) <= 6);
  const ALL_MINOR_KEYS = ["A", "E", "B", "F#", "C#", "G#", "D#", "D", "G", "C", "F", "Bb", "Eb"];

  const api = { GRADE3_MAJOR_KEYS, GRADE3_MINOR_KEYS, GRADE3_NEW_MAJORS, GRADE3_NEW_MINORS,
    GRADE4_MAJOR_KEYS, GRADE4_MINOR_KEYS, ALL_MAJOR_KEYS, ALL_MINOR_KEYS };

  Object.assign(P.data, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
