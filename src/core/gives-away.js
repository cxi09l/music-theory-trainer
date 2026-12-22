/* core/gives-away.js - whether teaching shown beside a question would answer it.
 *
 * Default export: the module's API object.
 *   givesAway(example, question) -> true if the example's music is the
 *        question's music, or the answer the learner has to write. Octaves and
 *        note order are ignored.
 *   namesAnswer(html, question, choice) -> true if the text names the
 *        question's answer. Mentions of `choice`, when given, don't count: a
 *        note on "dotted minim" does not name "minim".
 */
import notation from "../notation.js";

const spelling = (notes) => [...new Set(notes.filter((n) => n.letter).map((n) => n.letter + n.accidental))].sort().join(" ");

// What a stave could give away: its key signature when it holds no notes,
// otherwise its notes together and each chord in it.
function contents(stave) {
  const columns = notation.voicesOf(stave).flat();
  if (!columns.length) return stave.keySignature ? [spelling(notation.keySignatureNotes(stave.keySignature, stave.clef))] : [];
  return [columns.flat(), ...columns.filter((c) => c.length > 1)].map(spelling);
}

const contentsOf = (spec) => (spec.staves || [spec]).flatMap(contents);

function givesAway(example, question) {
  const task = question.buildTask;
  const target = task && (task.target || (task.check && task.check.target));
  const asked = notation.staffSpecs(question.prompt).flatMap(contentsOf).concat(target ? spelling(target.flat()) : []);
  const shown = new Set(contentsOf(example.spec));
  return asked.some((music) => shown.has(music));
}

// Case tells a one-letter answer from a word: the note A, not the article.
function words(html, caseSensitive) {
  const text = notation.plainText(String(html));
  return (caseSensitive ? text : text.toLowerCase()).split(/[^\p{L}\p{N}♯♭♮𝄪𝄫#°ø/]+/u).filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

function namesAnswer(html, question, choice) {
  const caseSensitive = notation.plainText(String(question.answer)).length === 1;
  const phrase = (s) => ` ${words(s, caseSensitive).join(" ")} `;
  const text = choice == null ? phrase(html) : phrase(html).split(phrase(choice)).join(" | ");
  return text.includes(phrase(question.answer));
}

const api = { givesAway, namesAnswer };

export default api;
