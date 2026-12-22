/* content/lesson-examples.js - the notated examples each lesson shows.
 *
 * EXAMPLES maps a topic id to [{ caption, spec, sound, beatSec }]: `caption`
 * is the rule the stave shows (HTML), `spec` a StaffSpec (notation.js), and
 * `sound` and `beatSec` what audio.events() plays; `sound` is null for a silent
 * example.
 *
 * Default export: the module's API object.
 *   EXAMPLES
 */
import M from "../music.js";
import N from "../notation.js";
import staffSound from "../staff-sound.js";
import helpers from "./helpers.js";
import buildTasks from "./build-tasks.js";
import terminologyGenerators from "./generators/terminology.js";
import chordsData from "./data/chords.js";
import ornamentsData from "./data/ornaments.js";

const { cap } = helpers;
const { paceFor } = buildTasks;
const { realise, withSign } = terminologyGenerators;
const { CADENCES, DIATONIC_SEVENTHS } = chordsData;
const { ORNAMENTS } = ornamentsData;

// --- Authoring shorthand -------------------------------------------------

// "C4 F#4:h. C4+E4+G4 -:q Eb5:8~" - pitch, then ":" and a duration with its
// dots; "+" stacks a chord, "-" is a rest. A final "~" ties to the
// next column and "*" marks one with an asterisk.
function line(text) {
  return text.trim().split(/\s+/).map((token) => {
    const [, pitches, duration, dots, flag] = /^([^:~*]+)(?::(\w+)(\.*))?([~*])?$/.exec(token);
    const rhythm = Object.assign({}, duration && { duration }, dots && { dots: dots.length }, flag && { [flag === "~" ? "tieToNext" : "mark"]: true });
    if (pitches === "-") return Object.assign({ rest: true }, rhythm);
    const chord = pitches.split("+").map((p) => {
      const [, name, octave] = /^(.+?)(\d)$/.exec(p);
      return M.parseSpelled(name, Number(octave));
    });
    Object.assign(chord[0], rhythm);
    return chord.length > 1 ? chord : chord[0];
  });
}

// Prints `texts` above the columns, one each; a null leaves its column bare.
function above(notes, texts) {
  return notes.map((column, i) => {
    if (texts[i] == null) return column;
    const [head, ...others] = [].concat(column);
    const labelled = Object.assign({}, head, { text: String(texts[i]) });
    return others.length ? [labelled, ...others] : labelled;
  });
}

const letters = (notes) => notes.map((n) => M.spelledName(n));
const treble = (notes, extra) => Object.assign({ clef: "treble", notes }, extra);
const bass = (notes, extra) => Object.assign({ clef: "bass", notes }, extra);
const inKey = (key, mode, extra) => Object.assign({ keySignature: M.keySignature(key, mode) }, extra);

const grand = (upper, lower) => ({ brace: true, staves: [upper, lower] });
const signature = (key) => grand(treble([], inKey(key, "major")), bass([], inKey(key, "major")));
const keyScale = (key, type, texts = []) => treble(above(M.scale(key, type), texts), inKey(key, type === "major" ? "major" : "minor"));

// Prints every note's letter above it, and describes the spec without the repeats.
function lettered(spec) {
  const withLetters = (stave) => Object.assign({}, stave, { notes: above(stave.notes, letters(stave.notes)) });
  const shown = spec.staves ? Object.assign({}, spec, { staves: spec.staves.map(withLetters) }) : withLetters(spec);
  return Object.assign(shown, { label: N.describe(spec) });
}
const named = (clef, notes, extra) => lettered(Object.assign({ clef, notes }, extra));

const DEGREES = [1, 2, 3, 4, 5, 6, 7, 8];

function example(caption, spec, sound = staffSound.soundOf(spec)) {
  if (!sound) return { caption, spec, sound };
  const total = Math.max(...sound.map((e) => e.at + e.beats));
  return { caption, spec, sound, beatSec: paceFor(total, Math.min(...sound.map((e) => e.beats))) };
}

const ORNAMENT_BEAT_SEC = 0.5;
function ornament(o) {
  const written = Object.assign(M.spelled("B", 0, 4), { duration: "h" });
  const quick = o.name === "appoggiatura" ? 1 : 0.2;
  const played = realise(o, written, null);
  const last = played.length - 1;
  const sound = played.map((note, i) => ({ at: i * quick, beats: i === last ? 2 - last * quick : quick, notes: [note] }));
  return { caption: `<b>${cap(o.name)}</b>: ${o.desc}.`, spec: treble([withSign(o, written, null)]), sound, beatSec: ORNAMENT_BEAT_SEC };
}

// --- The examples --------------------------------------------------------

const CONCERT_TUNE = line("G4 A4 B4 D5");

const EXAMPLES = {
  "g1-notes": [
    example("<b>Treble clef</b>: the curl circles the line for <b>G</b>. Lines are <b>E G B D F</b>, spaces <b>F A C E</b>.",
      named("treble", line("E4 F4 G4 A4 B4 C5 D5 E5 F5"))),
    example("<b>Bass clef</b>: the two dots sit either side of the line for <b>F</b>. Lines are <b>G B D F A</b>, spaces <b>A C E G</b>.",
      named("bass", line("G2 A2 B2 C3 D3 E3 F3 G3 A3"))),
    example("The sharp lasts to the bar line. After it, F is natural again.",
      treble(above(line("F4 F#4 G4 F#4 F4 G4 A4:h"), ["F", "F♯", "G", "F♯", "F", "G", "A"]), { timeSignature: "4/4", barlines: [3], accidentals: "bar" })),
  ],
  "g1-rhythm": [
    example("Each bar lasts the same: 1 semibreve = 2 minims = 4 crotchets.",
      treble(line("A4:w A4:h A4:h A4:q A4:q A4:q A4:q"), { timeSignature: "4/4", barlines: [0, 2] })),
    example("Halving again: 1 crotchet = 2 quavers = 4 semiquavers.",
      treble(line("A4:q A4:8 A4:8 A4:16 A4:16 A4:16 A4:16"), { barlines: [0, 2], beams: [[1, 2], [3, 6]] })),
    example("C to D is a <b>tone</b>; E to F is a <b>semitone</b>.",
      treble(above(line("C4:h D4:h E4:h F4:h"), ["tone", null, "semitone", null]), { barlines: [1] })),
  ],
  "g1-keys": [
    example("<b>G major</b>: one sharp, F♯. The degrees count up from the tonic.",
      keyScale("G", "major", DEGREES)),
    example("<b>D major</b>: two sharps, F♯ and C♯.", keyScale("D", "major", DEGREES)),
    example("<b>F major</b>: one flat, B♭.", keyScale("F", "major", DEGREES)),
  ],
  "g1-time": [
    example("<b>3/4</b>: three crotchet beats, then a bar line.",
      treble(above(line("G4 A4 B4 C5:h A4 G4:h."), [1, 2, 3, "1 2", 3, "1 2 3"]), { timeSignature: "3/4", barlines: [2, 4] })),
  ],
  "g1-whole-bar-rest": [
    example("Bar 2 is silent for all three beats of 3/4, yet it is written with a semibreve rest.",
      treble(line("G4 A4 B4 -:w C5:h."), { timeSignature: "3/4", barlines: [2, 3] })),
  ],
  "g1-triad": [
    example("The tonic triad of <b>C major</b>, note by note and then together.",
      treble([...above(line("C4 E4 G4"), ["root", "3rd", "5th"]), ...line("C4+E4+G4:h")], { barlines: [2] })),
  ],
  "g1-melody": [
    example("The first curve is a <b>tie</b>: same pitch, one long note. The second is a <b>slur</b>: different pitches, played smoothly.",
      treble(line("G4 B4:h~ B4:h A4 G4:h."), { timeSignature: "3/4", barlines: [1, 3], slurs: [[3, 4]] })),
  ],
  "g2-keys": [
    example("<b>G major</b>, one sharp.", keyScale("G", "major")),
    example("<b>E minor</b>, its relative minor: the same signature, with the 7th raised to D♯ (the harmonic form).",
      keyScale("E", "harmonicMinor")),
  ],
  "g2-time": [
    example("<b>3/8</b>: three quaver beats in a bar.",
      treble(above(line("G4:8 A4:8 B4:8 C5:q."), [1, 2, 3, "1 2 3"]), { timeSignature: "3/8", barlines: [2], beams: [[0, 2]] })),
    example("Two quavers, then a <b>triplet</b>: three quavers in the time of two.",
      treble(line("G4:8 A4:8 B4:8 A4:8 G4:8"), { timeSignature: "2/4", beams: [[0, 1], [2, 4]], tuplets: [[2, 4, 2]] })),
  ],
  "g2-intervals": [
    example("C up to G: count both ends and it is a <b>5th</b>.",
      treble([...above(line("C4 D4 E4 F4 G4"), DEGREES), ...line("C4+G4:h")], { barlines: [4] })),
  ],
  "g2-rhythm": [
    example("The dot adds half again: a <b>dotted minim</b> lasts three crotchets.",
      treble(line("A4:h. A4 A4 A4"), { timeSignature: "3/4", barlines: [0] })),
    example("Notes and their matching rests: minim, crotchet, quaver, semiquaver.",
      treble(line("A4:h -:h A4 - A4:8 -:8 A4:16 -:16")), null),
  ],
  "g2-ledger-lines": [
    example("Treble: down from the bottom line, then up from the top line.",
      named("treble", line("E4 D4 C4 B3 A3 F5 G5 A5 B5 C6"), { barlines: [4] })),
    example("Bass: the same steps either side of the staff.",
      named("bass", line("G2 F2 E2 D2 C2 A3 B3 C4 D4 E4"), { barlines: [4] })),
  ],
  "g2-same-pitch": [
    example("The same three pitches on each staff.",
      lettered(grand(treble(line("B3 C4 D4")), bass(line("B3 C4 D4")))),
      staffSound.soundOf(treble(line("B3 C4 D4")))),
  ],
  "g2-triad": [
    example("<b>A major</b>, then <b>A minor</b>: only the 3rd moves.",
      treble(above(line("A4+C#5+E5:h A4+C5+E5:h"), ["major", "minor"]), { accidentals: "bar", barlines: [0] })),
  ],
  "g2-melody": [
    example("No sharps or flats in the signature, but G♯ is the raised 7th of A: this is <b>A minor</b>, not C major.",
      treble(line("A4 C5 B4 A4 B4 G#4 A4:h"), { timeSignature: "4/4", barlines: [3] })),
  ],
  "g3-melodic": [
    example("<b>A natural minor</b>: the key signature as it stands.", named("treble", M.scale("A", "naturalMinor"))),
    example("<b>A harmonic minor</b>: the 7th is raised, leaving a wide gap from F to G♯.", named("treble", M.scale("A", "harmonicMinor"))),
    example("<b>A melodic minor</b>, going up: the 6th and 7th are both raised.", named("treble", M.scaleInDirection("A", "melodicMinor", false))),
    example("<b>A melodic minor</b>, coming down: the same notes as the natural minor.", named("treble", M.scaleInDirection("A", "melodicMinor", true))),
  ],
  "g3-keys": [
    example("<b>E major</b>: four sharps, F♯ C♯ G♯ D♯.", keyScale("E", "major", DEGREES)),
    example("<b>A♭ major</b>: four flats, B♭ E♭ A♭ D♭.", keyScale("Ab", "major", DEGREES)),
  ],
  "g3-compound": [
    example("<b>Simple</b>: 2/4 has two crotchet beats, each dividing in two.",
      treble(above(line("G4:8 A4:8 B4:8 A4:8"), [1, null, 2]), { timeSignature: "2/4", beams: [[0, 1], [2, 3]] })),
    example("<b>Compound</b>: 6/8 has two dotted-crotchet beats, each dividing in three.",
      treble(above(line("G4:8 A4:8 B4:8 C5:8 B4:8 A4:8"), [1, null, null, 2]), { timeSignature: "6/8", beams: [[0, 2], [3, 5]] })),
  ],
  "g3-upbeat": [
    example("A one-beat upbeat in 3/4. Bar 1 starts after the first bar line, and the last bar gives the beat back.",
      treble(above(line("D4 G4 A4 B4 G4:h"), [3, 1, 2, 3, "1 2"]), { timeSignature: "3/4", barlines: [0, 3], endBar: "final" })),
  ],
  "g3-quality": [
    example("From C to E, E♭, G and G♯.",
      treble(above(line("C4+E4:h C4+Eb4:h C4+G4:h C4+G#4:h"), ["major 3rd", "minor 3rd", "perfect 5th", "aug. 5th"]),
        { accidentals: "bar", barlines: [0, 1, 2] })),
  ],
  "g3-notation": [
    example("One quaver = 2 semiquavers = 4 demisemiquavers.",
      treble(line("A4:8 A4:16 A4:16 A4:32 A4:32 A4:32 A4:32"), { beams: [[1, 2], [3, 6]], barlines: [0, 2] })),
    example("A tune, then the same tune an octave higher: every letter is kept.",
      named("treble", line("D4 F4 E4 A4 D5 F5 E5 A5"), { barlines: [3] })),
  ],
  "g3-melody": [
    example("6/8 counted in two dotted-crotchet beats.",
      treble(above(line("G4:8 A4:8 B4:8 D5:q. C5:q A4:8 G4:q."), [1, null, null, 2, 1, null, 2]),
        inKey("G", "major", { timeSignature: "6/8", beams: [[0, 2]], barlines: [3] }))),
  ],
  "g4-degree-names": [
    example("Degrees 1 to 4 of <b>C major</b>.",
      treble(above(line("C4 D4 E4 F4"), ["tonic", "supertonic", "mediant", "subdominant"]))),
    example("Degrees 5 to 7, and the tonic again.",
      treble(above(line("G4 A4 B4 C5"), ["dominant", "submediant", "leading note", "tonic"]))),
  ],
  "g4-intervals": [
    example("The 4th up to the 7th of C major: an <b>augmented 4th</b>.",
      treble(line("F4 B4 F4+B4:h"), { barlines: [1] })),
    example("The 6th up to the raised 7th of A harmonic minor: an <b>augmented 2nd</b>.",
      treble(line("F4 G#4 F4+G#4:h"), { barlines: [1], accidentals: "bar" })),
    example("The raised 7th up to the 6th above it: a <b>diminished 7th</b>.",
      treble(line("G#4 F5 G#4+F5:h"), { barlines: [1], accidentals: "bar" })),
  ],
  "g4-key-signatures": [
    example("Five sharps in both clefs: <b>B major</b> or <b>G♯ minor</b>.",
      signature("B"), null),
    example("Five flats in both clefs: <b>D♭ major</b> or <b>B♭ minor</b>.",
      signature("Db"), null),
  ],
  "g4-alto-clef": [
    example("The clef is centred on <b>middle C</b>, the middle line. Lines are <b>F A C E G</b>, spaces <b>G B D F</b>.",
      named("alto", line("F3 G3 A3 B3 C4 D4 E4 F4 G4"))),
  ],
  "g4-double-acc": [
    example("Two pairs of <b>enharmonic equivalents</b>: each pair sounds the same.",
      named("treble", line("F##4:h G4:h G#4:h Ab4:h"), { accidentals: "bar", barlines: [1] })),
  ],
  "g4-time": [
    example("A <b>duplet</b> in 6/8: two quavers in the time of three.",
      treble(line("G4:8 A4:8 B4:8 C5:8 A4:8"), { timeSignature: "6/8", beams: [[0, 2], [3, 4]], tuplets: [[3, 4, 3]] })),
    example("A <b>double-dotted</b> crotchet: the semiquaver fills the beat it leaves.",
      treble(line("G4:q.. A4:16 B4:h"), { timeSignature: "4/4" })),
    example("A <b>breve</b> lasts two semibreves.", treble(line("G4:breve G4:w G4:w"), { barlines: [0] })),
  ],
  "g4-triads": [
    example("<b>C major</b>: all three are major.",
      treble(above([1, 4, 5].map((d) => M.triad("C", "major", d)), ["I", "IV", "V"]))),
    example("<b>A minor</b>: i and iv are minor, but the raised 7th, G♯, makes V major.",
      treble(above([1, 4, 5].map((d) => M.triad("A", "minor", d, 0, 3)), ["i", "iv", "V"]))),
  ],
  "g4-ornaments": ORNAMENTS.map(ornament),
  "g4-chromatic": [
    example("The harmonic chromatic scale on C: C and G once each, every other letter twice.",
      named("treble", line("C4 Db4 D4 Eb4 E4 F4 F#4 G4 Ab4 A4 Bb4 B4 C5"), { accidentals: "all" })),
  ],
  "g4-passage": [
    example("A viola line in the <b>alto clef</b>. It opens with a rising perfect 4th, and has a trill in bar 2.",
      { clef: "alto", timeSignature: "3/4", barlines: [2],
        notes: line("G3 C4 D4 E4:h C4").map((n, i) => (i === 3 ? Object.assign(n, { ornament: "trill" }) : n)) }),
  ],
  "g5-key-id": [
    example("Six sharps: <b>F♯ major</b> or <b>D♯ minor</b>. Six flats: <b>G♭ major</b> or <b>E♭ minor</b>.",
      { staves: [treble([], inKey("F#", "major")), treble([], inKey("Gb", "major"))] }, null),
  ],
  "g5-intervals": [
    example("C up to E: a major 3rd. Move E up an octave and it is a <b>compound major 3rd</b>, or major 10th.",
      treble(line("C4+E4:h C4+E5:h"), { barlines: [0] })),
    example("<b>Inverted</b>: C up to E is a major 3rd, E up to C a minor 6th.",
      treble(line("C4+E4:h E4+C5:h"), { barlines: [0] })),
  ],
  "g5-chords": [
    ...CADENCES.filter((c) => c.name !== "interrupted").map(({ name, prog }) => {
      const [a, b] = prog.map((d) => M.romanNumeral("C", "major", d));
      return example(`<b>${cap(name)}</b> cadence in C major: ${a} to ${b}.`, treble(above(prog.map((d) => {
        const [root, ...rest] = M.triad("C", "major", d);
        return [Object.assign(root, { duration: "h" }), ...rest];
      }), [a, b])));
    }),
    example("Chord I in root position, first and second inversion.",
      treble(above([0, 1, 2].map((inv) => M.triad("C", "major", 1, inv)), ["I", "Ib", "Ic"]))),
  ],
  "g5-ornaments": [
    example("An upper mordent on E in <b>D major</b>, and how it is played: the note above is F♯, from the key signature.",
      treble([Object.assign(M.spelled("E", 0, 5), { duration: "q", ornament: "upperMordent" }), ...line("E5:16 F#5:16 E5:8")],
        inKey("D", "major", { barlines: [0], beams: [[1, 3]] })),
      staffSound.soundOf(treble(line("E5:16 F#5:16 E5:8")))),
  ],
  "g5-clefs": [
    ...["treble", "alto", "tenor", "bass"].map((clef) => example(`Middle C in the <b>${clef} clef</b>.`, { clef, notes: line("C4:w") }, null)),
  ],
  "g5-transposition": [
    example("Top: what a clarinet in B♭ reads. Below: what sounds, a major 2nd lower.",
      lettered({ staves: [
        treble(CONCERT_TUNE.map((n) => M.transpose(n, 2, "major")), inKey("A", "major")),
        treble(CONCERT_TUNE, inKey("G", "major")),
      ] }), staffSound.soundOf(treble(CONCERT_TUNE))),
  ],
  "g5-irregular": [
    example("<b>5/8</b> grouped 3+2, then 2+3. The beams show the grouping.",
      treble(above(line("G4:8 A4:8 B4:8 A4:8 G4:8 G4:8 A4:8 B4:8 A4:8 G4:8"), [3, null, null, 2, null, 2, null, 3]),
        { timeSignature: "5/8", barlines: [4], beams: [[0, 2], [3, 4], [5, 6], [7, 9]] })),
    example("Four semiquavers, then a <b>quintuplet</b>: five in the same time.",
      treble(line("G4:16 A4:16 B4:16 A4:16 G4:16 A4:16 B4:16 A4:16 G4:16"),
        { timeSignature: "2/4", beams: [[0, 3], [4, 8]], tuplets: [[4, 8, 4]] })),
  ],
  "g5-passage": [
    example("The first notes of each hand, G below and B above, are a 10th apart: a <b>compound</b> interval.",
      grand(treble(line("B4 A4 G4:h"), inKey("G", "major", { timeSignature: "4/4" })),
        bass(line("G3 F#3 G3:h"), inKey("G", "major", { timeSignature: "4/4" })))),
  ],
  "g6-figured-bass": [
    example("The C major triad in its three positions, with the figure under each bass note.",
      treble([0, 1, 2].map((inv) => M.triad("C", "major", 1, inv)), { figures: [["5", "3"], ["6"], ["6", "4"]] })),
    example("G7 in its four positions.",
      treble([0, 1, 2, 3].map((inv) => M.seventh("C", "major", 5, inv)), { figures: [["7"], ["6", "5"], ["4", "3"], ["4", "2"]] })),
  ],
  "g6-chords": [
    example("<b>V7 to I</b> in C major: B rises to C, F falls to E.",
      grand(treble(above(line("B4+F5:h C5+E5:h"), ["V7", "I"])), bass(line("G3+D4:h C3+G3:h")))),
    example("<b>ii7 to V</b> in C major.",
      treble(above([M.seventh("C", "major", 2), M.triad("C", "major", 5)], ["ii7", "V"]))),
  ],
  "g6-non-chord": [
    example("A <b>passing note</b> (*) steps between two chord notes.",
      grand(treble(line("E4 F4* G4:h")), bass(line("C3+G3:h C3+G3:h")))),
    example("An <b>auxiliary note</b> (*) steps away and back.",
      grand(treble(line("G4 A4* G4:h")), bass(line("C3+E3:h C3+E3:h")))),
    example("A <b>suspension</b> (*): C is held over chord V, then falls to B.",
      grand(treble(line("C5:h~ C5* B4"), { barlines: [0] }), bass(line("C3+G3:h G2+D3:h"), { barlines: [0] }))),
  ],
  "g6-modulation": [
    example("From C major to its dominant: <b>F♯</b> is the raised 4th, the leading note of G.",
      treble(line("E4 G4 C5 B4 A4 F#4 G4:h"), { timeSignature: "4/4", barlines: [3] })),
  ],
  "g7-chromatic": [
    example("A <b>diminished 7th</b> on the leading note of C minor, resolving to i.",
      treble(above(line("B3+D4+F4+Ab4:h C4+Eb4+G4:h"), ["vii°7", "i"]), inKey("C", "minor"))),
    example("The <b>Neapolitan 6th</b> in C minor: D♭ major with F in the bass, moving to V.",
      treble(above(line("F4+Ab4+Db5:h G4+B4+D5:h"), ["♭IIb", "V"]), inKey("C", "minor"))),
  ],
  "g7-secondary-sevenths": [
    example("The diatonic 7ths of <b>C major</b>. All but V7 are secondary 7ths.",
      treble(above(DIATONIC_SEVENTHS.map((s) => M.seventh("C", "major", s.degree)), DIATONIC_SEVENTHS.map((s) => s.label)))),
  ],
  "g7-figured-bass": [
    { figures: "4-3", upper: "C5* B4", lower: "G3~ G3" },
    { figures: "7-6", upper: "C5* B4", lower: "D3~ D3" },
    { figures: "9-8", upper: "D5* C5", lower: "C3~ C3" },
  ].map(({ figures, upper, lower }) => example(`<b>${figures}</b>: the held note (*) falls by step.`,
    grand(treble(line(upper)), bass(line(lower), { figures: figures.split("-").map((f) => [f]) })))),
  "g8-aug-sixth": [
    ["Italian", "Ab3+C4+F#4:h", "A♭ up to F♯ is the augmented 6th, with C a major 3rd above the A♭"],
    ["French", "Ab3+C4+D4+F#4:h", "the Italian plus D, an augmented 4th above the A♭"],
    ["German", "Ab3+C4+Eb4+F#4:h", "the Italian plus E♭, a perfect 5th above the A♭"],
  ].map(([name, notes, makes]) => example(`<b>${name} 6th</b> in C: ${makes}.`, treble(line(notes)))),
  "g8-secondary-dominant": [
    example("In C major, <b>V7/V</b> is D7. Its 3rd, F♯, leads up to the G of V.",
      treble(above(line("D4+F#4+A4+C5:h G4+B4+D5:h C4+E4+G4+C5:h"), ["V7/V", "V", "I"]))),
  ],
};

const api = { EXAMPLES };

export default api;
