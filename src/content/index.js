/* content/index.js - assembles the curriculum, explainers, reference and
 * authoring helpers into the public surface.
 *
 * Public surface: global `MTT.content`.
 */
(function (global) {
  "use strict";

  const O = global.MTT.objectives;
  const P = global.MTT.contentParts;
  const { pick, choices, staffBlock, buildNoteQuestion, buildTonicTriadQuestion,
    buildIntervalAboveQuestion, buildHarmonicSeventhQuestion, buildDominantSeventhQuestion } = P.helpers;
  const { TERMS, SIGNS } = P.data;
  const { synonyms } = P.generators;
  const { grades, explainers } = P.curriculum;
  const { reference } = P.reference;

  grades.forEach((grade) => O.attach(grade.topics));

  const api = {
    grades, explainers, reference,
    helpers: {
      choices, pick, staffBlock,
      buildNoteQuestion, buildTonicTriadQuestion, buildIntervalAboveQuestion,
      buildHarmonicSeventhQuestion, buildDominantSeventhQuestion,
      terms: Object.freeze(TERMS), signs: Object.freeze(SIGNS), synonyms,
    },
  };

  global.MTT = global.MTT || {};
  global.MTT.content = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
