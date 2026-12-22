/* content/vocabulary.js - the terms and signs each grade adds, in groups small
 * enough to learn at one sitting.
 *
 * Default export: the module's API object.
 *   listed(grade) -> HTML naming everything new at the grade, for its lesson
 *   steps(grade, objectives) -> [{ objectiveId, title, words, check }] covering
 *        those words once each. `objectives` are the topic's; check(rng) asks
 *        about one of the group's words.
 */
import N from "../notation.js";
import rng from "../core/rng.js";
import objectivesApi from "../core/objectives.js";
import helpers from "./helpers.js";
import termsData from "./data/terms.js";
import signsData from "./data/signs.js";
import terminology from "./generators/terminology.js";

const { andList, cap, pick } = helpers;
const { TERMS, LANG_NAME } = termsData;
const { SIGNS } = signsData;
const { aboutTerm, aboutSign, termsUpTo, signsUpTo } = terminology;

const TERM_GROUPS = { tempo: "Speed", tempochange: "Changing speed", dynamics: "Dynamics", articulation: "Touch",
  technique: "Playing directions", expression: "Character", navigation: "Finding your way", qualifier: "Small words" };
const FOREIGN = ["Fr.", "Ger."];
const MAX_TERMS = 6;
const MAX_SIGNS = 4;

const signsAt = (grade) => SIGNS.filter((s) => s.lvl === grade);

function termGroups(grade) {
  const terms = TERMS.filter((t) => t.lvl === grade);
  return Object.entries(TERM_GROUPS)
    .map(([cat, label]) => ({ label, list: terms.filter((t) => t.cat === cat && !FOREIGN.includes(t.lang)) }))
    .concat(FOREIGN.map((lang) => ({ label: LANG_NAME[lang], list: terms.filter((t) => t.lang === lang) })))
    .filter((g) => g.list.length);
}

function listed(grade) {
  const signs = signsAt(grade);
  return "<p><b>New at this grade</b>, on top of everything from the grades before:</p><ul>"
    + termGroups(grade).map((g) => `<li>${g.label}: ${andList(g.list.map((t) => `<i>${t.term}</i>`))}</li>`).join("")
    + (signs.length ? `<li>Signs: ${andList(signs.map((x) => [].concat(x.glyph || []).map((g) => N.glyphBeside(g) + " ").join("") + x.name))}</li>` : "")
    + "</ul>";
}

// Parts of nearly equal size, none longer than `max`.
function split(list, max) {
  const parts = Math.ceil(list.length / max);
  return Array.from({ length: parts }, (_, i) =>
    list.slice(Math.round((i * list.length) / parts), Math.round(((i + 1) * list.length) / parts)));
}

// Small neighbouring groups share a step, and a large one is split.
function termBatches(grade) {
  const batches = [];
  termGroups(grade).forEach(({ label, list }) => split(list, MAX_TERMS).forEach((part) => {
    const last = batches[batches.length - 1];
    if (last && last.list.length + part.length <= MAX_TERMS) {
      if (!last.labels.includes(label)) last.labels.push(label);
      last.list.push(...part);
    } else {
      batches.push({ labels: [label], list: part.slice() });
    }
  }));
  return batches;
}

const titleOf = (labels) => andList(labels.map((label, i) => (i && !Object.values(LANG_NAME).includes(label) ? label.toLowerCase() : label)));

function steps(grade, objectives) {
  const find = (kind) => objectives.find((o) => o.id === `terminology.${kind}.g${grade}`);
  const step = (objective, title, words, ask) => ({
    objectiveId: objective.id, title, words, check: objectivesApi.wrap(objective, ask),
  });
  const terms = termBatches(grade).map(({ labels, list }) => step(find("terms"), titleOf(labels),
    list.map((t) => ({ name: t.term, language: LANG_NAME[t.lang], meaning: t.meaning, note: t.note, spec: null })),
    (r) => aboutTerm(r, pick(r, list), termsUpTo(grade), r.next())));
  const signs = split(signsAt(grade), MAX_SIGNS).map((list) => step(find("signs"), `Signs: ${andList(list.map((s) => s.name))}`,
    list.map((s) => ({ name: cap(s.name), language: null, meaning: s.meaning, note: s.note, spec: s.spec(rng.create(s.id)) })),
    (r) => aboutSign(r, pick(r, list), signsUpTo(grade), r.next())));
  return terms.concat(signs);
}

const api = { listed, steps };

export default api;
