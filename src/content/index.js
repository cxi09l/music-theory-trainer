/* content/index.js - assembles the written and aural curricula, explainers,
 * reference and authoring helpers into the public surface.
 *
 * Default export: the module's API object.
 */
import O from "../core/objectives.js";
import helpers from "./helpers.js";
import termsData from "./data/terms.js";
import signsData from "./data/signs.js";
import buildTasks from "./build-tasks.js";
import terminologyGenerators from "./generators/terminology.js";
import writtenCurriculum from "./curriculum.js";
import referenceContent from "./reference.js";
import auralCurriculum from "./aural/curriculum.js";
import auralExam from "./aural/exam.js";

const { pick, choices, staffBlock } = helpers;
const { buildNoteQuestion, buildTonicTriadQuestion, buildIntervalAboveQuestion,
  buildHarmonicSeventhQuestion, buildDominantSeventhQuestion } = buildTasks;
const { TERMS } = termsData;
const { SIGNS } = signsData;
const { synonyms } = terminologyGenerators;
const { grades, explainers } = writtenCurriculum;
const { auralGrades } = auralCurriculum;
const { reference } = referenceContent;

[...grades, ...auralGrades].forEach((grade) => O.attach(grade.topics));

const api = {
  grades, explainers, reference,
  helpers: {
    choices, pick, staffBlock,
    buildNoteQuestion, buildTonicTriadQuestion, buildIntervalAboveQuestion,
    buildHarmonicSeventhQuestion, buildDominantSeventhQuestion,
    terms: Object.freeze(TERMS), signs: Object.freeze(SIGNS), synonyms,
  },
  auralGrades,
  auralExam,
};

export default api;
