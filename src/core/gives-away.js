/* core/gives-away.js - whether a worked example would answer a question.
 *
 * Default export: the module's API object.
 *   givesAway(example, question) -> true if the example's music is the
 *        question's music, or the answer the learner has to write. Octaves and
 *        note order are ignored.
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

const api = { givesAway };

export default api;
