/* content/aural/data.js - shared tables for the aural tasks: the per-grade melody
 * specs the melody engine (content/aural/melody-engine.js) generates from, the
 * sung-pitch tolerance, MIDI pitch constants and the clap-back rhythm patterns.
 */

// Per-grade melody specs (see content/aural/melody-engine.js). These encode the exam-board
// constraints for each task so echo/memory/spot-change stimuli are generated
// fresh each time instead of being drawn from a memorisable fixed bank.

// Keys with up to three sharps or flats.
const MAJOR_KEYS_3 = ["C", "G", "D", "A", "F", "Bb", "Eb"];
const MINOR_KEYS_3 = ["A", "E", "B", "F#", "D", "G", "C"];

// Grade 6-8 sight-singing is counted in and accompanied, so it is a metred
// melody: four bars in a simple metre, rhythm drawn from the phrase engine.
const SIGHT_SING_METRED = { metres: ["2/4", "3/4", "4/4"], bars: 4, startsOn: "free", endsOn: "free" };
const SIGHT_SING_78 = Object.assign({
  keys: ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"],
  minorKeys: ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"],
  mode: "either",
  range: { above: 4, below: 3 },
  maxLeap: 3,
}, SIGHT_SING_METRED);

// Grades 7-8 ask for closer tuning than the sing grader's default, in
// semitones either side of the target.
const SING_TOLERANCE_ADVANCED = 0.4;

const MELODY_SPECS = {
  g1Echo: { keys: MAJOR_KEYS_3, mode: "major", range: { above: 2, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: ["tonic", "mediant"], endsOn: "free" },
  g2Echo: { keys: MAJOR_KEYS_3, mode: "major", range: { above: 4, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
  g3Echo: { keys: MAJOR_KEYS_3, minorKeys: MINOR_KEYS_3, mode: "either", range: { above: 4, below: 3 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2], [0.5, 0.5, 1]], maxLeap: 4, startsOn: "tonic", endsOn: "free" },
  memory: { keys: MAJOR_KEYS_3, minorKeys: MINOR_KEYS_3, mode: "either", range: { above: 4, below: 3 }, bars: 2, beatsPerBar: 3, rhythmPalette: [[1, 1, 1], [2, 1], [1, 2]], maxLeap: 4, startsOn: ["tonic", "mediant", "dominant"], endsOn: "tonic" },
  g1Change: { keys: MAJOR_KEYS_3, mode: "major", range: { above: 4, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
  g3Change: { keys: MAJOR_KEYS_3, minorKeys: MINOR_KEYS_3, mode: "either", range: { above: 4, below: 3 }, bars: 4, beatsPerBar: 2, rhythmPalette: [[1, 1], [2], [0.5, 0.5, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "free" },
  // Grade 4 and 5 sight-singing is in free time, so one even bar stands for
  // the notes; the leap is Grade 5's single exception to its 3rd limit.
  g4SightSing: { keys: ["C", "F", "G"], mode: "major", range: { above: 2, below: 2 }, bars: 1, beatsPerBar: 5, rhythmPalette: [[1, 1, 1, 1, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic" },
  g5SightSing: { keys: ["C", "F", "G", "D", "Bb"], mode: "major", range: { above: 4, below: 3 }, bars: 1, beatsPerBar: 6, rhythmPalette: [[1, 1, 1, 1, 1, 1]], maxLeap: 2, startsOn: "tonic", endsOn: "tonic", leap: { from: -3, to: 0, chance: 0.5 } },
  g6SightSing: Object.assign({
    keys: MAJOR_KEYS_3,
    minorKeys: MINOR_KEYS_3,
    mode: "either",
    range: { above: 4, below: 3 },
    maxLeap: 3,
  }, SIGHT_SING_METRED),
  g7SightSing: SIGHT_SING_78,
  g8SightSing: SIGHT_SING_78,
  // Initial Grade echo: a single-bar tonic-mediant phrase, the simplest possible.
  initEcho: { keys: MAJOR_KEYS_3, mode: "major", range: { above: 2, below: 0 }, bars: 1, beatsPerBar: 4, rhythmPalette: [[1, 1, 1, 1], [2, 1, 1]], maxLeap: 2, startsOn: ["tonic", "mediant"], endsOn: "free" },
};

// --- Musical constants ---------------------------------------------------

const MIDI = {
  C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
  C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71,
  C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, B5: 83,
};

// --- Rhythm (note values) -----------------------------------------------
// Durations are in beats (1 = crotchet, 0.5 = quaver, 1.5 = dotted
// crotchet, 2 = minim). Used anywhere a phrase needs real mixed note
// values instead of an isochronous pulse.

const BEAT_NAMES = { 0.5: "quaver", 1: "crotchet", 1.5: "dotted crotchet", 2: "minim" };

// One-bar rhythm patterns (beats sum to the time signature) for the Grade 4+
// clap-back and metre tasks, played on a single repeated pitch since a
// clapped rhythm carries no pitch information.
const CLAP_RHYTHM_PATTERNS = {
  2: [[1, 1], [0.5, 0.5, 1], [1, 0.5, 0.5], [1.5, 0.5]],
  3: [[1, 1, 1], [2, 1], [1, 2], [0.5, 0.5, 1, 1], [1.5, 0.5, 1]],
  4: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 1, 1], [2, 0.5, 0.5, 1]],
};
const CLAP_RHYTHM_PATTERNS_68 = [
  [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  [1, 0.5, 1, 0.5],
  [1.5, 0.5, 0.5, 0.5],
  [0.5, 1, 1.5],
];

// Spec for the generated multi-part material (Grade 6-8 two/three-part echo and
// the texture question): a singable melodic line to which a real, independent
// companion line is added by the counterpoint generator.
const MULTI_PART_SPEC = { keys: ["C", "G", "D"], mode: "either", range: { above: 4, below: 0 }, bars: 2, beatsPerBar: 2, rhythmPalette: [[1, 1], [2]], maxLeap: 2, startsOn: "tonic", endsOn: "free" };
const MULTI_BEAT = 0.55;

const api = { SING_TOLERANCE_ADVANCED, MELODY_SPECS, MIDI, BEAT_NAMES, CLAP_RHYTHM_PATTERNS,
  CLAP_RHYTHM_PATTERNS_68, MULTI_PART_SPEC, MULTI_BEAT };

export default api;
