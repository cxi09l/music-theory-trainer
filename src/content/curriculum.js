/* content/curriculum.js - the curriculum.
 *
 * Every grade/topic the app teaches. Each topic carries:
 *   why       - the logical, acoustic or perceptual reason the topic exists or
 *               works as it does; never the exam requirement
 *   history   - optional historical or etymological reason, shown labelled
 *   exam      - optional note of what the exam asks, kept out of `why`
 *   what      - the concise lesson (HTML string)
 *   questions - a generator (rng) => Question, producing a fresh question each
 *               call so practice never runs dry. The rng is a seeded generator
 *               (see core/rng.js): pass a fixed seed and a generator is exactly
 *               reproducible, which is what the tests assert on.
 *   tags      - optional topic tags (e.g. "comingNext" for scaffolded items)
 *
 * A Question is { prompt, choices, answer, explanation?, audio?, a11yText?,
 * meta? } - see core/validate.js. `meta` describes the question's structure so
 * core/diagnose.js can explain the *likely confusion* behind a wrong answer.
 *
 * Grades 1-6 carry full question generators; Grades 7-8 carry the drillable
 * identification items plus clearly-flagged "coming next" composition topics.
 *
 * Also holds the "Why" explainer index and the maps linking topics to an
 * explainer or a music lab.
 *
 * This is the file to grow. The engine (session, srs, ui) is content-agnostic.
 */
import N from "../notation.js";
import curriculum from "../core/curriculum-manifest.js";
import labs from "../labs.js";
import helpers from "./helpers.js";
import signsData from "./data/signs.js";
import termsData from "./data/terms.js";
import buildTasks from "./build-tasks.js";
import notationGenerators from "./generators/notation.js";
import rhythmGenerators from "./generators/rhythm.js";
import rhythmBuild from "./generators/rhythm-build.js";
import pitchBuild from "./generators/pitch-build.js";
import keysGenerators from "./generators/keys.js";
import intervalsGenerators from "./generators/intervals.js";
import terminologyGenerators from "./generators/terminology.js";
import harmonyGenerators from "./generators/harmony.js";
import extractGenerators from "./generators/extract.js";

const { Q, QM, andList } = helpers;
const { buildNoteQuestion, buildTonicTriadQuestion, buildIntervalAboveQuestion,
  buildHarmonicSeventhQuestion, buildDominantSeventhQuestion } = buildTasks;
const { barlinesQuestion, beamingQuestion, gradeBeamingQuestion, completeBarQuestion, tupletBuildQuestion, fillGapQuestion,
  upbeatBarlinesQuestion, upbeatCompleteQuestion, wholeBarRestBuildQuestion } = rhythmBuild;
const { keySignatureBuildQuestion, rewriteMelodyQuestion, transposeMelodyQuestion, scaleBuildQuestion,
  triadBuildQuestion, enharmonicBuildQuestion, ledgerBuildQuestion, accidentalBuildQuestion, chromaticBuildQuestion } = pitchBuild;
const SCOPE = curriculum.WRITTEN_SCOPE;
const { SIGNS } = signsData;
const { TERMS, LANG_NAME } = termsData;
const { readNotesQuestion, ledgerReadQuestion, accidentalReadQuestion, altoClefQuestion, enharmonicQuestion, octaveTransposeQuestion,
  fourClefQuestion, clefRewriteQuestion, transposeInstrumentQuestion,
  transposeIntervalQuestion } = notationGenerators;
const { VALUE_PAIRS_DEMI, wholeBarRestQuestion, noteValueQuestion, timeClassifyQuestion, dottedPairQuestion,
  dottedValueQuestion, tupletQuestion, breveValueQuestion, simpleTimeQuestion,
  barCompletionQuestion, irregularTimeQuestion, irregularDivisionQuestion } = rhythmGenerators;
const { keySignatureQuestion, degreeNumberQuestion, relativeKeyQuestion, melodicMinorQuestion,
  minorFormQuestion, degreeNameQuestion, chromaticScaleQuestion } = keysGenerators;
const { toneSemitoneQuestion, intervalNumberQuestion, intervalQuestion, g4IntervalQuestion,
  buildG4IntervalQuestion, buildG5IntervalQuestion, intervalQualityQuestion,
  compoundIntervalQuestion, intervalInversionQuestion } = intervalsGenerators;
const { ornamentQuestion, ornamentSignQuestion, termQuestion, signQuestion,
  instrumentQuestion, instrumentPassageQuestion, percussionPitchQuestion } = terminologyGenerators;
const { triadFunctionQuestion, tonicTriadQuestion, chordIdQuestion, g5CadenceQuestion,
  beyondGrade5, interruptedCadenceQuestion, cadenceHarmonyQuestion, figuredBassQuestion,
  dominant7thQuestion, supertonic7thQuestion, dominant7thNotationQuestion,
  figuredBassInKeyQuestion, modulationQuestion, nonChordToneQuestion, suspensionQuestion,
  secondarySeventhQuestion, chromaticChordQuestion, augmentedSixthQuestion,
  secondaryDominantQuestion } = harmonyGenerators;
const { extractQuestion } = extractGenerators;

// A grade that introduces no signs gets no signs drill of its own: it would
// only repeat the previous grade's.
function termsAndSigns(grade) {
  const terms = Q(`terminology.terms.g${grade}`, `Recognise Grade ${grade} terms`, "terminology", "recognise", grade, (rng) => termQuestion(rng, grade));
  if (!SIGNS.some((s) => s.lvl === grade)) return terms;
  return QM([
    terms,
    Q(`terminology.signs.g${grade}`, `Read Grade ${grade} signs`, "terminology", "recognise", grade, (rng) => signQuestion(rng, grade)),
  ], (rng) => (rng.bool(0.6) ? 0 : 1));
}

const TERM_GROUPS = { tempo: "Speed", tempochange: "Changing speed", dynamics: "Dynamics", articulation: "Touch",
  technique: "Playing directions", expression: "Character", navigation: "Finding your way", qualifier: "Small words" };
const FOREIGN = ["Fr.", "Ger."];

// The lesson lists exactly what the grade's questions draw on.
function gradeVocabulary(grade) {
  const terms = TERMS.filter((t) => t.lvl === grade);
  const groups = Object.entries(TERM_GROUPS)
    .map(([cat, label]) => ({ label, list: terms.filter((t) => t.cat === cat && !FOREIGN.includes(t.lang)) }))
    .concat(FOREIGN.map((lang) => ({ label: LANG_NAME[lang], list: terms.filter((t) => t.lang === lang) })))
    .filter((g) => g.list.length);
  const signs = SIGNS.filter((s) => s.lvl === grade);
  return "<p><b>New at this grade</b>, on top of everything from the grades before:</p><ul>"
    + groups.map((g) => `<li>${g.label}: ${andList(g.list.map((t) => `<i>${t.term}</i>`))}</li>`).join("")
    + (signs.length ? `<li>Signs: ${andList(signs.map((x) => x.name))}</li>` : "")
    + "</ul>";
}

// How to approach a set of questions on one extract, for every grade's set.
const READ_AN_EXTRACT = "<p>Take in the whole extract before answering anything. Check the <b>clef</b>, the <b>key signature</b> and the <b>time signature</b> first: most of the later questions depend on them. A sharp or flat in the key signature applies to every note with that letter name, in every octave. Bars are counted from the first, and notes within a bar left to right, leaving out rests.</p><p>Some questions are statements to mark true or false, or sentences to finish with one of several endings; others want a number, such as how many times a note appears or which bar holds something. For a count, go bar by bar and tick off each one, since one missed note changes the answer.</p>";
const MELODY_WHY = "A melody is where keys, rhythms and signs meet. Reading them together is what lets you play or sing it, and it shows how the pieces depend on each other: the same key signature means one key or another depending on the notes it governs.";

const grades = [
  {
    grade: 1, title: "Grade 1", role: "practice",
    topics: [
      {
        id: "g1-notes", title: "Reading notes & accidentals",
        why: "The two staves are one system split around middle C - learn the landmark lines and you can read either clef without counting up from the bottom every time.",
        what: "<p>Treble lines are <b>E G B D F</b>, spaces <b>F A C E</b>; bass lines are <b>G B D F A</b>, spaces <b>A C E G</b>. Middle C sits one ledger line below the treble staff and one above the bass.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why those squiggles?</b> Both clefs are stylised letters that medieval scribes wrote on a line to fix its pitch. The treble clef is an ornate <b>G</b> - its curl circles the line that is G; the bass clef is an <b>F</b> - its two dots sit either side of the F line. So each clef literally points at the note it names.</p><p>A <b>sharp</b> (♯) raises a note a semitone and a <b>flat</b> (♭) lowers it. Either one holds for the rest of the bar on its own line or space, and a <b>natural</b> (♮) cancels it. The bar line clears them all.</p>",
        questions: QM([
          Q("notation.note.construct", "Construct notes on the staff", "notation", "construct", 1, buildNoteQuestion),
          Q("notation.note.read", "Read notes in treble and bass clef", "notation", "recognise", 1, readNotesQuestion),
          Q("notation.accidentals.read", "Read sharps, flats and naturals through a bar", "notation", "recognise", 1, accidentalReadQuestion),
          Q("notation.accidentals.construct", "Write and cancel sharps and flats", "notation", "construct", 1, accidentalBuildQuestion),
        ], [20, 45, 20, 15]),
      },
      {
        id: "g1-rhythm", title: "Note values, tones & semitones",
        why: "Everything in rhythm is built by halving: each value splits into two of the next. And every scale is just a pattern of tones and semitones.",
        what: "<p>A semibreve = 2 minims = 4 crotchets = 8 quavers = 16 semiquavers. A <b>semitone</b> is the smallest step (one key on the piano); a <b>tone</b> is two semitones.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Where the names come from:</b> these are medieval fossils. The breve was the original unit; semibreve means half a breve. Minim comes from Latin <i>minima</i> (smallest - it was the shortest note early notation could write). Crotchet is from French <i>crochet</i> (a little hook - the name first described a note with a hooked flag on its stem). Quaver means to shake or tremble (it moves so fast). American names - whole, half, quarter, eighth - just make the halving hierarchy explicit.</p>",
        questions: QM([
          Q("rhythm.note-values.g1", "Relate basic note values", "rhythm", "calculate", 1, noteValueQuestion),
          Q("intervals.tone-semitone", "Distinguish tones and semitones", "intervals", "recognise", 1, toneSemitoneQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g1-keys", title: "C, G, D & F major",
        why: "C major uses only the white keys. Start the same tone-tone-semitone pattern on any other note and some notes must be raised or lowered to fit it: from G you need F♯, from F you need B♭. G and F lie a 5th either side of C, and each needs just one accidental, which is where the circle of fifths begins.",
        history: "The flat, natural and sharp signs all began as the letter b. Medieval singers wrote a round b for the 'soft' B (our B♭) and a square b for the 'hard' B (our B♮). The round b became ♭; the square b became both ♮ and ♯.",
        what: "<p>C major (no sharps or flats), then G major (1 sharp) and D major (2 sharps) clockwise, and F major (1 flat) anticlockwise. Plus naming simple intervals by number, and numbering each note of the scale as a degree, counting the tonic as 1.</p>",
        questions: QM([
          Q("keys.signature.g1", "Recognise Grade 1 key signatures", "keys", "recognise", 1, (rng) => keySignatureQuestion(rng, 1, "major")),
          Q("intervals.number.g1", "Count intervals by number", "intervals", "calculate", 1, (rng) => intervalNumberQuestion(rng, 1)),
          Q("keys.degree-number.g1", "Number the degrees of Grade 1 scales", "keys", "recognise", 1, (rng) => degreeNumberQuestion(rng, 1)),
          Q("keys.scale.construct.major.g1", "Write major scales with accidentals", "keys", "construct", 1, (rng) => scaleBuildQuestion(rng, 1, "major", ["C"])),
        ], [30, 25, 20, 25]),
      },
      {
        id: "g1-time", title: "Time signatures & beats",
        why: "Two numbers stacked at the start of a piece tell you how to feel it: how many beats fill a bar, and which note value <i>is</i> the beat. They look like a fraction but aren't one - the bar is a measure of time, not a sum.",
        what: "<p>The <b>top</b> number counts the beats per bar; the <b>bottom</b> names the beat by how many fit a semibreve (2 = minim, 4 = crotchet, 8 = quaver). So <b>2/4</b> is two crotchet beats, <b>3/4</b> three, <b>4/4</b> four. Bar-lines fall after each full group of beats.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why a bottom number at all?</b> Because every note value is built by halving the semibreve, any beat unit is a power of two - which is exactly what the bottom number reports. Bar-lines came surprisingly late: Renaissance singers read unbarred parts, each in its own part-book. Barring grew out of keyboard and lute tablature and only became regular in the 17th century.</p>",
        questions: QM([
          Q("rhythm.time-signature.simple.g1", "Interpret simple time signatures", "rhythm", "calculate", 1, simpleTimeQuestion),
          Q("rhythm.bar-completion.g1", "Complete a bar with one note or rest", "rhythm", "calculate", 1, barCompletionQuestion),
          Q("rhythm.bar-completion.construct.g1", "Write notes and rests to complete a bar", "rhythm", "construct", 1, completeBarQuestion),
          Q("rhythm.barlines.g1", "Add bar lines in simple time", "rhythm", "construct", 1, (rng) => barlinesQuestion(rng, 1)),
          Q("rhythm.beaming.g1", "Beam notes by the beat in simple time", "rhythm", "construct", 1, (rng) => beamingQuestion(rng, 1, SCOPE[1].timeSignatures)),
        ], (rng) => rng.int(0, 4)),
      },
      {
        id: "g1-whole-bar-rest", title: "The whole-bar rest",
        why: "A bar where nothing sounds is common, and spelling it out with rests that add up to the bar would make the player do sums for nothing. One sign that always means 'this whole bar is silent' is read at a glance, so the semibreve rest does that job in every time signature.",
        what: "<p>A <b>semibreve rest</b> hangs from the fourth line of the staff. On its own in a bar it means <b>the whole bar is silent</b>, however long the bar is: two crotchet beats in 2/4, three in 3/4, four in 4/4. It is written in the middle of the bar.</p><p>A silence that fills only part of a bar is written with ordinary rests that add up to it, beat by beat.</p>",
        questions: QM([
          Q("rhythm.whole-bar-rest.g1", "Recognise the whole-bar rest", "rhythm", "recognise", 1, wholeBarRestQuestion),
          Q("rhythm.whole-bar-rest.construct.g1", "Write a whole-bar rest", "rhythm", "construct", 1, wholeBarRestBuildQuestion),
        ], [60, 40]),
      },
      {
        id: "g1-triad", title: "The tonic triad",
        why: "Stack a 3rd and a 5th on the key note and you have the tonic triad, the principal point of rest in common-practice tonal music. It is one historically important way to organise harmony, not a physical template for every chord or musical tradition.",
        history: "<i>Triad</i> is from Latin <i>trias</i>, 'a group of three'. The German theorist Johannes Lippius is credited with the term <i>trias harmonica</i>, 'harmonic triad', in 1612.",
        what: "<p>A <b>triad</b> is three notes a 3rd apart: a root, the note a 3rd above, and the note a 5th above. Built on the <b>tonic</b> (the key note), it is the <b>tonic triad</b> - C-E-G in C major. It is the most stable chord in the key, which is why so many pieces begin and end on it.</p>",
        questions: QM([
          Q("harmony.tonic-triad.construct.g1", "Construct tonic triads", "harmony", "construct", 1, (rng) => buildTonicTriadQuestion(rng, 1)),
          Q("harmony.tonic-triad.identify.g1", "Identify tonic triads", "harmony", "recognise", 1, (rng) => tonicTriadQuestion(rng, 1)),
        ], (rng) => rng.bool(0.35) ? 0 : 1),
      },
      {
        id: "g1-terms", title: "Everyday terms & signs",
        why: "Notes alone don't say how fast, how loud, or how smoothly to play. A shared set of short words lets a composer say that on the page, and any player who knows the words can follow them, whatever language they speak.",
        history: "The words are mostly Italian because opera, the sonata and the concerto took shape in Italy in the 17th and early 18th centuries, and Italian musicians worked all over Europe. Their working vocabulary became everyone's.",
        what: "<p>The everyday speed words, the loud and soft marks from <i>pp</i> to <i>ff</i>, gradual changes of speed and volume, smooth and detached playing, the words that send you back to the start and tell you where to stop, and the metronome mark and common-time sign that set the beat.</p>" + gradeVocabulary(1),
        questions: termsAndSigns(1),
      },
      {
        id: "g1-melody", title: "Questions on a melody",
        why: "Each drill so far isolates one skill, but music never arrives that way: the same few bars carry a key, a metre, note names, intervals and performance directions all at once. Reading a melody means taking them in together, and noticing how they connect, such as a key signature that changes how every F is played.",
        exam: "The last section of the paper prints one short melody and asks five one-mark questions on it, drawing on everything in the grade: a true-or-false statement, a question with one answer to choose, and sentences to complete.",
        what: READ_AN_EXTRACT + "<p>To name the key, read the key signature, then look at the last note: a melody usually ends on its key note. A <b>tie</b> joins two notes of the same pitch; a <b>slur</b> joins different pitches.</p>",
        questions: Q("analysis.extract.g1", "Answer questions on a melody", "notation", "analyse", 1, (rng) => extractQuestion(rng, 1)),
      },
    ],
  },
  {
    grade: 2, title: "Grade 2", role: "practice",
    topics: [
      {
        id: "g2-keys", title: "More keys, major & minor",
        why: "A major key a 5th higher keeps all but one note of the old key, and the one that changes is raised to become its new leading note. So each step round the circle of fifths adds exactly one sharp (or, going the other way, one flat). A relative minor shares its major's signature because it uses the same seven notes, starting from the major's 6th.",
        what: "<p>Major keys out to A, B♭ and E♭, plus the minor keys <b>A, E and D minor</b> - the relative minors of C, G and F major. The minor's signature comes from its <i>relative major</i>.</p>",
        questions: QM([
          Q("keys.signature.major.g2", "Recognise Grade 2 major key signatures", "keys", "recognise", 2, (rng) => keySignatureQuestion(rng, 2, "major")),
          Q("keys.signature.minor.g2", "Recognise Grade 2 minor key signatures", "keys", "recognise", 2, (rng) => keySignatureQuestion(rng, 2, "minor")),
          Q("keys.relative.g2", "Pair relative major and minor keys", "keys", "recognise", 2, (rng) => relativeKeyQuestion(rng, 2)),
          Q("keys.degree-number.g2", "Number the degrees of Grade 2 scales", "keys", "recognise", 2, (rng) => degreeNumberQuestion(rng, 2)),
          Q("keys.scale.construct.harmonic-minor.g2", "Write harmonic minor scales with accidentals", "keys", "construct", 2, (rng) => scaleBuildQuestion(rng, 2, "harmonicMinor")),
        ], [30, 17, 17, 16, 20]),
      },
      {
        id: "g2-time", title: "Minim-beat & quaver-beat metres, and triplets",
        why: "The beat isn't always a crotchet. A minim can be the beat (2/2, 3/2, 4/2) or a quaver can (3/8) - the bottom number tells you which. And a triplet lets three notes share the space of two, borrowing a moment of the compound feel inside simple time.",
        what: "<p>The <b>bottom</b> number still names the beat by how many fill a semibreve: 2 = minim, 4 = crotchet, 8 = quaver. So <b>2/2</b> is two minim beats, <b>3/2</b> three, <b>4/2</b> four, and <b>3/8</b> three quaver beats. A <b>triplet</b> fits three equal notes into the time of two, marked with a small <b>3</b>.</p>",
        questions: QM([
          Q("rhythm.time-signature.simple.g2", "Interpret Grade 2 time signatures", "rhythm", "calculate", 2, (rng) => simpleTimeQuestion(rng, 2)),
          Q("rhythm.tuplet.triplet", "Recognise triplets", "rhythm", "recognise", 2, (rng) => tupletQuestion(rng, "triplet")),
          Q("rhythm.barlines.g2", "Add bar lines in minim-beat and quaver-beat metres", "rhythm", "construct", 2, (rng) => barlinesQuestion(rng, 2, SCOPE[2].added.timeSignatures)),
          Q("rhythm.tuplet.construct.triplet", "Mark triplets", "rhythm", "construct", 2, (rng) => tupletBuildQuestion(rng, "triplet")),
        ], [40, 20, 20, 20]),
      },
      {
        id: "g2-intervals", title: "Intervals by number",
        why: "Counting letter names gives an interval a number that ignores sharps and flats: C-E and C♯-E♭ are both 3rds, though they span different numbers of semitones. The number tells you how the notes sit on the staff; the exact size, the quality, is a separate fact you add later.",
        history: "Interval names are ordinal numbers inherited from Latin (<i>tertia</i>, 'third'; <i>quinta</i>, 'fifth'). Ordinals count positions starting from the first, so both end notes are counted and a note against itself is a unison, 'one', never zero. The older Greek names counted the same way: the 5th was <i>diapente</i>, 'through five'.",
        what: "<p>Count the lower note as 1 and step up the letters to the higher note. C up to G is C-D-E-F-G = a 5th. The same count works regardless of any sharps or flats.</p>",
        questions: Q("intervals.number.g2", "Count Grade 2 intervals by number", "intervals", "calculate", 2, (rng) => intervalNumberQuestion(rng, 2)),
      },
      {
        id: "g2-rhythm", title: "Note values & rests",
        why: "Rests mirror note values because a player who stops still has to know exactly when to come back in. A dot adds half the value again, which is how a system built entirely by halving gets a note worth three of the next value down.",
        what: "<p>The same halving relationships extend to rests, which mirror the note values. Knowing how many of one value fill another is the key skill.</p><p>A <b>dot</b> adds half the note's value again, so a dotted note holds three of the next value down: a <b>dotted semibreve</b> lasts three minims, a dotted minim three crotchets. Rests take dots too: a <b>dotted crotchet rest</b> is three quavers' silence, a <b>dotted quaver rest</b> three semiquavers'.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why notate silence at all?</b> Early plainchant had no rests - a single voice simply paused. Rests became essential once medieval polyphony wove several independent lines together: to keep parts lined up, a singer needed to count exactly how long to wait, so each note value was given a matching symbol for its silence. Franco of Cologne's mensural notation (c.1280) already had them.</p>",
        questions: Q("rhythm.note-values.g2", "Relate Grade 2 note values and rests", "rhythm", "calculate", 2, dottedPairQuestion),
      },
      {
        id: "g2-ledger-lines", title: "Ledger lines",
        why: "Five lines cover only about an octave and a half, so the staff is extended one short line at a time. Ledger lines keep the same line-space pattern as the staff, so the letter names keep running in order.",
        what: "<p>A <b>ledger line</b> is a short extra line for a note above or below the staff. Read it by counting on from the nearest staff line: lines go up or down two letters at a time (treble below: E, C, A; treble above: F, A, C). Grade 2 goes up to two ledger lines either side.</p>",
        questions: QM([
          Q("notation.ledger-lines.read.g2", "Read notes up to two ledger lines from the staff", "notation", "recognise", 2, (rng) => ledgerReadQuestion(rng, 2)),
          Q("notation.ledger-lines.construct.g2", "Write notes up to two ledger lines from the staff", "notation", "construct", 2, (rng) => ledgerBuildQuestion(rng, 2)),
        ], [60, 40]),
      },
      {
        id: "g2-same-pitch", title: "Same pitch, treble & bass",
        why: "The treble and bass staves are two views of one run of pitches, and they overlap around middle C. A note there can be written on either staff and sounds exactly the same: only the line or space that shows it changes.",
        what: "<p>Work from <b>middle C</b>: one ledger line below the treble staff, one ledger line above the bass staff. A note keeps its distance from middle C in either clef, so the D just above middle C sits just under the treble staff, and just above the first ledger line over the bass staff. The letter name and any sharp or flat stay the same.</p><p>Because the staves overlap only around middle C, these rewrites stay near it: from the A on the second ledger line below the treble staff up to the E on the second ledger line above the bass.</p>",
        questions: Q("notation.rewrite.same-pitch.g2", "Rewrite a melody at the same pitch in the other clef", "notation", "transcribe", 2, (rng) => rewriteMelodyQuestion(rng, 2)),
      },
      {
        id: "g2-triad", title: "Tonic triads, major & minor",
        why: "Lower the 3rd of a major triad by a semitone and you have a minor triad: the root and 5th stay put and only the 3rd changes. That one note is the whole difference between the two chords.",
        history: "<i>Major</i> and <i>minor</i> are Latin for 'greater' and 'lesser': the major 3rd is the larger of the two 3rds.",
        what: "<p>The tonic triad is still root + 3rd + 5th on the key note. In a <b>minor</b> key the 3rd is a semitone lower than in major (A-C-E, not A-C♯-E), which is the whole difference in colour. The 5th is unchanged.</p>",
        questions: QM([
          Q("harmony.tonic-triad.construct.g2", "Construct Grade 2 tonic triads", "harmony", "construct", 2, (rng) => buildTonicTriadQuestion(rng, 2)),
          Q("harmony.tonic-triad.identify.g2", "Identify major and minor tonic triads", "harmony", "recognise", 2, (rng) => tonicTriadQuestion(rng, 2)),
        ], (rng) => rng.bool(0.3) ? 0 : 1),
      },
      {
        id: "g2-terms", title: "More terms & signs",
        why: "<i>Dal segno</i> sends the player back to a sign instead of the start, so a repeat can begin partway through. The other new words fill in the slowest and fastest speeds, changes of speed that happen at once rather than gradually, and small words like <i>molto</i> and <i>poco</i> that sharpen the others.",
        history: "The navigation words are plain Italian: <i>da capo</i> means 'from the head' (the beginning), <i>dal segno</i> 'from the sign' and <i>fine</i> 'end'.",
        what: "<p>The slowest and fastest everyday speeds, sudden changes of speed, more shades of character, the small words (<i>molto, poco, più, meno, con, senza</i>) that combine with the others, and signs for gently detached notes, two minim beats in a bar and bars of rest counted in one.</p>" + gradeVocabulary(2),
        questions: termsAndSigns(2),
      },
      {
        id: "g2-melody", title: "Questions on a melody",
        why: MELODY_WHY,
        exam: "As at Grade 1, five one-mark questions on one printed melody, now with this grade's keys, metres and signs, and a number to find, such as how often a note occurs.",
        what: READ_AN_EXTRACT + "<p>From this grade a key signature can stand for a major key or its <b>relative minor</b>. A minor melody almost always shows the leading note, its raised 7th, as an accidental, so look for it: if it is there, the key is minor; if not, and the melody ends on the major key note, it is major.</p>",
        questions: Q("analysis.extract.g2", "Answer questions on a melody", "notation", "analyse", 2, (rng) => extractQuestion(rng, 2)),
      },
    ],
  },
  {
    grade: 3, title: "Grade 3", role: "practice",
    topics: [
      {
        id: "g3-melodic", title: "The three minor scales",
        why: "Natural minor has no leading note: its 7th sits a whole tone below the tonic, so it lacks the semitone pull into the tonic that makes a cadence sound final. Harmonic minor raises the 7th to get that pull back, which gives the dominant chord its leading note (hence 'harmonic'), but leaves an awkward augmented 2nd between the 6th and 7th. Melodic minor smooths that gap for a tune (hence 'melodic') by raising the 6th too on the way up, then falls back to the natural form on the way down, where no leading note is needed.",
        what: "<p><b>Natural</b> minor uses the key signature as-is; <b>harmonic</b> minor raises the 7th (making an augmented 2nd); <b>melodic</b> minor raises the 6th and 7th ascending, reverting descending.</p>",
        questions: QM([
          Q("keys.minor-scale.construct-leading-note", "Construct the harmonic-minor leading note", "keys", "construct", 3, buildHarmonicSeventhQuestion),
          Q("keys.minor-scale.melodic-descending", "Recognise melodic minor in each direction", "keys", "recognise", 3, melodicMinorQuestion),
          Q("keys.minor-scale.forms", "Distinguish the three minor-scale forms", "keys", "recognise", 3, minorFormQuestion),
        ], [25, 20, 55]),
      },
      {
        id: "g3-keys", title: "Keys up to 4 sharps and flats",
        why: "Each step further round the circle adds one more accidental, and the new one is always in the same place in the scale: a new sharp is the new key's leading note, and a new flat is the new key's 4th. A relative minor starts on its major's 6th, a minor 3rd below the major's tonic, and borrows its signature.",
        what: "<p>All major and minor keys up to <b>four sharps or flats</b>: the majors C, G, D, A, E and F, B♭, E♭, A♭, and the minors A, E, B, F♯, C♯ and D, G, C, F. A minor key takes the key signature of its relative major, a minor 3rd above it.</p><p>Each new key brings its tonic triad and its scale degrees, numbered from the tonic as 1.</p>",
        questions: QM([
          Q("keys.signature.major.g3", "Recognise Grade 3 major key signatures", "keys", "recognise", 3, (rng) => keySignatureQuestion(rng, 3, "major")),
          Q("keys.signature.minor.g3", "Recognise Grade 3 minor key signatures", "keys", "recognise", 3, (rng) => keySignatureQuestion(rng, 3, "minor")),
          Q("keys.degree-number.g3", "Number the degrees of Grade 3 scales", "keys", "recognise", 3, (rng) => degreeNumberQuestion(rng, 3)),
          Q("harmony.tonic-triad.identify.g3", "Identify Grade 3 tonic triads", "harmony", "recognise", 3, (rng) => tonicTriadQuestion(rng, 3)),
          Q("harmony.tonic-triad.construct.g3", "Construct Grade 3 tonic triads", "harmony", "construct", 3, (rng) => buildTonicTriadQuestion(rng, 3)),
          Q("keys.signature.construct.g3", "Write Grade 3 key signatures", "keys", "construct", 3, (rng) => keySignatureBuildQuestion(rng, 3)),
        ], [24, 24, 14, 12, 10, 16]),
      },
      {
        id: "g3-compound", title: "Simple & compound time",
        why: "Whether each beat divides into three or two is what separates 6/8 from 2/4: both have two beats in a bar, but in 6/8 each beat splits into three quavers. How a written metre actually sounds, lilting or marching, still depends on tempo, accent and performance style.",
        history: "Medieval mensural notation called triple division <i>perfect</i> and duple <i>imperfect</i>, and marked them with a full circle and a broken one. That broken circle survives as the C sign for 4/4: it was never a C for 'common time'.",
        what: "<p>In compound time (6/8, 9/8, 12/8) the beat is a dotted note dividing into three; divide the top number by three for the number of beats.</p>",
        questions: QM([
          Q("rhythm.metre.simple-compound", "Classify simple and compound metre", "rhythm", "recognise", 3, timeClassifyQuestion),
          Q("rhythm.barlines.g3", "Add bar lines in compound time", "rhythm", "construct", 3, (rng) => barlinesQuestion(rng, 3, SCOPE[3].added.timeSignatures)),
          Q("rhythm.beaming.g3", "Beam notes by the beat in compound time", "rhythm", "construct", 3, (rng) => beamingQuestion(rng, 3, SCOPE[3].added.timeSignatures)),
        ], (rng) => rng.int(0, 2)),
      },
      {
        id: "g3-upbeat", title: "Music that starts with an upbeat",
        why: "Plenty of melodies begin on a weak beat that leans into a strong one, much as many spoken phrases open with an unstressed word before the first stress. Bar lines mark the strong beats, not where the music happens to start, so the notes before the first strong beat make an incomplete opening bar.",
        what: "<p>An <b>upbeat</b> (also called an <b>anacrusis</b>) is a note or group of notes before the first strong beat. It stands before the first bar line, in a bar shorter than the time signature gives. Count the bars from that first bar line: every full bar after it holds exactly what the time signature says.</p><p>The <b>last bar</b> is usually shortened by the length of the upbeat, so that the upbeat and the last bar add up to one whole bar. A melody in 3/4 that opens with a one-beat upbeat usually ends with a two-beat bar.</p>",
        questions: QM([
          Q("rhythm.upbeat.barlines.g3", "Add bar lines to a melody that starts with an upbeat", "rhythm", "construct", 3, upbeatBarlinesQuestion),
          Q("rhythm.upbeat.complete.g3", "Complete the last bar of a melody that starts with an upbeat", "rhythm", "construct", 3, upbeatCompleteQuestion),
        ], [50, 50]),
      },
      {
        id: "g3-quality", title: "Interval quality", domain: "Physics",
        why: "Interval numbers count letters, so two 3rds can differ by a semitone: C-E spans four semitones (major), C-E♭ three (minor). Quality names the exact size. 4ths, 5ths and octaves don't come in a major and minor pair the way 3rds do; their usual size is called perfect.",
        history: "'Perfect' and 'imperfect' come from medieval classifications of consonance: the unison, 4th, 5th and octave were the perfect consonances, 3rds and 6ths imperfect. Simple frequency ratios help explain how some of these intervals sound, but how they feel in music also depends on style, timbre, context and learned convention.",
        what: "<p>2nds, 3rds, 6ths and 7ths are major or minor; unisons, 4ths, 5ths and octaves are perfect. One semitone outside gives augmented or diminished.</p><p>At this grade every interval is measured up from the key note, in a major key or in the harmonic or melodic form of a minor key. Above a major key note every interval is major or perfect; above a minor one the 3rd is minor, and the 6th and 7th are minor or major depending on the form.</p>",
        questions: QM([
          Q("intervals.quality.construct.g3", "Construct intervals by quality", "intervals", "construct", 3, (rng) => buildIntervalAboveQuestion(rng, 3)),
          Q("intervals.quality.identify.g3", "Identify interval number and quality", "intervals", "calculate", 3, intervalQuestion),
        ], (rng) => rng.bool(0.3) ? 0 : 1),
      },
      {
        id: "g3-notation", title: "Demisemiquavers, ledger lines & octave transposition",
        why: "Note values halve without end, so the demisemiquaver is just the next rung down. An octave line exists because notes far above or below the staff need stacks of ledger lines that are slow to read; moving the line an octave keeps every letter name and changes only the register.",
        history: "<i>Demisemiquaver</i> stacks two 'halves' onto quaver: <i>demi</i> and <i>semi</i> both mean half, so it is half of half a quaver. <i>8va</i> abbreviates Italian <i>ottava</i>, 'octave'.",
        what: "<p>A <b>demisemiquaver</b> is half a semiquaver: two of them fill one semiquaver, 32 fill a semibreve. The halving just continues. <b>Octave transposition</b> rewrites a melody an octave higher or lower; because an octave is the 'same note' higher, every letter name and interval is kept - only the octave number changes, which is how a part hops between treble and bass clef without ledger-line pile-ups. Notes three or four <b>ledger lines</b> away are read the same way as nearer ones, counting on two letters per line from the staff.</p>",
        questions: QM([
          Q("rhythm.note-values.demisemiquaver", "Relate demisemiquaver values", "rhythm", "calculate", 3, (rng) => noteValueQuestion(rng, VALUE_PAIRS_DEMI)),
          Q("rhythm.note-values.construct.g3", "Write demisemiquavers and dotted semiquavers into a bar", "rhythm", "construct", 3, (rng) => fillGapQuestion(rng, 3)),
          Q("notation.transpose.octave", "Transpose notation by an octave", "notation", "calculate", 3, octaveTransposeQuestion),
          Q("notation.rewrite.octave.g3", "Rewrite a melody an octave away in the other clef", "notation", "transcribe", 3, (rng) => rewriteMelodyQuestion(rng, 3)),
          Q("notation.ledger-lines.read.g3", "Read notes three or four ledger lines from the staff", "notation", "recognise", 3, (rng) => ledgerReadQuestion(rng, 3)),
          Q("notation.ledger-lines.construct.g3", "Write notes three or four ledger lines from the staff", "notation", "construct", 3, (rng) => ledgerBuildQuestion(rng, 3)),
        ], [18, 18, 18, 16, 15, 15]),
      },
      {
        id: "g3-terms", title: "Terms & signs",
        why: "Once speed and volume are covered, most new words describe character: whether the music is light or heavy, calm or agitated, simple or majestic, and whether a change comes gradually or <i>subito</i>.",
        history: "Many terms are everyday Italian words: <i>sforzando</i> means 'forcing', <i>pesante</i> 'weighing' and <i>scherzando</i> 'joking', from the same root as the <i>scherzo</i>.",
        what: "<p>Mostly words of character and mood, with the sudden accent <i>sforzando</i> and a few more small words.</p>" + gradeVocabulary(3),
        questions: termsAndSigns(3),
      },
      {
        id: "g3-melody", title: "Questions on a melody",
        why: MELODY_WHY,
        exam: "As at Grades 1 and 2, five one-mark questions on one printed melody, now with this grade's keys, compound metres and interval types.",
        what: READ_AN_EXTRACT + "<p>In <b>compound time</b> the top number divides by 3 and the beat is a dotted note: 6/8 has two dotted-crotchet beats, not six quaver beats. Intervals between the key note and a note above it now take a <b>type</b> as well as a number: major, minor or perfect.</p>",
        questions: Q("analysis.extract.g3", "Answer questions on a melody", "notation", "analyse", 3, (rng) => extractQuestion(rng, 3)),
      },
    ],
  },
  {
    grade: 4, title: "Grade 4", role: "practice",
    topics: [
      {
        id: "g4-degree-names", title: "Technical names of scale degrees",
        why: "Naming a note by its place relative to the tonic, rather than by its letter, works the same in every key, so it describes the note's role. Most names are positional: the dominant is the 5th above the tonic, the subdominant the 5th below it, the mediant halfway (a 3rd) from tonic up to dominant, and the submediant halfway from tonic down to subdominant. The leading note is the one name that describes behaviour: a semitone below the tonic, it leads up into it.",
        history: "<i>Mediant</i> comes from Latin for 'in the middle'. The subdominant ('under-dominant') appears as <i>soudominant</i> in Dandrieu's 1719 treatise on accompaniment, and Rameau took it up in 1726 as the dominant's mirror image a 5th below the tonic.",
        what: "<p>The seven degrees, in order: <b>tonic, supertonic, mediant, subdominant, dominant, submediant, leading note</b>. The subdominant sits a 5th <i>below</i> the tonic (mirroring the dominant a 5th above), and the leading note is only a semitone below the tonic in major and harmonic/melodic (ascending) minor. In natural minor the unraised 7th is a whole tone below the tonic and is called the <i>subtonic</i> instead - it doesn't lean into the tonic the way a true leading note does.</p>",
        questions: Q("keys.scale-degree.names", "Name scale-degree functions", "keys", "recognise", 4, degreeNameQuestion),
      },
      {
        id: "g4-intervals", title: "Intervals by number and quality",
        why: "An interval's <i>number</i> (count the letter names) and its <i>quality</i> (the exact semitone span) are two separate facts. That's why C-E and C-Eb are both 'thirds' yet sound different: same number, different quality.",
        what: "<p>Count letter names inclusively for the number (C up to E = C,D,E = a 3rd). Then size it: major/minor for 2nds 3rds 6ths 7ths, perfect for unison 4th 5th octave, with augmented/diminished one semitone outside.</p><p>Measure between <i>any</i> two notes of a key, not just up from the tonic, and the augmented and diminished intervals appear on their own: the 4th to the 7th of a major scale is an <b>augmented 4th</b> (F up to B in C major), and the raised 7th of harmonic minor gives an <b>augmented 2nd</b> from the 6th and a <b>diminished 7th</b> up to the 6th (G♯ up to F in A minor).</p>",
        questions: QM([
          Q("intervals.quality.construct.g4", "Construct Grade 4 intervals", "intervals", "construct", 4, buildG4IntervalQuestion),
          Q("intervals.quality.identify.g4", "Identify Grade 4 intervals", "intervals", "calculate", 4, g4IntervalQuestion),
        ], (rng) => rng.bool(0.3) ? 0 : 1),
      },
      {
        id: "g4-key-signatures", title: "Keys up to 5 sharps and flats",
        why: "Key signatures aren't arbitrary - they fall straight out of the circle of fifths. Each step clockwise adds one sharp, each step anticlockwise adds one flat, always in a fixed order (FCGDAEB / BEADGCF). That order isn't arbitrary either: each new sharp is a 5th above the previous one (F♯→C♯→G♯→...), and each new flat a 5th below (B♭→E♭→A♭→...). The same interval that generates the keys generates their accidentals.",
        what: "<p>This level covers all major and minor keys up to five sharps and five flats, in both clefs, plus harmonic and melodic minor forms.</p>",
        questions: QM([
          Q("keys.signature.g4", "Recognise Grade 4 key signatures", "keys", "recognise", 4, (rng) => keySignatureQuestion(rng, 4)),
          Q("keys.signature.construct.g4", "Write Grade 4 key signatures", "keys", "construct", 4, (rng) => keySignatureBuildQuestion(rng, 4)),
        ], (rng) => rng.bool(0.6) ? 0 : 1),
      },
      {
        id: "g4-alto-clef", title: "The alto (C) clef", domain: "History",
        why: "The viola's range sits between the treble and bass staves, so either of those clefs would need many ledger lines. The alto clef puts middle C on the middle line, which keeps most viola notes on the staff.",
        history: "The clef sign is a stylised letter C. Medieval scribes fixed the pitch of a staff by writing a letter on one of its lines; the treble clef is a stylised G and the bass clef an F. The C clef could sit on different lines for different voices, which is why alto and tenor versions both survive.",
        what: "<p>The alto clef is a <b>C clef</b>: its centre marks <b>middle C (C4)</b>, which sits on the <b>middle line</b>. From there, read up and down in line/space steps just like any clef. The lines from bottom to top are <b>F A C E G</b>; the spaces are <b>G B D F</b>.</p>",
        questions: QM([
          Q("notation.clef.alto", "Read the alto clef", "notation", "recognise", 4, altoClefQuestion),
          Q("notation.note.construct.alto", "Place notes in the alto clef", "notation", "construct", 4, (rng) => buildNoteQuestion(rng, "alto")),
          Q("notation.rewrite.clef.g4", "Rewrite a melody in or out of the alto clef", "notation", "transcribe", 4, (rng) => rewriteMelodyQuestion(rng, 4)),
        ], [45, 25, 30]),
      },
      {
        id: "g4-double-acc", title: "Double sharps/flats & enharmonics",
        why: "Double accidentals keep spelling consistent inside a key - the leading note of G# minor is F𝄪, not G, because every scale needs one of each letter name.",
        what: `<p>A <b>double sharp</b> ${N.glyphBeside("double sharp")} raises a note two semitones; a <b>double flat</b> ${N.glyphBeside("double flat")} lowers it two. Two notes that sound identical but are spelled differently - like F𝄪 and G, or G♯ and A♭ - are <b>enharmonic equivalents</b>. Which spelling you use depends on the key and the musical direction.</p>`,
        questions: QM([
          Q("notation.enharmonic.double-accidentals", "Resolve double accidentals and enharmonics", "notation", "calculate", 4, enharmonicQuestion),
          Q("notation.enharmonic.construct", "Respell notes enharmonically", "notation", "construct", 4, enharmonicBuildQuestion),
        ], (rng) => rng.bool(0.6) ? 0 : 1),
      },
      {
        id: "g4-time", title: "Time, duplets, double dots & the breve",
        why: "Whether a beat splits in two or in three is what gives a march its stride and a jig its lilt - it's the difference between simple and compound time.",
        history: "The breve's name is Latin <i>brevis</i>, 'short'. In medieval notation it was shorter than the long (<i>longa</i>) and the maxima; as music came to be written in ever shorter values, the breve ended up the longest note still in common use.",
        what: "<p>In <b>simple time</b> (2/4, 3/4, 4/4) each beat divides into two. In <b>compound time</b> (6/8, 9/8, 12/8) each beat is a <i>dotted</i> note that divides into three; the top number divided by three gives the number of beats. The same rules cover the other beat lengths: <b>4/8</b> is four quaver beats, <b>6/4</b> and <b>9/4</b> have dotted-minim beats, and <b>6/16</b>, <b>9/16</b> and <b>12/16</b> have dotted-quaver beats. A <b>dot</b> adds half a note's value, a <b>second dot</b> adds half again. A <b>duplet</b> fits two notes into the time of three; a <b>triplet</b> fits three into the time of two. The <b>breve</b> is the longest common value - twice a semibreve.</p>",
        questions: QM([
          Q("rhythm.note-values.breve", "Relate the breve to shorter values", "rhythm", "calculate", 4, breveValueQuestion),
          Q("rhythm.note-values.double-dotted", "Calculate double-dotted note values", "rhythm", "calculate", 4, dottedValueQuestion),
          Q("rhythm.tuplet.duplet", "Recognise duplets", "rhythm", "recognise", 4, (rng) => tupletQuestion(rng, "duplet")),
          Q("rhythm.metre.simple-compound.g4", "Classify stage-four metres", "rhythm", "recognise", 4, (rng) => timeClassifyQuestion(rng, 4)),
          Q("rhythm.barlines.g4", "Add bar lines in stage-four metres", "rhythm", "construct", 4, (rng) => barlinesQuestion(rng, 4, SCOPE[4].added.timeSignatures)),
          Q("rhythm.beaming.g4", "Beam notes in dotted-quaver beats", "rhythm", "construct", 4, (rng) => beamingQuestion(rng, 4, ["6/16", "9/16", "12/16"])),
          Q("rhythm.tuplet.construct.duplet", "Mark duplets", "rhythm", "construct", 4, (rng) => tupletBuildQuestion(rng, "duplet")),
          Q("rhythm.note-values.construct.g4", "Write breves and double-dotted notes into a bar", "rhythm", "construct", 4, (rng) => fillGapQuestion(rng, 4)),
        ], (rng) => rng.int(0, 7)),
      },
      {
        id: "g4-triads", title: "Tonic, subdominant & dominant triads",
        why: "I, IV and V between them contain all seven notes of the scale - which is why so much music is built from just these three chords.",
        what: "<p>A <b>triad</b> stacks two 3rds: a root, a 3rd and a 5th, all in <b>root position</b>. The three primary triads are built on the <b>tonic (I)</b>, <b>subdominant (IV)</b> and <b>dominant (V)</b>. In a minor key they come from the harmonic minor: <b>i</b> and <b>iv</b> are minor, but <b>V</b> is major because of the raised 7th (E-G♯-B in A minor). Inversions of these chords are a Grade 5 topic.</p>",
        questions: QM([
          Q("harmony.primary-triads.function", "Identify primary-triad functions", "harmony", "recognise", 4, triadFunctionQuestion),
          Q("harmony.primary-triads.construct", "Write primary triads", "harmony", "construct", 4, (rng) => triadBuildQuestion(rng, 4)),
        ], (rng) => rng.bool(0.6) ? 0 : 1),
      },
      {
        id: "g4-ornaments", title: "Ornaments", domain: "History",
        why: "An ornament sign packs a short group of decorating notes into one symbol, so the score stays readable and the player knows which decoration is meant.",
        history: "In the Baroque period singers and players were expected to decorate melodies themselves, and much of this was improvised rather than written. Signs let composers ask for particular decorations, though exactly how each was played varied by country and period. <i>Mordent</i> comes from Italian <i>mordente</i>, 'biting'.",
        what: "<p>The common ornaments: the <b>trill</b> (rapid alternation with the note above), the <b>upper</b> and <b>lower mordent</b> (one quick alternation above or below), the <b>turn</b> (above-note-below-note), and the grace notes - the crushed <b>acciaccatura</b> and the leaning <b>appoggiatura</b>.</p><p>Each has its own sign: <b>tr</b> for the trill, a short zigzag for the upper mordent and the same zigzag with a vertical stroke for the lower, a sideways S for the turn, and a small grace note before the main note - with a stroke through its stem for the acciaccatura, without one for the appoggiatura.</p>",
        questions: Q("terminology.ornaments.sound", "Recognise ornament signs", "terminology", "recognise", 4, ornamentQuestion),
      },
      {
        id: "g4-chromatic", title: "The chromatic scale",
        why: "Major and minor scales pick seven notes and skip the rest. The chromatic scale skips nothing: it walks all twelve semitones in the octave, the complete palette every other scale is carved from.",
        history: "<i>Chromatic</i> comes from Greek <i>chroma</i>, 'colour'. Ancient Greek theory used it as the name of one of its three kinds of tetrachord (a four-note scale segment).",
        what: "<p>A <b>chromatic scale</b> rises or falls entirely by <b>semitones</b>, so it sounds all twelve different pitches before repeating at the octave. The name is from Greek <i>chroma</i> (colour) - the extra notes 'colour' the plain diatonic scale. The seven notes of a major scale plus these five in-between notes make the full twelve.</p><p>Written out, a chromatic scale must move only by semitones, sound each pitch once before the octave, and use no letter name more than twice. One reliable spelling (the 'harmonic' chromatic scale) keeps the tonic and dominant letters once each and uses every other letter twice, the same way up and down: C D♭ D E♭ E F F♯ G A♭ A B♭ B C.</p>",
        questions: QM([
          Q("keys.scale.chromatic", "Recognise chromatic-scale spelling", "keys", "recognise", 4, chromaticScaleQuestion),
          Q("keys.scale.chromatic.construct", "Write a chromatic scale", "keys", "construct", 4, chromaticBuildQuestion),
        ], [60, 40]),
      },
      {
        id: "g4-terms", title: "Terms & signs",
        why: "Composers write directions in whatever language they choose, and from the late 19th century many French composers used French, so reading their scores means knowing the French words too.",
        history: "Debussy and Ravel are well-known examples: Debussy's piano preludes are marked in French, such as <i>Très calme et doucement expressif</i>, rather than in Italian.",
        what: "<p>More Italian terms of speed and character, the first <b>French</b> terms, with German to follow at Grade 5, and the string players' directions: plucked or bowed, muted or not, which string to stay on, and which way each bow stroke travels.</p>" + gradeVocabulary(4),
        questions: termsAndSigns(4),
      },
      {
        id: "g4-instruments", title: "Orchestral instruments",
        why: "A passage is usually written for a particular instrument, and knowing the instrument tells you a lot about the part: what family it belongs to, how high or low it sits, and which instruments could share or answer its line.",
        what: "<p>The orchestra's standard instruments fall into four <b>families</b>: <b>strings</b> (violin, viola, cello, double bass), <b>woodwind</b> (flute, oboe, clarinet, bassoon), <b>brass</b> (trumpet, horn, trombone, tuba) and <b>percussion</b> (timpani, side drum, bass drum, cymbals). Within a family the larger instruments sound lower: the violin, flute and trumpet are the highest of their families, and the double bass, bassoon and tuba the lowest.</p><p>Percussion is of <b>definite pitch</b> when it sounds notes you can name, like the tuned timpani, and of <b>indefinite pitch</b> when it does not, like the side drum, bass drum and cymbals.</p>",
        questions: QM([
          Q("terminology.instruments.passage", "Answer questions on a passage's instrument", "terminology", "recognise", 4, instrumentPassageQuestion),
          Q("terminology.instruments.percussion", "Tell definite from indefinite pitch", "terminology", "recognise", 4, (rng) => percussionPitchQuestion(rng, 4)),
        ], [75, 25]),
      },
      {
        id: "g4-passage", title: "Questions on a melody or passage",
        why: "A part is written for someone to play. Knowing the instrument tells you why the passage sits where it does, which clef it uses and which instruments share its family, and the theory of the grade explains what the player is asked to do.",
        exam: "The section doubles to ten one-mark questions, on a melody or on a passage for a named orchestral instrument (with a question on the instrument itself): mostly numbers to find, such as a count or a bar number, then statements to mark true or false and answers to choose.",
        what: READ_AN_EXTRACT + "<p>A passage is written in the clef its instrument reads, which may be the <b>alto clef</b> for the viola. Degrees now have their <b>technical names</b> (tonic, supertonic, mediant and so on), any two neighbouring notes can be asked as an interval, or counted (how many times the music moves by a perfect 4th), and an <b>ornament</b> sign may appear on a note.</p>",
        questions: Q("analysis.extract.g4", "Answer questions on a melody or passage", "notation", "analyse", 4, (rng) => extractQuestion(rng, 4)),
      },
    ],
  },
  {
    grade: 5, title: "Grade 5", role: "practice",
    topics: [
      {
        id: "g5-key-id", title: "All keys & key identification",
        why: "A key signature lists exactly the notes the key needs, so the key can be read off it. In a sharp key the last sharp is the leading note, a semitone below the major tonic; with two or more flats, the second-to-last flat names the major key. Each signature also stands for a minor key, a minor 3rd below its relative major.",
        what: "<p>All major and minor keys up to <b>six</b> sharps and flats. Recognise a key from its signature, and give the signature of any named key. A minor key borrows the signature of its relative major (a minor 3rd above).</p>",
        questions: QM([
          Q("keys.identify.g5", "Identify all Grade 5 keys", "keys", "recognise", 5, (rng) => keySignatureQuestion(rng, 5)),
          Q("keys.signature.construct.g5", "Write Grade 5 key signatures", "keys", "construct", 5, (rng) => keySignatureBuildQuestion(rng, 5)),
        ], (rng) => rng.bool(0.6) ? 0 : 1),
      },
      {
        id: "g5-intervals", title: "All intervals, compound & inverted",
        why: "An interval's number follows the spelling and its quality gives the exact size, so C-G♯ (augmented 5th) and C-A♭ (minor 6th) sound the same on a piano but are different intervals: they belong to different keys and move differently. Inverted intervals add up to 9, not 8, because the note the two intervals share is counted in both.",
        what: "<p>Name any interval from any note by number and quality, including chromatic intervals such as the <b>augmented 3rd</b>, <b>diminished 6th</b>, <b>augmented 7th</b> and <b>diminished octave</b>. A <b>compound</b> interval is larger than an octave (a 9th, 10th... up to a 15th, two octaves) and takes the quality of the simple interval an octave smaller. To <b>invert</b> an interval, the numbers add to 9 and the quality flips (major↔minor, augmented↔diminished, perfect stays perfect).</p><p>Writing an interval means finding the right letter first (count up the number), then the accidental that gives the quality.</p>",
        questions: QM([
          Q("intervals.quality.g5", "Name all interval qualities", "intervals", "calculate", 5, intervalQualityQuestion),
          Q("intervals.inversion", "Invert intervals", "intervals", "calculate", 5, intervalInversionQuestion),
          Q("intervals.compound", "Name compound intervals", "intervals", "calculate", 5, compoundIntervalQuestion),
          Q("intervals.construct.g5", "Write simple and compound intervals above any note", "intervals", "construct", 5, buildG5IntervalQuestion),
        ], [40, 20, 20, 20]),
      },
      {
        id: "g5-chords", title: "Chords & cadences",
        why: "A Roman numeral names a chord by the scale degree of its root, so the label shows the chord's job in the key (I is home, V the dominant) whatever the key. An inversion changes which note is in the bass, and with it how settled the chord sounds, without changing its name. A cadence is the chord pair at a phrase end: V-I sounds closed partly because the leading note in V rises a semitone to the tonic while the bass moves from dominant to tonic.",
        history: "Roman numerals for chord roots appear in Vogler's writing in 1778 and were popularised by Gottfried Weber in 1817-21, who used capitals for major chords and small letters for minor ones. <i>Cadence</i> comes from Latin <i>cadere</i>, 'to fall'.",
        what: "<p>Identify the triads on <b>I, ii, IV and V</b> in root position and first/second inversion. In a minor key, using the harmonic minor, they are <b>i, ii°, iv and V</b>. Recognise three cadences in C, G, D and F major: <b>perfect</b> (V-I), <b>plagal</b> (IV-I) and <b>imperfect</b> (ending on V). The <b>interrupted</b> cadence (V-vi) and building the <b>dominant seventh</b> (V7) appear now and then as extras, marked <i>Beyond Grade 5</i>; they do not count toward your Grade 5 level.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why these names?</b> 'Perfect' (V-I) is the most conclusive landing, ending on the 'perfect' stability of the tonic; both chords stand in root position, and with either one inverted the close does not count as perfect. 'Plagal' (IV-I) comes from Greek <i>plagios</i> (oblique); it was the 'Amen' cadence of church music, approaching home from the subdominant below rather than the dominant above - quieter and less forceful. 'Interrupted' (V-vi) tricks the ear: the dominant sets up an expected resolution to I, then goes somewhere else instead.</p>",
        questions: QM([
          Q("harmony.dominant-seventh.construct", "Construct dominant seventh chords (beyond Grade 5)", "harmony", "construct", 5, (rng) => beyondGrade5(buildDominantSeventhQuestion(rng, SCOPE[5].majorKeys))),
          Q("harmony.chord.function-inversion", "Identify chord function and inversion", "harmony", "calculate", 5, chordIdQuestion),
          Q("harmony.cadence.identify", "Identify cadence types", "harmony", "recognise", 5, g5CadenceQuestion),
          Q("harmony.cadence.choose-chords", "Choose chords at cadence points", "harmony", "calculate", 5, cadenceHarmonyQuestion),
          Q("harmony.cadence.interrupted", "Recognise the interrupted cadence (beyond Grade 5)", "harmony", "recognise", 5, interruptedCadenceQuestion),
          Q("harmony.chord.construct-inversion", "Write chords in root position and inversion", "harmony", "construct", 5, (rng) => triadBuildQuestion(rng, 5)),
        ], [18, 22, 20, 16, 8, 16]),
      },
      {
        id: "g5-ornaments", title: "Ornament signs", domain: "History",
        why: "A single squiggle can stand for a whole flurry of notes. Recognising an ornament from its written-out realisation - and knowing the sign it replaces - lets you read at a glance what a composer wants decorated.",
        what: "<p>The common signs and their realisations: the <b>trill</b> (a long alternation with the note above), the <b>upper</b> and <b>lower mordent</b> (one quick alternation above or below), and the <b>turn</b> (above, main note, below, main note). Grade 5 shows the written-out version and asks you to name the sign it stands for. The notes above and below come from the key signature, so an upper mordent on E uses F in C major but F♯ in D major.</p>",
        questions: Q("terminology.ornaments.sign", "Match ornaments to their signs", "terminology", "recognise", 5, ornamentSignQuestion),
      },
      {
        id: "g5-clefs", title: "The four clefs", domain: "History",
        why: "Each clef puts a different part of the pitch range on the five lines, so each instrument can use the one that keeps its usual notes on the staff. The tenor clef serves the higher notes of the cello, bassoon and trombone, which would otherwise need ledger lines above the bass staff.",
        history: "All four come from one idea: medieval scribes wrote a letter on a staff line to fix its pitch, and the G, F and C clefs are those letters stylised over centuries. The C clef could be placed on whichever line suited a voice, which is why it survives in two positions, alto and tenor.",
        what: "<p>The <b>tenor clef</b> is a C clef centring middle C on the <b>fourth line up</b> (used for higher cello, bassoon and trombone passages). With the alto clef (middle C on the centre line) you can now read all four common clefs, and compare a melody rewritten from one clef to another at the same pitch or an octave or two away.</p>",
        questions: QM([
          Q("notation.clefs.four", "Read treble, bass, alto and tenor clefs", "notation", "recognise", 5, fourClefQuestion),
          Q("notation.clefs.octave-rewrite", "Recognise a melody rewritten in another clef", "notation", "recognise", 5, clefRewriteQuestion),
          Q("notation.rewrite.clef.g5", "Rewrite a melody in or out of the tenor clef", "notation", "transcribe", 5, (rng) => rewriteMelodyQuestion(rng, 5)),
        ], [45, 25, 30]),
      },
      {
        id: "g5-transposition", title: "Transposition", domain: "History",
        why: "A transposing part is written so that the same written note always takes the same fingering, whatever size the instrument is. A player can switch between B♭ and A clarinets, or between different saxophones, without relearning; working out the gap between written and sounding pitch is the composer's or arranger's job.",
        history: "18th-century natural horns and trumpets had no valves and could play only the notes of one harmonic series. To change key the player swapped a crook, a length of tubing that changed the instrument's pitch, and the part was written as if in C. Clarinettists did the same job by switching between instruments in C, B♭ and A. Valves and keywork removed most of the need, but the notation stayed.",
        what: "<p>Transpose a melody by a named interval, up or down. Know the common transposing instruments: instruments <b>in B♭</b> sound a major 2nd lower than written, <b>in A</b> a minor 3rd lower, <b>in F</b> a perfect 5th lower. To sound a given concert pitch you write that interval <i>higher</i>.</p>",
        questions: QM([
          Q("notation.transpose.instrument", "Transpose for common instruments", "notation", "calculate", 5, transposeInstrumentQuestion),
          Q("notation.transpose.interval", "Transpose notes by a named interval", "notation", "calculate", 5, transposeIntervalQuestion),
          Q("notation.transpose.melody", "Rewrite a melody for a transposing instrument", "notation", "transcribe", 5, transposeMelodyQuestion),
        ], (rng) => rng.int(0, 2)),
      },
      {
        id: "g5-terms", title: "Foreign terms & signs",
        why: "Directions are written in whatever language the composer chooses, so a working vocabulary needs Italian plus the French and German that many 19th- and 20th-century composers used.",
        history: "Italian is the default because opera, the sonata and the concerto took shape in Italy in the 17th and early 18th centuries, and Italian musicians worked all over Europe. Later composers sometimes chose their own language: Beethoven gave German tempo markings in his Piano Sonata Op. 101 (1816), which a reviewer at the time took as a sign of a German-minded style.",
        what: "<p>The dying-away dynamics, more Italian terms of character, the first <b>German</b> terms, and the pianist's directions: the two pedals, which hand takes a note, and the spread chord.</p>" + gradeVocabulary(5),
        questions: termsAndSigns(5),
      },
      {
        id: "g5-instruments", title: "Instruments & voices",
        why: "The families group instruments by how they make sound: a vibrating string, a reed or an air edge, the player's lips, or something struck or shaken. That shapes each instrument's tone and range, and scores list the families in a fixed order so a reader always knows where to look.",
        history: "The voice names are older than the modern voice types. <i>Tenor</i> is from Latin <i>tenere</i>, 'to hold': in medieval music the tenor part held the main melody. <i>Alto</i> is Latin <i>altus</i>, 'high', meaning higher than the tenor. <i>Soprano</i> is from Italian <i>sopra</i>, 'above'.",
        what: "<p>The four families - <b>strings, woodwind, brass, percussion</b> - how each produces its sound, and the clef each instrument reads. Grade 5 adds the <b>harp</b>, <b>piccolo</b>, <b>cor anglais</b> and <b>piano</b>, and more percussion: the <b>triangle, tambourine, castanets</b> and <b>tam-tam</b> (indefinite pitch) and the <b>xylophone, marimba, glockenspiel, vibraphone, celesta</b> and <b>tubular bells</b> (definite pitch). The harp, piano, marimba and celesta read from two staves.</p><p>Reed instruments use a <b>single reed</b> (clarinet) or a <b>double reed</b> (oboe, cor anglais, bassoon). A <b>transposing</b> instrument sounds a different note from the one written: the clarinet and trumpet are usually in B♭, the horn and cor anglais in F.</p><p>The six standard voices from highest to lowest: <b>soprano, mezzo-soprano, alto, tenor, baritone, bass</b>.</p><p class=\"muted\" style=\"font-size:.9em\"><b>What defines the families?</b> Strings are bowed or plucked (the vibrating string is the source). Woodwind produce sound by a reed (oboe, clarinet, bassoon, saxophone) or an edge-tone across a hole (flute, piccolo) - the material doesn't matter, which is why the saxophone is woodwind despite being metal. Brass use the player's vibrating lips against a cup mouthpiece (trumpet, horn, trombone, tuba). Percussion are struck or shaken.</p>",
        questions: Q("terminology.instruments-voices", "Classify instruments and voices", "terminology", "recognise", 5, instrumentQuestion),
      },
      {
        id: "g5-irregular", title: "Irregular metres & divisions",
        why: "Not every bar splits evenly. A top number of 5 or 7 won't divide into neat 2s or 3s, so the beats fall into unequal groups - the off-kilter drive of a Balkan dance or 'Take Five'. And not every beat splits evenly either: note values only ever halve, so five or seven notes to a beat need a number written over them.",
        what: "<p><b>Unequal</b> (often called irregular, asymmetric or additive) metres such as <b>5/4, 7/8 and 5/8</b> combine longer and shorter beats or pulse groups - 5/8 may be 3+2 or 2+3, while 7/8 may be 2+2+3 or another ordering. Beaming, accents and performance tell you which grouping applies.</p><p>A beat can also be split irregularly. A <b>quintuplet</b> or <b>sextuplet</b> fits 5 or 6 equal notes into the time of <b>4</b> of the same value, marked with the number over the group: five semiquavers in the time of a crotchet, say.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Whose history?</b> These metres have long histories in Balkan, Turkish and other performance traditions. They became prominent in twentieth-century Western concert music through composers including Bartók and Stravinsky, but that reception history is not their origin.</p>",
        questions: QM([
          Q("rhythm.metre.irregular", "Interpret irregular metres", "rhythm", "calculate", 5, irregularTimeQuestion),
          Q("rhythm.tuplet.irregular", "Calculate irregular divisions", "rhythm", "calculate", 5, irregularDivisionQuestion),
          Q("rhythm.barlines.g5", "Add bar lines in irregular metres", "rhythm", "construct", 5, (rng) => barlinesQuestion(rng, 5, SCOPE[5].added.timeSignatures)),
          Q("rhythm.beaming.g5", "Beam Grade 5 metres, irregular bars in groups of 2 and 3", "rhythm", "construct", 5, (rng) => gradeBeamingQuestion(rng, 5)),
          Q("rhythm.tuplet.construct.irregular", "Mark irregular divisions", "rhythm", "construct", 5, (rng) => tupletBuildQuestion(rng, rng.pick(SCOPE[5].added.tuplets))),
        ], (rng) => rng.int(0, 4)),
      },
      {
        id: "g5-passage", title: "Questions on a piano piece or passage",
        why: "Theory exists to explain real music. A passage brings every grade's material together on one page, and noticing things across it, such as a rhythm that comes back or the highest point of a phrase, is how a player starts to see its shape rather than just its notes.",
        exam: "Ten one-mark questions on a short piano piece or a passage for an orchestral instrument, testing general musical observation as well as the grade's theory: mostly statements to mark true or false, with numbers to find and answers to choose, including which instrument could play part of a piano piece.",
        what: READ_AN_EXTRACT + "<p>Piano music sits on two staves joined by a brace: the right hand reads the upper, usually treble, the left hand the lower, usually bass. Notes struck together line up vertically, so an interval between the hands is read from one stave to the other, and is often more than an octave (a <b>compound</b> interval). To say whether an instrument could play a phrase at the same pitch, find the phrase's lowest and highest notes and compare them with the instrument's range: a violin cannot go below the G below middle C, and a double bass or tuba rarely rises far above middle C. A cello, bassoon or trombone part may move into the <b>tenor clef</b> for its higher notes. Look across the passage as well as at single notes: which bar repeats a rhythm, where the highest note falls, what the signs ask for. Any key up to six sharps or flats, and any metre of the grade, may appear.</p>",
        questions: Q("analysis.extract.g5", "Answer questions on a piano piece or passage", "notation", "analyse", 5, (rng) => extractQuestion(rng, 5)),
      },
    ],
  },
  {
    grade: 6, title: "Grade 6", role: "practice",
    topics: [
      {
        id: "g6-figured-bass", title: "Figured bass & inversions", domain: "History",
        why: "The figures count intervals above the bass, so a bass line plus a few numbers fixes the whole chord and its inversion without writing out every part.",
        history: "It comes from Baroque continuo practice (c.1600-1750): keyboard and lute players improvised the harmony from a bass line and these figures, while the composer wrote out the melody and the bass.",
        what: "<p>The figures count intervals above the bass. A triad: <b>5/3</b> (root), <b>6</b> (first inversion), <b>6/4</b> (second inversion). A 7th chord: <b>7</b>, <b>6/5</b>, <b>4/3</b>, <b>4/2</b> for its four positions.</p>",
        questions: QM([
          Q("harmony.figured-bass.positions", "Decode figured-bass positions", "harmony", "calculate", 6, figuredBassQuestion),
          Q("harmony.dominant-seventh.positions", "Identify dominant seventh positions", "harmony", "calculate", 6, dominant7thQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g6-chords", title: "Dominant & supertonic 7ths",
        why: "The dominant 7th holds two notes that each lie a semitone from a note of the tonic chord. In C major it is G-B-D-F: B, the leading note, rises to C, and F, the 7th, falls to E. Those two semitone steps, a tritone apart and moving inward, are why V7 resolves so firmly onto I.",
        what: "<p><b>V7</b> adds a minor 7th above the dominant triad (e.g. G-B-D-F in C major). The tritone between the 3rd and 7th of the chord (B-F) resolves inward: B rises to C (the tonic), F falls to E (the 3rd). It has four positions - root position plus three inversions (V7, V7b, V7c, V7d). The <b>supertonic 7th (ii7)</b> commonly precedes V; at Grade 6 it appears in root position (figure 7) and first inversion (figure 6/5). In a minor key its triad is diminished, so the chord is half-diminished, <b>iiø7</b> (B-D-F-A in A minor).</p>",
        questions: QM([
          Q("harmony.dominant-seventh.identify", "Identify dominant seventh chords", "harmony", "recognise", 6, dominant7thNotationQuestion),
          Q("harmony.supertonic-seventh.identify", "Identify supertonic seventh chords", "harmony", "recognise", 6, supertonic7thQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g6-non-chord", title: "Melodic decoration",
        why: "Melodies move by step far more than chords change, so notes between or around the chord notes are unavoidable. Naming them by how they are approached and left tells you whether a clash is a passing colour or a deliberate tension that resolves.",
        history: "Several names describe the gesture: <i>appoggiatura</i> is from Italian <i>appoggiare</i>, 'to lean', and a suspension is a note held over (suspended) from the previous chord.",
        what: "<p>The non-chord notes: <b>passing</b> and <b>auxiliary</b> notes (stepwise), the <b>suspension</b> (held over and resolved down), the <b>appoggiatura</b> (leant on, by leap then step), the <b>anticipation</b> and the <b>changing note</b>.</p>",
        questions: Q("harmony.non-chord-notes", "Identify melodic decoration", "harmony", "recognise", 6, nonChordToneQuestion),
      },
      {
        id: "g6-modulation", title: "Principles of modulation",
        why: "The dominant and subdominant keys each differ from the home key by one note, and the relative minor uses the same notes apart from its raised leading note. So a single new accidental is enough to move to any of them, and a pivot chord that belongs to both keys lets the change happen smoothly.",
        what: "<p>Music most often modulates to <b>closely related keys</b>: the <b>dominant</b> (a 5th above), the <b>subdominant</b> (a 4th above) and the <b>relative minor</b>. A move to the dominant is signalled by a <b>raised 4th</b> (a new leading note); to the subdominant by a <b>flattened 7th</b>; to the relative minor by a <b>raised 5th</b>. A <b>pivot chord</b> belongs to both keys and eases the change - the same chord has a function in each key.</p>",
        questions: Q("harmony.modulation.principles", "Analyse closely related modulations", "harmony", "calculate", 6, modulationQuestion),
      },
      {
        id: "g6-terms", title: "Terms in three languages",
        why: "A direction is often a phrase rather than a single word, and the small words decide what it means: <i>sans</i>, <i>nicht</i> or <i>non</i> turns an instruction round, and <i>très</i>, <i>etwas</i> or <i>tanto</i> sets how far to go.",
        what: "<p>More Italian words of character and pace, and the short French and German words that build longer directions: with and without, very and rather, a and not. Read a phrase one word at a time: <i>nicht zu schnell</i> is 'not too fast', <i>très doux</i> 'very sweetly'.</p>" + gradeVocabulary(6),
        questions: termsAndSigns(6),
      },
      {
        id: "g6-harmony-write", title: "Harmonising a melody",
        why: "Choosing chords for a melody puts the separate rules together: each chord must contain the melody note, the progression must lead convincingly to the cadence, and every part must move smoothly. There are many good answers, which is why it is practised as writing rather than as a single-answer drill.",
        history: "Four-part writing for soprano, alto, tenor and bass is the texture of the Lutheran chorale, and Bach's chorale harmonisations have long been the standard model for it.",
        what: "<p>This is a writing task: given a short melody, choose suitable chords (by Roman numeral) at the cadence points and through the phrase, then voice them in four parts. Drill the building blocks - figured bass, 7th chords, cadences - in the other Grade 6 topics; full harmonisation practice is coming next.</p>",
        questions: null,
        tags: ["comingNext"],
      },
    ],
  },
  {
    grade: 7, title: "Grade 7", role: "practice",
    topics: [
      {
        id: "g7-chromatic", title: "Chromatic chords",
        why: "The diminished 7th is built entirely from minor 3rds, so it divides the octave into four equal parts: there are only three different ones, and each can resolve into several keys, which makes it a useful pivot. The Neapolitan replaces the supertonic chord with a major chord on the flattened 2nd, whose ♭2 falls to the leading note when it moves to V.",
        what: "<p>The <b>diminished 7th</b> stacks minor 3rds and is highly unstable. The <b>Neapolitan 6th</b> is a major triad on the <i>flattened</i> supertonic (♭II), almost always in first inversion, used to approach the dominant. Plus secondary (non-dominant) 7th chords.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why 'Neapolitan'?</b> The name conventionally links the chord to the Neapolitan opera school of the early 18th century - composers like Alessandro Scarlatti and Pergolesi worked in Naples, then the dominant opera centre of Europe, and made frequent use of this striking ♭II chord. But the chord itself is older: it already appears in Carissimi, Corelli, and Purcell. The name's exact origin is uncertain.</p>",
        questions: Q("harmony.chromatic-chords.g7", "Identify diminished sevenths and Neapolitan sixths", "harmony", "recognise", 7, chromaticChordQuestion),
      },
      {
        id: "g7-secondary-sevenths", title: "Secondary 7th chords",
        why: "Add another 3rd on top of any triad in the key and you get a 7th chord. The added 7th is a dissonance that wants to fall by step, so these chords push forward to the next chord, as in ii7-V7-I. 'Half-diminished' means only the triad is diminished: the 7th above the root is minor, not diminished as in a full diminished 7th.",
        what: "<p>The diatonic 7ths of a major key: <b>Imaj7</b> and <b>IVmaj7</b> (major 7ths); <b>ii7, iii7, vi7</b> (minor 7ths); <b>V7</b> (dominant 7th); and <b>viiø7</b> (half-diminished). All but V7 are the <b>secondary 7ths</b>. Each has four positions, figured <b>7, 6/5, 4/3, 4/2</b> like any 7th chord.</p>",
        questions: Q("harmony.secondary-sevenths", "Identify secondary seventh chords", "harmony", "calculate", 7, secondarySeventhQuestion),
      },
      {
        id: "g7-figured-bass", title: "Suspensions in figured bass",
        why: "Reading the figures for suspensions (4-3, 7-6, 9-8) lets you follow - and realise - the expressive clashes that drive Baroque and Classical part-writing.",
        what: "<p>A suspension is figured by the dissonance resolving to the consonance: <b>4-3</b>, <b>7-6</b>, <b>9-8</b>. The first figure is the held, clashing note; the second is its stepwise resolution. The other c.1620-1790 bass figures give the inversions of triads and 7th chords.</p>",
        questions: QM([
          Q("harmony.figured-bass.suspensions", "Decode figured-bass suspensions", "harmony", "calculate", 7, suspensionQuestion),
          Q("harmony.figured-bass.g7", "Decode figured bass in a key", "harmony", "calculate", 7, figuredBassInKeyQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
      },
      {
        id: "g7-terms", title: "More terms in three languages",
        why: "Ensemble music needs directions about how the players fit together as well as how each part sounds: who follows whom, which version to play, and whether the beat keeps its speed when the metre changes.",
        what: "<p>Italian words for working with other players and reading a part (<i>colla parte</i>, <i>ossia</i>, <i>l'istesso tempo</i>, <i>segue</i>), French directions that change the speed, and German words of feeling and tone. Several are abbreviations of words met earlier, such as <i>legg.</i> and <i>marc.</i></p>" + gradeVocabulary(7),
        questions: termsAndSigns(7),
      },
      {
        id: "g7-composition", title: "Figured bass & melody writing",
        why: "Realising a figured bass turns the figures into four moving parts, and continuing a melody calls on phrase shape and cadence. Both have many good answers, so they are learned by writing, not by single-answer drills.",
        what: "<p>These are writing tasks: realise a more complex figured bass in four-part harmony, and compose or continue a melodic line with stylistic awareness. The chord-recognition and figured-bass drills here build the toolkit; guided writing practice is coming next.</p>",
        questions: null,
        tags: ["comingNext"],
      },
    ],
  },
  {
    grade: 8, title: "Grade 8", role: "practice",
    topics: [
      {
        id: "g8-aug-sixth", title: "Augmented 6th chords",
        why: "All three chords surround the dominant from both sides: in C, A♭ lies a semitone above G and F♯ a semitone below it. The augmented 6th between them opens out by step to an octave on the dominant, which is why these chords lead so strongly to V.",
        history: "The names Italian, French and German are conventional labels of uncertain origin; they don't describe where the chords were used.",
        what: "<p>All three share an <b>augmented 6th</b> above the bass. The <b>Italian</b> adds a major 3rd; the <b>French</b> adds a major 3rd and an augmented 4th; the <b>German</b> adds a major 3rd and a perfect 5th (and sounds like a dominant 7th).</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why Italian, French, German?</b> These are conventional nicknames of uncertain origin and don't reflect actual national usage - the labels just distinguish the three shapes by ear, not by where composers used them. The structural differences matter more than the names: Italian has three notes (the leanest), French adds a note that creates a whole-tone sonority, German adds a perfect 5th making it enharmonically identical to a dominant 7th - which is why it needs careful voice-leading to avoid parallel 5ths when resolving.</p>",
        questions: Q("harmony.augmented-sixths", "Identify augmented sixth chords", "harmony", "recognise", 8, augmentedSixthQuestion),
      },
      {
        id: "g8-secondary-dominant", title: "Secondary dominants",
        why: "Any major or minor chord in the key can be made to sound like a brief tonic by putting its own dominant before it. The dominant's 3rd becomes a temporary leading note, usually a note outside the key, which is why V/V and the rest add colour without leaving the key.",
        history: "Walter Piston popularised the term 'secondary dominant' in his 1941 textbook <i>Harmony</i>. Hugo Riemann's earlier German term, <i>Zwischendominante</i> ('in-between dominant'), is still used in German.",
        what: "<p>A <b>secondary dominant</b> is the dominant 7th (or triad) of a chord other than I, written V/x, or V7/x with the 7th. V/V resolves to V, V/ii to ii, and so on - a momentary 'mini-key' within the prevailing key. To label one, find its root: it lies a perfect 5th above the chord it resolves to, and its 3rd is usually a note outside the key.</p>",
        questions: Q("harmony.secondary-dominants", "Identify secondary dominants", "harmony", "calculate", 8, secondaryDominantQuestion),
      },
      {
        id: "g8-terms", title: "Advanced terms in three languages",
        why: "Late Romantic and early twentieth-century scores ask for fine shades of speed and character, so they need many words for pressing on, holding back and fading, each with a slightly different colour.",
        what: "<p>Italian words for urging the speed on (<i>incalzando</i>, <i>precipitando</i>, <i>stretto</i>) or fading the sound (<i>mancando</i>, <i>estinto</i>), French and German comparatives and adverbs such as <i>peu à peu</i>, <i>schneller</i> and <i>ruhiger</i>, and <i>loco</i>, which cancels an octave sign.</p>" + gradeVocabulary(8),
        questions: termsAndSigns(8),
      },
      {
        id: "g8-composition", title: "Stylistic composition & analysis",
        why: "Writing in a period style and commenting on a score both ask you to explain why a passage works, using harmony, texture and form together. That kind of answer is judged rather than marked right or wrong, so it is learned by writing.",
        what: "<p>These are extended written tasks: compose in a defined style (often Baroque), and analyse a substantial score for harmony, modulation, texture and form. The chromatic-chord drills here sharpen the analytical eye; guided composition and analysis practice is coming next.</p>",
        questions: null,
        tags: ["comingNext"],
      },
    ],
  },
];

const explainers = [
  { id: "monochord", title: "A string over a box", blurb: "Where pitch and the intervals come from." },
  { id: "harmonic-series", title: "The harmonic series", blurb: "One string, many notes at once." },
  { id: "consonance", title: "Why some intervals sound sweet", blurb: "Beating, critical bands and the roughness curve." },
  { id: "cents", title: "Pitch is logarithmic", blurb: "Why we hear ratios, and what a cent is." },
  { id: "timbre", title: "Timbre & the missing fundamental", blurb: "Tone colour as a recipe of harmonics." },
  { id: "circle-of-fifths", title: "The circle of fifths", blurb: "Where key signatures come from." },
  { id: "temperament", title: "Why pianos are slightly out of tune", blurb: "Equal temperament vs just intonation." },
  { id: "three-minors", title: "Why minor has three forms", blurb: "Natural, harmonic, melodic - and the awkward gap." },
  { id: "modes", title: "Modes beyond major & minor", blurb: "Dorian, Phrygian and friends." },
  { id: "keyboard", title: "Semitones on a keyboard", blurb: "Count the keys, name the interval." },
  { id: "build-triads", title: "Build a triad", blurb: "Stack thirds yourself and hear the quality change." },
  { id: "four-clefs", title: "The four clefs", blurb: "Same note, four different positions - middle C as your anchor." },
  { id: "note-values", title: "Note values and duration", blurb: "The subdivision hierarchy from semibreve to semiquaver." },
  { id: "metre", title: "How beats group", blurb: "Simple, compound and irregular - hear the pulse split in twos, threes and unequal groups." },
];

// Link topics to a relevant "Why" explainer so the answer reveal can offer a
// "dig deeper" thread into the science behind the question.
const EXPLAINER_FOR = {
  "g1-keys": "circle-of-fifths", "g2-keys": "circle-of-fifths", "g3-keys": "circle-of-fifths",
  "g4-key-signatures": "circle-of-fifths", "g5-key-id": "circle-of-fifths",
  "g3-melodic": "three-minors",
  "g1-time": "metre", "g2-time": "metre", "g3-compound": "metre", "g4-time": "metre", "g5-irregular": "metre",
  "g4-chromatic": "keyboard",
  "g2-intervals": "monochord",
  "g3-quality": "consonance", "g4-intervals": "harmonic-series", "g5-intervals": "harmonic-series",
  "g1-notes": "four-clefs", "g4-alto-clef": "four-clefs", "g5-clefs": "four-clefs",
};
const LAB_FOR = {
  "g1-time": "metric-entrainment", "g2-time": "metric-entrainment",
  "g3-compound": "metric-entrainment", "g4-time": "metric-entrainment", "g5-irregular": "metric-entrainment",
  "g2-intervals": "string-pitch",
  "g3-quality": "beating",
  "g4-intervals": "frequency-cents",
  "g5-instruments": "harmonic-spectrum",
};
grades.forEach((g) => g.topics.forEach((t) => {
  if (EXPLAINER_FOR[t.id]) t.explainer = EXPLAINER_FOR[t.id];
  if (LAB_FOR[t.id]) {
    t.lab = LAB_FOR[t.id];
    const lab = labs && labs.byId(t.lab);
    if (lab) t.explainer = lab.explainer;
  }
}));

const api = { grades, explainers };

export default api;
