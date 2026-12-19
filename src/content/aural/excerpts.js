/* content/aural/excerpts.js - short excerpts of public-domain music for the
 * transfer stage of contextual aural questions.
 *
 * The notes come from machine-readable editions by scripts/excerpts/, never
 * from memory, and land in excerpts-data.js. Each excerpt is a score for
 * content/aural/performance.js plus:
 *
 *   id, composer, work, date, period
 *   key, mode, metre, beatsPerBar, beatUnit, tempo: { marking, bpm }
 *   facts:      what questions may ask about it (tonality, metre, cadence,
 *               modulation, texture, structure, character, dynamics...)
 *   chromatic:  pitch classes outside the key that the excerpt uses, as
 *               semitones above the tonic, each with the reason
 *   provenance: source corpus, file, edition, licence and why the work is
 *               public domain
 *
 * test/excerpts.test.js checks every fact against the notes, so a fact a
 * question relies on is a property of the music, not only a label.
 *
 * Default export: the module's API object.
 */
import data from "./excerpts-data.js";

const EXCERPTS = data.EXCERPTS;

// Excerpts with a fact under `use`, optionally narrowed by `test(excerpt)`.
function matching(use, test) {
  return EXCERPTS.filter((ex) => ex.facts && ex.facts[use] != null && (!test || test(ex)));
}

const api = { EXCERPTS, matching };

export default api;
