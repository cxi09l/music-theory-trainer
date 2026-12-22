/* content/lesson-examples.js - the notated examples each lesson shows.
 *
 * EXAMPLES maps a topic id to [{ caption, spec, sound }]: `caption` is the rule
 * the stave shows (HTML), `spec` a StaffSpec (notation.js) and `sound` the
 * event list audio.events() plays, or null for a silent example. An example
 * that gives no sound plays its stave.
 *
 * Default export: the module's API object.
 *   EXAMPLES
 *   soundOf(spec) -> the event list that plays a spec's notes, timed in beats
 */
import M from "../music.js";
import N from "../notation.js";
import RM from "../rhythm-model.js";
import helpers from "./helpers.js";
import chordsData from "./data/chords.js";
import ornamentsData from "./data/ornaments.js";

const { stepInKey, cap } = helpers;
const { DIATONIC_SEVENTHS } = chordsData;
const { ORNAMENTS } = ornamentsData;

// --- Playback ------------------------------------------------------------

function voiceEvents(columns, tuplets) {
  const model = {
    events: columns.map(([head]) => ({ duration: head.duration || "q", dots: head.dots || 0 })),
    tuplets,
  };
  const spans = RM.spans(model).map((span) => span.map((t) => t / RM.TICKS_PER_CROTCHET));
  const out = [];
  columns.forEach((col, i) => {
    const [start, end] = spans[i];
    if (col[0].rest || col[0].gap) return;
    if (i > 0 && columns[i - 1][0].tieToNext) out[out.length - 1].beats += end - start;
    else out.push({ at: start, beats: end - start, notes: col.map(({ letter, accidental, octave }) => M.spelled(letter, accidental, octave)) });
  });
  return out;
}

function soundOf(spec) {
  return (spec.staves || [spec]).flatMap((stave) => (stave.voices || [stave.notes || []])
    .flatMap((voice, v) => voiceEvents(voice.map((c) => (Array.isArray(c) ? c : [c])), v === 0 ? stave.tuplets : [])));
}

// --- Authoring shorthand -------------------------------------------------

// "C4 F#4:h. C4+E4+G4 -:q Eb5:8~" - pitch, then ":" and a duration with its
// dots; "+" stacks a chord, "-" is a rest and a final "~" ties to the next.
function line(text) {
  return text.trim().split(/\s+/).map((token) => {
    const [, pitches, duration, dots, tie] = /^([^:~]+)(?::(breve|\w+)(\.*))?(~)?$/.exec(token);
    const rhythm = Object.assign({}, duration && { duration }, dots && { dots: dots.length }, tie && { tieToNext: true });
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

// A stave with every note's letter above it, described without the repeats.
function named(clef, notes, extra) {
  const spec = Object.assign({ clef, notes }, extra);
  return Object.assign({}, spec, { label: N.describe(spec), notes: above(notes, letters(notes)) });
}

const scaleOf = (key, type, texts, octave = 4) => above(M.scale(key, type, octave), texts);
const DEGREES = [1, 2, 3, 4, 5, 6, 7, 8];

const example = (caption, spec, sound) => ({ caption, spec, sound: sound === undefined ? soundOf(spec) : sound });

// The notes a sign stands for, each `beats` long, as text and as sound.
function ornament(name) {
  const o = ORNAMENTS.find((x) => x.name === name);
  const written = M.spelled("B", 0, 4);
  const at = (step) => stepInKey(written, step, M.keySignature("C", "major"));
  const { ornament: sign, grace, slash } = /** @type {{ ornament?: string, grace?: boolean, slash?: boolean }} */ (o.sign);
  const head = Object.assign({}, written, { duration: "h" }, sign ? { ornament: sign } : {},
    grace ? { grace: { note: at(o.shape[0]), slash: !!slash } } : {});
  const quick = name === "appoggiatura" ? 1 : 0.2;
  const last = o.shape.length - 1;
  const sound = o.shape.map((step, i) => ({ at: i * quick, beats: i === last ? 2 - last * quick : quick, notes: [at(step)] }));
  return example(`<b>${cap(name)}</b>: ${o.desc}.`, treble([head]), sound);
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
      treble(scaleOf("G", "major", DEGREES), inKey("G", "major"))),
    example("<b>D major</b>: two sharps, F♯ and C♯.", treble(scaleOf("D", "major", DEGREES), inKey("D", "major"))),
    example("<b>F major</b>: one flat, B♭.", treble(scaleOf("F", "major", DEGREES), inKey("F", "major"))),
  ],
  "g1-time": [
    example("<b>3/4</b>: three crotchet beats, then a bar line.",
      treble(above(line("G4 A4 B4 C5:h A4 G4:h."), [1, 2, 3, "1 2", 3, "1 2 3"]), { timeSignature: "3/4", barlines: [2, 4] })),
  ],
  "g1-whole-bar-rest": [
    example("Bar 2 is silent for all three beats of 3/4, yet it is written with a semibreve rest.",
      treble(line("G4 A4 B4 -:w C5:h."), { timeSignature: "3/4", barlines: [2, 3] }),
      [...soundOf(treble(line("G4 A4 B4"))), { at: 6, beats: 3, notes: line("C5") }]),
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
    example("<b>G major</b>, one sharp.", treble(scaleOf("G", "major", []), inKey("G", "major"))),
    example("<b>E minor</b>, its relative minor: the same signature, with the 7th raised to D♯ (the harmonic form).",
      treble(scaleOf("E", "harmonicMinor", []), inKey("E", "minor"))),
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
      { brace: true, staves: [named("treble", line("B3 C4 D4")), named("bass", line("B3 C4 D4"))] },
      soundOf(treble(line("B3 C4 D4")))),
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
    example("<b>E major</b>: four sharps, F♯ C♯ G♯ D♯.", treble(scaleOf("E", "major", DEGREES), inKey("E", "major"))),
    example("<b>A♭ major</b>: four flats, B♭ E♭ A♭ D♭.", treble(scaleOf("Ab", "major", DEGREES), inKey("Ab", "major"))),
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
      { brace: true, staves: [treble([], inKey("B", "major")), bass([], inKey("B", "major"))] }, null),
    example("Five flats in both clefs: <b>D♭ major</b> or <b>B♭ minor</b>.",
      { brace: true, staves: [treble([], inKey("Db", "major")), bass([], inKey("Db", "major"))] }, null),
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
  "g4-ornaments": ORNAMENTS.map((o) => ornament(o.name)),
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
    { name: "Perfect", degrees: [5, 1] }, { name: "Plagal", degrees: [4, 1] }, { name: "Imperfect", degrees: [1, 5] },
  ].map(({ name, degrees }) => {
    const [a, b] = degrees.map((d) => M.romanNumeral("C", "major", d));
    return example(`<b>${name}</b> cadence in C major: ${a} to ${b}.`, treble(above(degrees.map((d) => {
      const [root, ...rest] = M.triad("C", "major", d);
      return [Object.assign(root, { duration: "h" }), ...rest];
    }), [a, b])));
  }).concat([
    example("Chord I in root position, first and second inversion.",
      treble(above([0, 1, 2].map((inv) => M.triad("C", "major", 1, inv)), ["I", "Ib", "Ic"]))),
  ]),
  "g5-ornaments": [
    example("An upper mordent on E in <b>D major</b>, and how it is played: the note above is F♯, from the key signature.",
      treble([Object.assign(M.spelled("E", 0, 5), { duration: "q", ornament: "upperMordent" }), ...line("E5:16 F#5:16 E5:8")],
        inKey("D", "major", { barlines: [0], beams: [[1, 3]] })),
      soundOf(treble(line("E5:16 F#5:16 E5:8")))),
  ],
  "g5-clefs": [
    ...["treble", "alto", "tenor", "bass"].map((clef) => example(`Middle C in the <b>${clef} clef</b>.`, { clef, notes: line("C4:w") }, null)),
  ],
  "g5-transposition": [
    example("Top: what a clarinet in B♭ reads. Below: what sounds, a major 2nd lower.",
      { staves: [
        named("treble", CONCERT_TUNE.map((n) => M.transpose(n, 2, "major")), inKey("A", "major")),
        named("treble", CONCERT_TUNE, inKey("G", "major")),
      ] }, soundOf(treble(CONCERT_TUNE))),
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
      { brace: true, staves: [
        treble(line("B4 A4 G4:h"), inKey("G", "major", { timeSignature: "4/4" })),
        bass(line("G3 F#3 G3:h"), inKey("G", "major", { timeSignature: "4/4" })),
      ] }),
  ],
  "g6-figured-bass": [
    example("The C major triad in its three positions, with the figure under each bass note.",
      treble([0, 1, 2].map((inv) => M.triad("C", "major", 1, inv)), { figures: [["5", "3"], ["6"], ["6", "4"]] })),
    example("G7 in its four positions.",
      treble([0, 1, 2, 3].map((inv) => M.seventh("C", "major", 5, inv)), { figures: [["7"], ["6", "5"], ["4", "3"], ["4", "2"]] })),
  ],
  "g6-chords": [
    example("<b>V7 to I</b> in C major: B rises to C, F falls to E.",
      { brace: true, staves: [treble(above(line("B4+F5:h C5+E5:h"), ["V7", "I"])), bass(line("G3+D4:h C3+G3:h"))] }),
    example("<b>ii7 to V</b> in C major.",
      treble(above([M.seventh("C", "major", 2), M.triad("C", "major", 5)], ["ii7", "V"]))),
  ],
  "g6-non-chord": [
    example("A <b>passing note</b> (*) steps between two chord notes.",
      { brace: true, staves: [treble([...line("E4"), Object.assign(line("F4")[0], { mark: true }), ...line("G4:h")]), bass(line("C3+G3:h C3+G3:h"))] }),
    example("An <b>auxiliary note</b> (*) steps away and back.",
      { brace: true, staves: [treble([...line("G4"), Object.assign(line("A4")[0], { mark: true }), ...line("G4:h")]), bass(line("C3+E3:h C3+E3:h"))] }),
    example("A <b>suspension</b> (*): C is held over chord V, then falls to B.",
      { brace: true, staves: [
        treble([...line("C5:h~"), Object.assign(line("C5")[0], { mark: true }), ...line("B4")], { barlines: [0] }),
        bass(line("C3+G3:h G2+D3:h"), { barlines: [0] })] }),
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
    ["4-3", "C5 B4", "G3~ G3", ["4", "3"]], ["7-6", "C5 B4", "D3~ D3", ["7", "6"]], ["9-8", "D5 C5", "C3~ C3", ["9", "8"]],
  ].map(([name, upper, low, figures]) => {
    const [held, resolved] = line(/** @type {string} */ (upper));
    return example(`<b>${name}</b>: the held note (*) falls by step.`,
      { brace: true, staves: [
        treble([Object.assign(held, { mark: true }), resolved]),
        bass(line(/** @type {string} */ (low)), { figures: /** @type {string[]} */ (figures).map((f) => [f]) }),
      ] });
  }),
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

const api = { EXAMPLES, soundOf };

export default api;
