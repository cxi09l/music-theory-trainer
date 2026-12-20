/* content/aural/excerpts.js - short excerpts of public-domain music for the
 * transfer stage of contextual aural questions.
 *
 * The notes come from machine-readable editions by scripts/excerpts/build.py,
 * never from memory, and live in two generated data files: excerpts-data.js
 * (facts read from the scores) and excerpts-analysed.js (cadence, modulation
 * and key facts from human harmonic analyses, under their own licence).
 *
 * The files load in the background with load(). Question generators are
 * synchronous and seeded, so whether excerpts are available must not change
 * while a session runs: views that build sessions wait for load() to settle
 * first, matching() refuses to answer before then, and a failed load settles
 * to no excerpts (questions then use generated phrases). version() names the
 * loaded data, so a saved session can tell whether it would rebuild the same
 * questions.
 *
 * Each excerpt carries:
 *   id, composer, lifespan, work
 *   metre, beatsPerBar, beatUnit, tempo: { marking, bpm }
 *   n:          its notes as a string of six characters each: three numbers
 *               of two base-64 digits (PACK), namely the gap in ticks since
 *               the previous note's onset, the length in ticks, and the MIDI
 *               number plus 128 times the voice (0 melody, 1 inner, 2 bass);
 *               TPQ ticks to the quarter note
 *   marks:      dynamics, hairpins and texts with tick positions
 *   facts:      what questions may ask about it, each checked against the
 *               notes by test/excerpts.test.js (tonalKey() reads the key)
 *   provenance: source corpus, file, licence and public-domain reason
 *
 * Default export: the module's API object.
 */

const TPQ = 48;

// Where the excerpts' notes and analyses come from, credited to learners
// (the home page's About note and each excerpt's explanation).
const SOURCES = [
  { name: "OpenScore Lieder", url: "https://github.com/OpenScore/Lieder", licence: "CC0 1.0", what: "songs" },
  { name: "OpenScore String Quartets", url: "https://github.com/OpenScore/StringQuartets", licence: "CC0 1.0", what: "string quartets" },
  { name: "Mutopia Project", url: "https://www.mutopiaproject.org/", licence: "CC0 1.0", what: "Baroque pieces" },
  { name: "When in Rome", by: "Mark Gotham et al.", url: "https://github.com/MarkGotham/When-in-Rome", licence: "CC BY-SA 4.0", what: "harmonic analyses of the songs and of Haydn's Op. 20 quartets, for the cadence, key and modulation questions" },
];

const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
const VOICES = ["melody", "inner", "bass"];
const PACK = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";

let state = "pending";
let all = [];
let loadedVersion = "none";
let loading = null;

function load() {
  if (!loading) {
    loading = Promise.all([import("./excerpts-data.js"), import("./excerpts-analysed.js")]).then(
      ([plain, analysed]) => {
        all = /** @type {any[]} */ (plain.default.EXCERPTS).concat(analysed.default.EXCERPTS);
        loadedVersion = `${plain.default.VERSION}+${analysed.default.VERSION}`;
        state = "ready";
      },
      () => { state = "failed"; },
    );
  }
  return loading;
}

function settled() { return state !== "pending"; }

function version() { return state === "ready" ? loadedVersion : state; }

// Excerpts with a fact under `use`, optionally narrowed by `test(excerpt)`.
function matching(use, test) {
  if (state === "pending") throw new Error("excerpts.matching() called before excerpts.load() settled");
  return all.filter((ex) => ex.facts && ex.facts[use] != null && (!test || test(ex)));
}

// The excerpt's notes as events for content/aural/performance.js, with
// times in quarter notes.
function events(ex) {
  const out = [];
  const num = (i) => PACK.indexOf(ex.n[i]) * 64 + PACK.indexOf(ex.n[i + 1]);
  let at = 0;
  for (let i = 0; i < ex.n.length; i += 6) {
    at += num(i);
    const pitch = num(i + 4);
    out.push({ at: at / TPQ, beats: num(i + 2) / TPQ, notes: [pitch % 128], voice: VOICES[pitch >> 7] });
  }
  return out;
}

// The excerpt as a score for content/aural/performance.js.
function score(ex) {
  return { beatsPerBar: ex.beatsPerBar, beatUnit: ex.beatUnit, tempo: ex.tempo, events: events(ex) };
}

const bars = (ex) => ex.last - ex.first + 1;

// The key an excerpt with a tonality fact is in, { key, mode, chords }, with
// the two chords of the perfect cadence that confirms it: found in the
// notes (facts.key) or named by a harmonic analysis (facts.cadence).
function tonalKey(ex) {
  const f = ex.facts;
  if (!f.tonality) return null;
  return f.key || (f.cadence && f.cadence.type === "perfect" ? f.cadence : null);
}

const api = { TPQ, SOURCES, link, load, settled, version, matching, events, score, bars, tonalKey };

export default api;
