/* content/aural/curriculum.js - the aural curriculum, Initial Grade to Grade 8.
 *
 * Every aural grade and topic, with the same topic fields as the written
 * curriculum (content/curriculum.js). Grade 0 is the Initial Grade, a
 * standalone entry section.
 *
 * All multi-choice questions conform to the Question schema and pass through
 * the same SRS, session and quiz infrastructure as written theory. Singing,
 * tapping and clapping questions additionally carry a `micTask` field that the
 * quiz view uses to show a capture panel instead of numbered choice buttons.
 *
 * Aural test topics by grade:
 *   Initial: clap the pulse, echo-clap, echo sing, one feature
 *   Grade 1: pulse & time sig, echo sing, spot change, dynamics/articulation
 *   Grade 2: 2 or 3 time, echo sing, pitch or rhythm change, dynamics/tempo/articulation
 *   Grade 3: 2/3/4 time, echo sing, spot change longer phrase, tonality/dynamics/tempo
 *   Grade 4: echo 4-bar, sight-sing 5 notes, character, features + time sig
 *   Grade 5: echo 4-bar, sight-sing 6 notes, features + style/texture description
 *   Grade 6: two-part echo (upper), sight-sing, cadences, texture, structure
 *   Grade 7: two-part echo (lower), sight-sing w/ accompaniment, cadences +
 *            interrupted, chord/modulation ID, time sig incl. 6/8
 *   Grade 8: three-part echo (lowest), sight-sing, cadences + plagal,
 *            extended chord/modulation ID
 */
import helpers from "../helpers.js";
import listeningNotes from "./listening-notes.js";
import auralRhythmGenerators from "./generators/rhythm.js";
import auralPitchGenerators from "./generators/pitch.js";
import auralHarmonyGenerators from "./generators/harmony.js";
import auralFeaturesGenerators from "./generators/features.js";

const { QM } = helpers;
const { Q } = listeningNotes;
const { metreQuestion, g1PulseTapQuestion, g3PulseTapQuestion,
  g7TimeSigQuestion, simpleMetreQuestions, g7ClapBackQuestion, g0PulseClapQuestion,
  g0EchoClapQuestion } = auralRhythmGenerators;
const { g1SpotChangeQuestion, g1EchoMelodyQuestion, g2ChangeTypeQuestion, g3ChangeTypeQuestion,
  g2EchoMelodyQuestion, g3EchoMelodyQuestion, g4MemorySingQuestion, g5MemorySingQuestion,
  g4SightSingQuestion, g5SightSingQuestion, g6EchoTwoPartQuestion, g6SightSingQuestion,
  g7EchoTwoPartQuestion, g7SightSingQuestion, g8EchoThreePartQuestion, g8SightSingQuestion,
  g0EchoSingQuestion } = auralPitchGenerators;
const { g7ChordCadenceQuestion, g6CadenceQuestion, g7CadenceQuestion, g7ModulationQuestion,
  g8CadenceQuestion, g8ChordProgressionQuestion, g8ModulationQuestion } = auralHarmonyGenerators;
const { dynamicsQuestion, articulationQuestion, tempoQuestion, tonalityQuestion, styleQuestion,
  textureQuestion, characterQuestion, structureQuestion, describeFeaturesQuestion,
  g0FeatureQuestion } = auralFeaturesGenerators;

const tree = [
  {
    grade: 0,
    title: "Initial Grade",
    topics: [
      {
        id: "g0-aural-pulse",
        title: "Aural: clap the pulse",
        why: "A steady pulse is the grid every rhythm is measured against, and musicians stay together by sharing it. Clapping it shows you feel the beat, not just hear the notes.",
        exam: "You clap the steady pulse of a piece the examiner plays.",
        what: "<p>Find the <b>steady beat</b> you could march or walk to, join in as soon as you can, and keep every tap evenly spaced.</p>",
        questions: Q("aural-rhythm.pulse.perform.g0", "Clap a steady pulse", "aural-rhythm", "perform", 0, g0PulseClapQuestion),
        tags: ["aural"],
      },
      {
        id: "g0-aural-clap",
        title: "Aural: echo-clap rhythms",
        why: "Hearing a rhythm as a pattern of longer and shorter notes against the pulse, rather than as separate taps, is what makes it possible to remember and later to read.",
        exam: "The examiner plays two short two-bar rhythms in turn and you clap each one straight back.",
        what: "<p>This drill practises one phrase at a time. Listen to the pattern of <b>long and short</b> claps, then copy it exactly. Keep the same speed, and put a little weight on the first clap of the bar.</p>",
        questions: Q("aural-rhythm.echo.perform.g0", "Clap back a two-bar rhythm", "aural-rhythm", "perform", 0, g0EchoClapQuestion),
        tags: ["aural"],
      },
      {
        id: "g0-aural-sing",
        title: "Aural: echo singing",
        why: "Singing a phrase back is the most direct check that you heard and remembered its actual pitches, not just its general shape.",
        exam: "The examiner plays two very short phrases in turn and you sing each one back. The phrases move between the first and third notes of the scale.",
        what: "<p>Listen for whether the second note is <b>higher, lower, or the same</b> as the first, then sing it back on 'lah'. The phrases are one bar long and stay close to the starting note.</p>",
        questions: Q("aural-pitch.echo.perform.g0", "Sing back tonic-mediant phrases", "aural-pitch", "perform", 0, g0EchoSingQuestion),
        tags: ["aural"],
      },
      {
        id: "g0-aural-feature",
        title: "Aural: one feature",
        why: "Loud or quiet, smooth or detached: these are choices a performer makes about the same notes, so hearing them is hearing the performance, not just the tune.",
        exam: "The examiner asks one simple question about the music, usually whether it was loud or quiet, or smooth or detached.",
        what: "<p><b>Dynamics:</b> loud (forte) or quiet (piano). <b>Articulation:</b> smooth and joined (legato) or short and separated (staccato). Listen for the one feature that stands out.</p>",
        questions: Q("aural-features.identify.g0", "Identify one musical feature", "aural-features", "recognise", 0, g0FeatureQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 1,
    topics: [
      {
        id: "g1-aural-time",
        title: "Aural: pulse & time signature",
        why: "Listeners group beats by hearing which ones are stressed: a strong beat every two makes 2-time, every three makes 3-time. Clapping the pulse first gives you the beats to group.",
        exam: "The examiner plays a short piece and you clap the pulse, then say whether it is in 2 or 3 beats per bar.",
        what: "<p>Listen for the <b>strong beat</b> — the beat that sounds slightly heavier or more accented. Count how many beats pass before the next strong beat arrives. That count is the time signature's top number.</p><p class=\"muted\" style=\"font-size:.9em\">In 2/4 the pattern feels like a <em>march</em> (ONE two, ONE two). In 3/4 it feels like a <em>waltz</em> (ONE two three, ONE two three).</p>",
        questions: QM([
          Q("aural-rhythm.pulse.perform.g1", "Tap a steady pulse with downbeats", "aural-rhythm", "perform", 1, g1PulseTapQuestion),
          Q("aural-rhythm.metre.identify.g1", "Identify two and three time", "aural-rhythm", "recognise", 1, metreQuestion(1, [2, 3])),
        ], (rng) => rng.bool() ? 0 : 1),
        tags: ["aural"],
      },
      {
        id: "g1-aural-change",
        title: "Aural: spot the change",
        why: "Spotting a change means comparing what you hear with what you remember, which builds the melodic memory every later aural task relies on.",
        exam: "The examiner plays a two-bar phrase twice; the second time one note is different. You say whether the change was at the beginning or the end.",
        what: "<p>Listen to the whole phrase the first time, then compare the <b>opening</b> and <b>closing</b> groups of notes on the second playing. The change is always a single step (up or down).</p><p class=\"muted\" style=\"font-size:.9em\">Tip: hum along with the first phrase to lock it in memory, then compare as you listen to the repeat.</p>",
        questions: Q("aural-pitch.change-location.g1", "Locate a changed pitch", "aural-pitch", "recognise", 1, g1SpotChangeQuestion),
        tags: ["aural"],
      },
      {
        id: "g1-aural-features",
        title: "Aural: dynamics & articulation",
        why: "Dynamics and articulation are how a performer shapes the same notes, so listening for them trains you to hear how music is played, not only which notes are played.",
        exam: "The examiner asks two questions about a short piece: one on its dynamics (loud or quiet, or whether a change in loudness is sudden or gradual), then one on its articulation (smooth or detached).",
        what: "<p><b>Dynamics:</b> forte (f) = loud; piano (p) = quiet. A change can be <b>gradual</b>, building or fading over several notes (crescendo, diminuendo), or <b>sudden</b>, switching at once from one level to another.<br><b>Articulation:</b> legato = smooth and connected; staccato = short and detached.</p>",
        questions: QM([
          Q("aural-features.dynamics.g1", "Identify dynamics and dynamic change", "aural-features", "recognise", 1, dynamicsQuestion(1)),
          Q("aural-features.articulation.g1", "Identify articulation", "aural-features", "recognise", 1, articulationQuestion(1)),
        ], (rng) => rng.bool() ? 0 : 1),
        tags: ["aural"],
      },
      {
        id: "g1-aural-sing",
        title: "Aural: echo singing",
        why: "Short stepwise phrases are the easiest to hold in memory and to pitch, so they build the link between hearing a note and singing it.",
        exam: "The examiner plays three different short phrases in turn and you sing each one back straight after hearing it. The melodies are simple: two short bars in a major key, using only the first three notes of the scale.",
        what: "<p>Listen for each phrase's <b>shape</b> (going up? going down? a step or a skip?) and sing it back on a comfortable vowel like 'lah'. You can sing in any octave that suits your voice. There are three different phrases — sing each one straight back after you hear it.</p><p class=\"muted\" style=\"font-size:.9em\">Sing the whole phrase, then pause — the mic records your attempt and scores all the notes together once you stop.</p>",
        questions: Q("aural-pitch.echo.perform.g1", "Sing back Grade 1 phrases", "aural-pitch", "perform", 1, g1EchoMelodyQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 2,
    topics: [
      {
        id: "g2-aural-time",
        title: "Aural: pulse & time signature",
        why: "Telling 2-time from 3-time needs to be instant before more metres are added, because the same skill sits under every later rhythm question.",
        exam: "The same two-beat or three-beat recognition as Grade 1.",
        what: "<p>Keep listening for the <b>strong beat</b> and counting how many beats pass before it repeats. This should now feel quick and confident, since new tasks this grade — tempo changes and pitch/rhythm change spotting — need that spare attention.</p>",
        questions: QM([
          Q("aural-rhythm.pulse.perform.g2", "Tap a steady pulse with downbeats", "aural-rhythm", "perform", 2, g1PulseTapQuestion),
          Q("aural-rhythm.metre.identify.g2", "Identify two and three time", "aural-rhythm", "recognise", 2, metreQuestion(2, [2, 3])),
        ], (rng) => rng.bool() ? 0 : 1),
        tags: ["aural"],
      },
      {
        id: "g2-aural-change",
        title: "Aural: pitch or rhythm change?",
        why: "A melody is made of pitches and durations, so asking whether a change was to a note or to its length splits listening into those two separate questions.",
        exam: "Test C asks not just <em>where</em> the change was, but <em>what kind</em>: pitch (which note) or rhythm (how long).",
        what: "<p>Pitch change: a note moves higher or lower. Rhythm change: a note becomes shorter or longer. Listen twice before deciding — on the first listening just absorb the phrase; on the second, listen for <em>what specifically</em> is different.</p>",
        questions: Q("aural-pitch.change-type.g2", "Distinguish pitch and rhythm changes", "aural-pitch", "recognise", 2, g2ChangeTypeQuestion),
        tags: ["aural"],
      },
      {
        id: "g2-aural-tempo",
        title: "Aural: dynamics, articulation & tempo",
        why: "Tempo changes, such as slowing at the end of a phrase, are one of the ways performers mark the shape of a piece, so noticing them helps you follow where it is going.",
        exam: "Test D asks about two features: dynamics or articulation, then tempo. You should be able to hear loudness, smooth or detached playing, and whether the speed changes.",
        what: "<p><b>Dynamics:</b> loud or quiet, or changing suddenly or gradually. <b>Articulation:</b> smooth and joined, or short and detached. <b>Tempo:</b> steady, speeding up (accelerando), or slowing down (ritardando).</p>",
        questions: QM([
          Q("aural-features.dynamics.g2", "Identify dynamics and dynamic change", "aural-features", "recognise", 2, dynamicsQuestion(2)),
          Q("aural-features.articulation.g2", "Identify articulation", "aural-features", "recognise", 2, articulationQuestion(2)),
          Q("aural-features.tempo.g2", "Identify tempo and tempo change", "aural-features", "recognise", 2, tempoQuestion(2)),
        ], (rng) => rng.int(0, 2)),
        tags: ["aural"],
      },
      {
        id: "g2-aural-sing",
        title: "Aural: echo singing (to the dominant)",
        why: "Wider phrases ask you to hold more pitches against the tonic; the 5th of the scale is the next landmark above it after the 3rd.",
        exam: "Test B: the examiner plays three different phrases in turn, each in a major key and spanning up to the dominant (the 5th of the scale). Minor-key phrases wait until Grade 3.",
        what: "<p>Phrases now reach up to the 5th, so listen for how high each one climbs above its starting note. Sing back on any syllable ('lah', 'dah') in any comfortable octave, holding each note briefly before moving to the next.</p>",
        questions: Q("aural-pitch.echo.perform.g2", "Sing back Grade 2 phrases", "aural-pitch", "perform", 2, g2EchoMelodyQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 3,
    topics: [
      {
        id: "g3-aural-time",
        title: "Aural: 2, 3, or 4 beats per bar",
        why: "4-time is easy to mistake for 2-time because it is two groups of two: the difference is a weaker stress on beat 3 against the strong beat 1. 3-time has no such halfway point.",
        exam: "Grade 3 adds 4-time to the 2-time and 3-time from Grades 1-2.",
        what: "<p>In 4/4, there are two 'groups' of two within each bar: a strong-weak-strong-weak pattern. Compare: 2/4 = march (ONE two), 3/4 = waltz (ONE two three), 4/4 = strong stride (ONE two THREE four). Compound time (6/8) doesn't appear until much later.</p>",
        questions: QM([
          Q("aural-rhythm.pulse.perform.g3", "Tap a steady pulse with downbeats", "aural-rhythm", "perform", 3, g3PulseTapQuestion),
          Q("aural-rhythm.metre.identify.g3", "Identify two, three and four time", "aural-rhythm", "recognise", 3, metreQuestion(3, [2, 3, 4])),
        ], (rng) => rng.bool() ? 0 : 1),
        tags: ["aural"],
      },
      {
        id: "g3-aural-tonality",
        title: "Aural: major or minor?",
        why: "Major and minor tonic chords differ in one note, the 3rd above the tonic: four semitones in major, three in minor. Hearing that difference is the skill. Calling major bright and minor dark describes associations most listeners to Western music learn; the interval itself doesn't guarantee them.",
        exam: "Test D introduces tonality: you say whether a piece is in a major or a minor key.",
        what: "<p>The <b>3rd of the scale</b> is the giveaway: a major 3rd (4 semitones) sounds open and settled; a minor 3rd (3 semitones) sounds darker. Listen also for the 6th and 7th degrees — minor keys have lowered versions of these too.</p>",
        questions: Q("aural-features.tonality.g3", "Distinguish major and minor tonality", "aural-features", "recognise", 3, tonalityQuestion(3)),
        tags: ["aural"],
      },
      {
        id: "g3-aural-change",
        title: "Aural: spot the change in a longer phrase",
        why: "A longer phrase, possibly in minor, means holding more in memory before you compare, which is how memory for whole melodies rather than fragments is built.",
        exam: "Test C extends the change task to a phrase of up to four bars in a major or minor key. You identify and describe a changed pitch or rhythm.",
        what: "<p>Hold the first playing's shape and rhythm in memory, then compare the second playing in sections. Decide whether a note moved higher or lower, or whether a note became longer or shorter. In the practical task you may describe, sing, or clap the change.</p>",
        questions: Q("aural-pitch.change-type.g3", "Identify a change in a longer phrase", "aural-pitch", "recognise", 3, g3ChangeTypeQuestion),
        tags: ["aural"],
      },
      {
        id: "g3-aural-features",
        title: "Aural: musical features",
        why: "Each feature is a separate decision by the performer or composer; hearing them quickly lets you describe a piece in specific terms rather than general impressions.",
        exam: "Test D asks about dynamics (loud or quiet, or a sudden or gradual change), articulation or tempo, then about tonality.",
        what: "<p>Focus on one element at a time as you listen. On a first hearing you might catch dynamics and articulation; a second play can confirm tonality and tempo.</p>",
        questions: QM([
          Q("aural-features.tonality.g3", "Distinguish major and minor tonality", "aural-features", "recognise", 3, tonalityQuestion(3)),
          Q("aural-features.dynamics.g3", "Identify dynamics", "aural-features", "recognise", 3, dynamicsQuestion(3)),
          Q("aural-features.articulation.g3", "Identify articulation", "aural-features", "recognise", 3, articulationQuestion(3)),
          Q("aural-features.tempo.g3", "Identify tempo and tempo change", "aural-features", "recognise", 3, tempoQuestion(3)),
        ], (rng) => rng.int(0, 3)),
        tags: ["aural"],
      },
      {
        id: "g3-aural-sing",
        title: "Aural: echo singing (within octave)",
        why: "A phrase spanning an octave, in major or minor, asks you to keep the key in your ear while the melody moves around it.",
        exam: "Test B: three different phrases in turn, each within one octave, in major or minor, mostly by step with the occasional leap of up to a 5th.",
        what: "<p>Before singing, hum the first note internally. Stepwise phrases are easiest to echo — start on the first note and think through each step. If you miss a note, keep going rather than stopping.</p>",
        questions: Q("aural-pitch.echo.perform.g3", "Sing back Grade 3 phrases", "aural-pitch", "perform", 3, g3EchoMelodyQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 4,
    topics: [
      {
        id: "g4-aural-time",
        title: "Aural: time signature & rhythm",
        why: "You can only name a metre from a rhythm by noticing where the strong beats fall underneath it, so clapping the rhythm back and then naming the time keeps rhythm and beat separate in your ear.",
        exam: "Test C (part 2) asks you to clap back the rhythm, not just the pulse, and then identify the time. This drill grades your clap when a microphone is available, offers a notation match otherwise, and asks the metre as a separate question.",
        what: "<p>The <b>pulse</b> is the steady beat underlying the music. The <b>rhythm</b> is the actual pattern of long and short notes as written — a mix of note values, not just an even beat. Clap the rhythm, then count the beats between accented downbeats to name the metre.</p>",
        questions: simpleMetreQuestions(4),
        tags: ["aural"],
      },
      {
        id: "g4-aural-character",
        title: "Aural: describe the character",
        why: "A piece's character is not a mood pulled from nowhere: it comes from features you can hear, such as tempo, metre, articulation and dynamics. Naming those features is how you justify a word like 'march-like'.",
        exam: "Test C (part 1) asks you to describe a piece's character: march-like, playful, songful, solemn.",
        what: "<p>Listen for four things at once: <b>tempo</b> (fast or slow), <b>articulation</b> (smooth or detached), <b>register</b> (high or low) and <b>mode</b> (major or minor). A march is moderate, firm and major; something playful is fast, light and high; a songful passage flows smoothly; a solemn one is slow, low and minor. Describe the whole effect, not just one feature.</p>",
        questions: Q("aural-features.character.g4", "Describe musical character", "aural-features", "describe", 4, characterQuestion(4)),
        tags: ["aural"],
      },
      {
        id: "g4-aural-features",
        title: "Aural: musical features",
        why: "Single features such as tonality, dynamics, tempo and articulation are the evidence a character description is built from.",
        exam: "Test C (part 1) also asks single-feature questions on tonality, dynamics, tempo and articulation.",
        what: "<p>Practise naming each feature quickly and on its own: major or minor, loud or quiet, getting faster or slower, smooth or detached. Reliable recognition of each one is what lets you describe the combined character with confidence.</p>",
        questions: QM([
          Q("aural-features.articulation.g4", "Identify articulation", "aural-features", "recognise", 4, articulationQuestion(4)),
          Q("aural-features.dynamics.g4", "Identify dynamics", "aural-features", "recognise", 4, dynamicsQuestion(4)),
          Q("aural-features.tempo.g4", "Identify tempo and tempo change", "aural-features", "recognise", 4, tempoQuestion(4)),
          Q("aural-features.tonality.g4", "Identify tonality", "aural-features", "recognise", 4, tonalityQuestion(4)),
        ], (rng) => rng.int(0, 3)),
        tags: ["aural"],
      },
      {
        id: "g4-aural-sight-sing",
        title: "Aural: sight-sing a phrase",
        why: "Sight-singing links notation to sound: you hold the tonic in your ear and judge each written note by its step or skip from the last, the same skill as hearing music in your head as you read it.",
        exam: "Test B is the first sight-singing task: you sing a 5-note phrase from a printed score in C, F or G major. The range is within a 3rd of the tonic, with steps and small skips only.",
        what: "<p>Only the tonic is played for you. Look at each note's position on the staff relative to the tonic line, plan the direction (up or down) and size (step or skip) of each move, then sing all 5 notes in sequence.</p>",
        questions: Q("aural-pitch.sight-sing.perform.g4", "Sight-sing a five-note phrase", "aural-pitch", "perform", 4, g4SightSingQuestion),
        tags: ["aural"],
      },
      {
        id: "g4-aural-memory",
        title: "Aural: sing or play from memory",
        why: "A melody is easier to remember as patterns, such as scale runs, chord outlines and repeated rhythms, than note by note; singing or playing one back after two hearings practises exactly that.",
        exam: "Test A: a melody spanning up to an octave (major or minor, up to 3 sharps or flats) is played twice, and you sing it back or play it on the piano with no printed score. If you play, the examiner names the key and the first note.",
        what: "<p>Nothing is written down - the two hearings are all you get. During the gap, keep the tonic and the melody's overall shape (where it rose and fell) fixed in your head, then reproduce it, singing or on the piano.</p>",
        mayPlay: true,
        questions: Q("aural-pitch.memory.perform.g4", "Sing or play a melody from memory", "aural-pitch", "perform", 4, g4MemorySingQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 5,
    topics: [
      {
        id: "g5-aural-time",
        title: "Aural: time signature & rhythm",
        why: "Hearing where the strong beats fall under a rhythm is the basis of all metre recognition, so the task repeats until it is automatic.",
        exam: "Grade 5 repeats the Grade 4 clap-the-rhythm and time-signature task.",
        what: "<p>Same task as Grade 4: identify whether an extract is in 2, 3, or 4 time by ear. Aim for near-instant recognition so it doesn't cost you thinking time elsewhere in the test.</p>",
        questions: simpleMetreQuestions(5),
        tags: ["aural"],
      },
      {
        id: "g5-aural-style",
        title: "Aural: style and period",
        why: "A style judgement rests on features you can hear: an ornamented sequence, an Alberti bass, a chromatic melody with rubato, a whole-tone scale. Those devices are the evidence for any claim about period, and a passage invented to show one cannot honestly be given a period, so only real music is.",
        history: "The Alberti bass, a broken-chord accompaniment pattern, is named after the Italian composer Domenico Alberti, who used it often in his keyboard sonatas.",
        exam: "Test C asks about style and period. Composed passages train the devices behind the judgement; excerpts of real music practise naming the period.",
        what: "<p>At first each passage is composed to show one device, and you choose the <b>description</b> that matches what you hear. Learn the sound of these devices: the ornamentation and sequences common in <b>Baroque</b> writing, the Alberti-bass accompaniment of the <b>Classical</b> era, the chromatic rubato of the <b>Romantic</b> period, the whole-tone colour of the early <b>twentieth century</b>. Later questions play short excerpts of real music and ask which period it comes from; the explanation names the composer and piece.</p>",
        questions: Q("aural-features.style-devices.g5", "Describe style-related musical devices", "aural-features", "describe", 5, styleQuestion(5)),
        tags: ["aural"],
      },
      {
        id: "g5-aural-features",
        title: "Aural: features & tonality",
        why: "Each feature is heard on its own terms, so practising them together builds the habit of listening for several things at once.",
        exam: "All the listening-feature questions from earlier grades continue: dynamics, articulation, tempo and tonality. The examiner chooses two.",
        what: "<p>By Grade 5 you should be able to answer feature questions quickly and confidently, leaving more mental energy for the new style/period question and the sight-singing task.</p>",
        questions: QM([
          Q("aural-features.character.g5", "Describe musical character", "aural-features", "describe", 5, characterQuestion(5)),
          Q("aural-features.tonality.g5", "Identify tonality", "aural-features", "recognise", 5, tonalityQuestion(5)),
          Q("aural-features.dynamics.g5", "Identify dynamics", "aural-features", "recognise", 5, dynamicsQuestion(5)),
          Q("aural-features.articulation.g5", "Identify articulation", "aural-features", "recognise", 5, articulationQuestion(5)),
          Q("aural-features.tempo.g5", "Identify tempo and tempo change", "aural-features", "recognise", 5, tempoQuestion(5)),
        ], (rng) => rng.int(0, 4)),
        tags: ["aural"],
      },
      {
        id: "g5-aural-sight-sing",
        title: "Aural: sight-sing (wider range)",
        why: "A leap up from the dominant below to the tonic practises finding the key note from beneath, the move a melody makes when it begins on the dominant under the tonic.",
        exam: "Test B extends sight-singing to 6 notes, within a 5th above and a 4th below the tonic. It moves by steps and 3rds, and the one larger leap is a rising 4th from the dominant below up to the tonic.",
        what: "<p>Scan the staff for a leap before you start — if there is one, it's a rising 4th from the dominant below to the tonic (same interval as the start of 'Here Comes the Bride'), the hardest interval to hit accurately. Everything else is a step or a 3rd.</p>",
        questions: Q("aural-pitch.sight-sing.perform.g5", "Sight-sing a wider phrase", "aural-pitch", "perform", 5, g5SightSingQuestion),
        tags: ["aural"],
      },
      {
        id: "g5-aural-memory",
        title: "Aural: sing or play from memory",
        why: "Remembering a melody as patterns (scale steps, arpeggios, repeated rhythms) rather than note by note is what makes longer melodies possible to reproduce.",
        exam: "Test A repeats the Grade 4 memory task: a melody up to an octave (major or minor, up to 3 sharps or flats) played twice, then sung or played back from memory.",
        what: "<p>Same skill as Grade 4, and worth drilling until it is automatic - fix the tonic and shape in your head during the gap between the two hearings, then sing or play it straight back.</p>",
        mayPlay: true,
        questions: Q("aural-pitch.memory.perform.g5", "Sing or play a Grade 5 melody from memory", "aural-pitch", "perform", 5, g5MemorySingQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 6,
    topics: [
      {
        id: "g6-aural-time",
        title: "Aural: time signature & rhythm",
        why: "The rhythm is what is played; the metre is the pattern of stresses underneath it. Clapping one and naming the other keeps the two apart in your ear.",
        exam: "Grade 6 repeats the clap-the-rhythm and time-signature task from Grades 4-5: still 2, 3 or 4 time, with compound time (6/8) still a grade away.",
        what: "<p>Same task as before: identify 2, 3, or 4 time by ear. This should now be close to instant.</p>",
        questions: simpleMetreQuestions(6),
        tags: ["aural"],
      },
      {
        id: "g6-aural-cadence",
        title: "Aural: cadences (perfect or imperfect)",
        why: "In tonal music a perfect cadence (V-I) sounds closed largely because of two movements: the leading note in V rises a semitone to the tonic, and the bass moves from the dominant to the key note. An imperfect cadence stops on V with the leading note unresolved, so it sounds open, like a comma rather than a full stop.",
        history: "<i>Cadence</i> comes from Latin <i>cadere</i>, 'to fall'.",
        exam: "From Grade 6 you identify cadences at the end of a phrase. Grade 6 covers perfect and imperfect.",
        what: "<p>A <b>perfect cadence</b> (V-I) sounds final and settled — a full stop. An <b>imperfect cadence</b> (ending on V) sounds unfinished — a comma, not a full stop. Play both several times in a row until the difference in finality is obvious.</p>",
        questions: Q("aural-harmony.cadence.identify.g6", "Identify perfect and imperfect cadences", "aural-harmony", "recognise", 6, g6CadenceQuestion),
        tags: ["aural"],
      },
      {
        id: "g6-aural-features",
        title: "Aural: texture & musical features",
        why: "Texture describes how many independent things are happening at once, separately from which notes they are: a single line, a melody with accompaniment, or independent lines.",
        history: "The textbook terms are Greek: <i>monophony</i> means 'one sound', <i>homophony</i> 'same sound' (parts moving together) and <i>polyphony</i> 'many sounds'.",
        exam: "Grade 6 adds a texture question alongside the dynamics, articulation, tempo, tonality and style questions from earlier grades.",
        what: "<p><b>Texture</b> is about how many independent musical things are happening at once, not which notes are played. Listen for whether you can follow more than one moving line, or whether there's a tune sitting over a static accompaniment.</p>",
        questions: QM([
          Q("aural-features.texture.g6", "Identify musical texture", "aural-features", "recognise", 6, textureQuestion(6)),
          Q("aural-features.character.g6", "Describe musical character", "aural-features", "describe", 6, characterQuestion(6)),
          Q("aural-features.tonality.g6", "Identify tonality", "aural-features", "recognise", 6, tonalityQuestion(6)),
          Q("aural-features.dynamics.g6", "Identify dynamics", "aural-features", "recognise", 6, dynamicsQuestion(6)),
          Q("aural-features.articulation.g6", "Identify articulation", "aural-features", "recognise", 6, articulationQuestion(6)),
          Q("aural-features.tempo.g6", "Identify tempo", "aural-features", "recognise", 6, tempoQuestion(6)),
          Q("aural-features.style-devices.g6", "Describe style-related devices", "aural-features", "describe", 6, styleQuestion(6)),
        ], (rng) => rng.int(0, 6)),
        tags: ["aural"],
      },
      {
        id: "g6-aural-structure",
        title: "Aural: musical structure",
        why: "Music has no words to tell you where you are, so it uses repetition and contrast: when the opening comes back you know a section has returned. Recognising returns is how you hear form.",
        exam: "From Grade 6 the features question can ask about structure: how a piece is built from repeated and contrasting phrases.",
        what: "<p>Label each phrase as you hear it: call the first one A, and a clearly different one B. Then track the order. <b>AB</b> (binary) is two different phrases with no return; <b>ABA</b> (ternary) brings the opening back after a contrasting middle; <b>AABA</b> (song form) states the opening twice, then a contrasting bridge, then the opening once more. The key question is always: did the opening come back?</p>",
        questions: Q("aural-features.structure.g6", "Identify musical structure", "aural-features", "recognise", 6, structureQuestion(6)),
        tags: ["aural"],
      },
      {
        id: "g6-aural-sing-echo-two-part",
        title: "Aural: echo the upper line",
        why: "Picking one line out of two trains you to separate simultaneous sounds into streams, which is how you follow a part in any ensemble. The upper line is the easier start: studies of brain responses find that listeners encode the higher of two simultaneous voices more strongly.",
        exam: "From Grade 6 the memory task uses two parts: two lines play together and you sing or play back one of them. Grade 6 asks for the upper line.",
        what: "<p>Two lines will sound at once. Focus your ear on the <b>top</b> line as it plays — it's usually easier to track since it's the highest, most prominent sound — then sing or play back just that line, ignoring the other.</p>",
        mayPlay: true,
        questions: Q("aural-pitch.echo-upper.perform.g6", "Sing or play back the upper line", "aural-pitch", "perform", 6, g6EchoTwoPartQuestion),
        tags: ["aural"],
      },
      {
        id: "g6-aural-sight-sing",
        title: "Aural: sight-sing (octave range)",
        why: "Singing over an accompaniment means holding your pitch against other sounds and using the harmony as a reference, which is how most singing actually happens.",
        exam: "Grade 6 sight-singing is a melody in time, spanning no more than an octave in a major or minor key with up to 3 sharps or flats, with an accompaniment underneath. You hear the key chord and first note, then a two-bar count-in. You may choose treble or bass clef.",
        what: "<p>Choose the clef you read most confidently. Look through the whole phrase before you start, find its highest and lowest notes, notice its larger intervals, and tap the rhythm against the pulse. The line does not have to begin or end on the tonic. In the exam, keep it steady against the accompaniment.</p>",
        questions: Q("aural-pitch.sight-sing.perform.g6", "Sight-sing with accompaniment", "aural-pitch", "perform", 6, g6SightSingQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 7,
    topics: [
      {
        id: "g7-aural-time",
        title: "Aural: time signature (inc. 6/8)",
        why: "6/8 has two beats in a bar, like 2/4, but each beat divides into three. Hearing that triple division under the beat is what tells compound time from simple.",
        exam: "Grade 7 adds compound time (6/8) to the time-signature options for the first time.",
        what: "<p>6/8 has two main beats, each divided into three quavers — a lilting, swinging feel, quite different from the even subdivision of 2/4 or 4/4. Count two slow beats, not six fast ones.</p>",
        questions: QM([
          Q("aural-rhythm.clap-metre.perform.g7", "Clap back rhythm in simple or compound metre", "aural-rhythm", "perform", 7, g7ClapBackQuestion),
          Q("aural-rhythm.metre-six-eight.g7", "Distinguish simple metre and 6/8", "aural-rhythm", "recognise", 7, g7TimeSigQuestion),
        ], (rng) => rng.bool() ? 0 : 1),
        tags: ["aural"],
      },
      {
        id: "g7-aural-cadence",
        title: "Aural: cadences (+ interrupted)",
        why: "In an interrupted cadence V leads the ear to expect I, but vi follows. vi shares two notes with I, the tonic and the 3rd, so it sounds related but not final.",
        history: "The same cadence is also called a deceptive cadence.",
        exam: "Grade 7 adds the interrupted cadence (V-vi) to perfect and imperfect.",
        what: "<p>An <b>interrupted cadence</b> sets up the same expectation as a perfect cadence (a V chord about to resolve) but then resolves to <b>vi</b> instead of I — a swerve rather than the expected landing.</p>",
        questions: Q("aural-harmony.cadence.identify.g7", "Identify Grade 7 cadences", "aural-harmony", "recognise", 7, g7CadenceQuestion),
        tags: ["aural"],
      },
      {
        id: "g7-aural-chords",
        title: "Aural: name the cadence chords",
        why: "The bass line is the most reliable way in: with root-position chords it gives you each chord's root, and its movement shows the progression.",
        exam: "Grade 7 plays a cadence and asks you to name its two chords, chosen from tonic, subdominant, dominant, dominant 7th and submediant, all in root position.",
        what: "<p>Answer with Roman numerals (V-I), technical names (dominant to tonic), or letter-name chords — the exam accepts all three. Hear the bass move first (it carries the root of each chord), then check the quality above it.</p>",
        questions: Q("aural-harmony.cadence-chords.g7", "Name the two cadence chords", "aural-harmony", "recognise", 7, g7ChordCadenceQuestion),
        tags: ["aural"],
      },
      {
        id: "g7-aural-modulation",
        title: "Aural: spot the modulation",
        why: "A modulation is heard through the note that changes: moving to the dominant raises the old key's 4th, to the subdominant lowers its 7th, and to the relative minor brings in a raised 5th (the new leading note). Each of those keys differs from home by a single note, which is why they are the usual destinations.",
        exam: "Grade 7 introduces modulation: you say whether a passage moves to the dominant, the subdominant or the relative minor.",
        what: "<p>Listen for the note that doesn't belong to the original key — that accidental is the signpost that a new key has arrived. Moving to the dominant sharpens a note; moving to the subdominant flattens one; moving to the relative minor keeps the same key signature but shifts the tonal centre.</p>",
        questions: Q("aural-harmony.modulation.g7", "Identify a modulation destination", "aural-harmony", "recognise", 7, g7ModulationQuestion),
        tags: ["aural"],
      },
      {
        id: "g7-aural-sing-echo-two-part",
        title: "Aural: echo the lower line",
        why: "The lower of two lines is harder to pick out: studies of brain responses find that listeners, infants and trained musicians included, encode the higher of two simultaneous voices more strongly. Singing the lower line trains your attention against that bias.",
        exam: "Grade 7 mirrors Grade 6: two lines play together and you sing or play back the lower one.",
        what: "<p>Deliberately shift your attention to the <b>bottom</b> line as the two parts play. It helps to hum the bass line's shape internally the moment you hear it, before it fades from memory.</p>",
        mayPlay: true,
        questions: Q("aural-pitch.echo-lower.perform.g7", "Sing or play back the lower line", "aural-pitch", "perform", 7, g7EchoTwoPartQuestion),
        tags: ["aural"],
      },
      {
        id: "g7-aural-features",
        title: "Aural: texture, structure & style",
        why: "Texture and structure are different questions: how many lines sound at once, and how the sections are arranged over time.",
        exam: "Grade 7 keeps the full pool of feature questions (texture, tonality, dynamics, articulation, tempo and style/period), with texture and structure asked as separate options.",
        what: "<p>By this grade you should recognise all these features quickly enough to spend your remaining attention on the harder cadence, chord, and modulation tasks above.</p>",
        questions: QM([
          Q("aural-features.texture.g7", "Identify musical texture", "aural-features", "recognise", 7, textureQuestion(7)),
          Q("aural-features.structure.g7", "Identify musical structure", "aural-features", "recognise", 7, structureQuestion(7)),
          Q("aural-features.character.g7", "Describe musical character", "aural-features", "describe", 7, characterQuestion(7)),
          Q("aural-features.tonality.g7", "Identify tonality", "aural-features", "recognise", 7, tonalityQuestion(7)),
          Q("aural-features.dynamics.g7", "Identify dynamics", "aural-features", "recognise", 7, dynamicsQuestion(7)),
          Q("aural-features.articulation.g7", "Identify articulation", "aural-features", "recognise", 7, articulationQuestion(7)),
          Q("aural-features.tempo.g7", "Identify tempo", "aural-features", "recognise", 7, tempoQuestion(7)),
          Q("aural-features.style-devices.g7", "Describe style-related devices", "aural-features", "describe", 7, styleQuestion(7)),
        ], (rng) => rng.int(0, 7)),
        tags: ["aural"],
      },
      {
        id: "g7-aural-sight-sing",
        title: "Aural: sight-sing the upper part",
        why: "Singing one line while another plays means holding your own pitch against a different part, which is what singing in any ensemble requires.",
        exam: "Grade 7 sight-singing is two-part: you sing the upper line from a printed score, in time, while the lower line plays, in a major or minor key with up to 4 sharps or flats. You may choose treble or bass clef.",
        what: "<p>Choose the clef you read most confidently. The lower part moving independently underneath is the real challenge. Commit to your own line mentally before the lower part starts.</p>",
        questions: Q("aural-pitch.sight-sing-upper.perform.g7", "Sight-sing the upper part", "aural-pitch", "perform", 7, g7SightSingQuestion),
        tags: ["aural"],
      },
    ],
  },
  {
    grade: 8,
    topics: [
      {
        id: "g8-aural-features",
        title: "Aural: describe the features",
        why: "At this level a description is about how the music is built and what kind of music it is, not only how it is played: its texture, its structure, its character and when it was written.",
        exam: "Test D is open-ended: after hearing a piece you describe its notable features in your own words, such as its texture, structure, character, or style and period. The examiner prompts with questions only if needed.",
        what: "<p>Start with the big picture. <b>Texture:</b> one line, a tune with chords, or independent lines? <b>Structure:</b> do sections repeat or return? <b>Character:</b> what single word sums up the mood? <b>Style and period:</b> which devices point to an era? Then add anything else that stands out, such as dynamics, tempo or key. Each piece here answers at least two of the first four; comment on at least three features.</p>",
        questions: Q("aural-features.describe-multiple.g8", "Describe several musical features", "aural-features", "describe", 8, describeFeaturesQuestion(8)),
        tags: ["aural"],
      },
      {
        id: "g8-aural-cadence",
        title: "Aural: cadences (+ plagal, with inversions)",
        why: "A plagal cadence (IV-I) reaches the tonic without a leading note, so it closes more gently than a perfect cadence. Inverted chords soften any cadence, because the bass no longer moves from root to root.",
        history: "It is nicknamed the 'Amen' cadence from its use for the Amen at the end of hymns.",
        exam: "Grade 8 adds the plagal cadence (IV-I) to perfect, imperfect and interrupted. The cadence chords may now be inverted.",
        what: "<p>A <b>plagal cadence</b> also lands on the tonic like a perfect cadence, but arrives from IV rather than V, giving a softer, more devotional close (think of the 'Amen' at the end of a hymn) rather than the strong pull of V-I. A cadence keeps its identity — perfect, imperfect, interrupted or plagal — however its chords are voiced: what matters is which chord roots move, not which note sits in the bass.</p>",
        questions: Q("aural-harmony.cadence.identify.g8", "Identify Grade 8 cadences and inversions", "aural-harmony", "recognise", 8, g8CadenceQuestion),
        tags: ["aural"],
      },
      {
        id: "g8-aural-chords",
        title: "Aural: name the cadential chords & positions",
        why: "Adding the chord before the cadence trains you to hear harmony as a progression, and naming inversions means hearing which note is in the bass, not just which chord it is.",
        exam: "Grade 8 plays a three-chord cadential progression (an approach chord plus the two cadence chords) and asks you to name all three, including whether each is in root position or an inversion.",
        what: "<p>The chord vocabulary is I (root position, first or second inversion), ii (root position or first inversion), IV, V7 and vi (root position only), and V (root position, first or second inversion). Answer with Roman numerals plus a position letter (e.g. Vb), technical names plus position (e.g. dominant, first inversion), or letter-name chords plus position - all are accepted. Hear the bass note of each chord: root position when it's the chord's root, first inversion when it's the 3rd, second inversion when it's the 5th.</p>",
        questions: Q("aural-harmony.cadential-progression.g8", "Name cadential chords and positions", "aural-harmony", "recognise", 8, g8ChordProgressionQuestion),
        tags: ["aural"],
      },
      {
        id: "g8-aural-modulation",
        title: "Aural: spot the modulation",
        why: "From a minor key the relative major is the closest move: it uses the same notes as the natural minor. The minor dominant and subdominant keys each differ from it by one note.",
        exam: "Grade 8 presents two passages, one starting in a major key and one in a minor key. From minor, expect the relative major, the dominant or the subdominant.",
        what: "<p>For a major-key start, find the accidental that doesn't belong and let it name the new key. For a minor-key start, listen for the brightening onto the relative major, the sharpened 4th that leads to the dominant, or the tonic chord turning major to lead into the subdominant.</p>",
        questions: Q("aural-harmony.modulation.g8", "Identify major- and minor-key modulations", "aural-harmony", "recognise", 8, g8ModulationQuestion),
        tags: ["aural"],
      },
      {
        id: "g8-aural-sing-echo-three-part",
        title: "Aural: echo the lowest line",
        why: "With three parts the lowest line competes with two higher voices, which listeners encode more strongly, so singing it back trains attention where it is hardest to direct.",
        exam: "Grade 8 adds a third line: three parts play together and you sing or play back only the lowest.",
        what: "<p>With three lines sounding at once, deliberately listen \"underneath\" the texture rather than following the top line, which will otherwise dominate your attention. Anchor on the bass line's rhythm as much as its pitch.</p>",
        mayPlay: true,
        questions: Q("aural-pitch.echo-lowest.perform.g8", "Sing or play back the lowest of three lines", "aural-pitch", "perform", 8, g8EchoThreePartQuestion),
        tags: ["aural"],
      },
      {
        id: "g8-aural-sight-sing",
        title: "Aural: sight-sing the lower part",
        why: "Singing the lower part under a moving upper part means holding your line against the voice listeners hear most easily.",
        exam: "Grade 8 mirrors Grade 7 but you sing the lower part while the upper part plays above, in a major or minor key with up to 4 sharps or flats. You may choose treble or bass clef.",
        what: "<p>Choose the clef you read most confidently. Trust the printed lower line rather than drifting towards the higher part, which naturally draws attention while it plays above you.</p>",
        questions: Q("aural-pitch.sight-sing-lower.perform.g8", "Sight-sing the lower part", "aural-pitch", "perform", 8, g8SightSingQuestion),
        tags: ["aural"],
      },
    ],
  },
];

// A topic marked `mayPlay` is a test the exam lets a pianist play back on
// the piano instead of singing (test A from Grade 4). Its questions carry
// that in micTask.mayPlay, which the answer mode reads.
function allowPlaying(q) {
  if (q && q.micTask) q.micTask.mayPlay = true;
  return q;
}

function playable(questions) {
  const wrapped = (rng) => allowPlaying(questions(rng));
  wrapped.objectives = questions.objectives;
  wrapped.forObjective = (objectiveId, rng) => allowPlaying(questions.forObjective(objectiveId, rng));
  return wrapped;
}

const auralGrades = tree.map(function (ag) {
  const topics = ag.topics.map((t) => (t.mayPlay ? Object.assign({}, t, { questions: playable(t.questions) }) : t));
  return { grade: ag.grade, title: ag.title || ("Grade " + ag.grade), topics };
});

const api = { auralGrades, allowPlaying };

export default api;
