/* content/micro-lessons.js - one short teaching point per written skill.
 *
 * LESSONS maps a topic id to { objective id: { point, example } }: `point`
 * (HTML, kept short by core/validate.js) is the rule or method that answers
 * the objective's questions, and `example` a lesson example
 * (content/lesson-examples.js) that shows it, or null where a stave would add
 * nothing.
 *
 * Default export: the module's API object.
 *   LESSONS
 */
import N from "../notation.js";
import shorthand from "./example-shorthand.js";
import lessonExamples from "./lesson-examples.js";

const { EXAMPLES } = lessonExamples;
const { line, above, treble, inKey, named, example } = shorthand;

const LEDGER_LINES_ABOVE = example("F on the top line, then the four ledger lines above it.", named("treble", line("F5 A5 C6 E6 G6")));

// topic id -> objective id -> [point, example]: an index into the topic's own
// examples, an example written here, or nothing.
const BY_TOPIC = {
  "g1-notes": {
    "notation.note.construct": ["Start from a line you know: the treble clef curls round <b>G</b>, and the bass clef's dots sit either side of <b>F</b>. Then move one letter for each line or space.", 0],
    "notation.note.read": ["Find the clef's own note first: <b>G</b> on the treble clef's second line up, <b>F</b> on the bass clef's fourth. Count from it, one letter for each line or space.", 0],
    "notation.accidentals.read": ["A sharp, flat or natural lasts until the next bar line, for every later note on that same line or space. The bar line cancels it.", 2],
    "notation.accidentals.construct": ["The sign goes just before the notehead, on the same line or space. A <b>sharp</b> raises the note a semitone, a <b>flat</b> lowers it, and a <b>natural</b> cancels either one.", 2],
  },
  "g1-rhythm": {
    "rhythm.note-values.g1": ["Each value is half the one before: semibreve, minim, crotchet, quaver, semiquaver. Going down one step doubles how many fit; going down two steps multiplies by four.", 0],
    "intervals.tone-semitone": ["A <b>semitone</b> is the very next key on the piano, black or white. A <b>tone</b> is two semitones. E to F and B to C have no black key between them.", 2],
  },
  "g1-keys": {
    "keys.signature.g1": ["Learn four: <b>C major</b> has none, <b>G major</b> has F♯, <b>D major</b> has F♯ and C♯, and <b>F major</b> has B♭.", 1],
    "intervals.number.g1": ["Count the letter names, with the lower note as <b>1</b>. D up to G is D-E-F-G, so it is a 4th.", EXAMPLES["g2-intervals"][0]],
    "keys.degree-number.g1": ["Call the key note <b>1</b> and count up the scale, one number for each letter, until you reach the note.", 0],
    "keys.scale.construct.major.g1": ["Going up, a major scale steps <b>tone, tone, semitone, tone, tone, tone, semitone</b>. The semitones fall between degrees 3-4 and 7-8. Coming down has the same notes in reverse.", 2],
    "intervals.number.construct.g1": ["Count the key note as <b>1</b> and go up one letter at a time to the number asked for. Then give that note its sharp or flat from the key.", EXAMPLES["g2-intervals"][0]],
    "keys.scale.check.g1": ["Test each step in turn. A major scale has its semitones only between degrees 3-4 and 7-8, and every letter from key note to key note is used once.", 2],
  },
  "g1-time": {
    "rhythm.time-signature.simple.g1": ["The <b>top</b> number says how many beats are in a bar. The <b>bottom</b> number says what kind: 4 means crotchets.", 0],
    "rhythm.bar-completion.g1": ["Add up what is written, in crotchet beats, and take it from the top number. What is left is the length of the missing note or rest.", 0],
    "rhythm.bar-completion.construct.g1": ["Work out how many beats are still empty, then fill them with any values that add up to exactly that. Finish one beat before starting the next.", 0],
    "rhythm.barlines.g1": ["Count the notes in beats. Each time you reach the top number, draw a bar line and start again from 1.", 0],
    "rhythm.beaming.g1": ["A beam shows the beat. Join the quavers and semiquavers that share one crotchet beat, and start a new beam when the next beat starts.",
      example("Each crotchet beat has its own beam.",
        treble(above(line("G4:8 A4:8 B4:16 A4:16 G4:8 B4:q"), [1, null, 2, null, null, 3]), { timeSignature: "3/4", beams: [[0, 1], [2, 4]] }))],
  },
  "g1-whole-bar-rest": {
    "rhythm.whole-bar-rest.g1": ["A <b>semibreve rest</b> alone in a bar means the whole bar is silent, however many beats the bar has.", 0],
    "rhythm.whole-bar-rest.construct.g1": ["For a silent bar, always write a <b>semibreve rest</b>, even in 2/4 or 3/4 where the bar is shorter than a semibreve.", 0],
  },
  "g1-triad": {
    "harmony.tonic-triad.construct.g1": ["Take the 1st, 3rd and 5th notes of the scale and stack them: all three on lines, or all three in spaces. Then add any sharp or flat the key needs.", 0],
    "harmony.tonic-triad.identify.g1": ["Start on the key note and take every other note of its scale: <b>1, 3, 5</b>. Remember the key signature's sharps or flats.", 0],
  },
  "g1-terms": {
    "terminology.terms.g1": ["Sort each word first: does it set a <b>speed</b> (<i>adagio, allegro</i>), <b>change</b> the speed (<i>rit., accel.</i>), set how <b>loud</b> it is, or say how to <b>touch</b> the notes?"],
    "terminology.signs.g1": ["Look at where the sign sits. A dot above or below a note is <b>staccato</b>; a wedge > is an <b>accent</b>. A curve between two notes of the same pitch is a <b>tie</b>; over different pitches it is a <b>slur</b>.", EXAMPLES["g1-melody"][0]],
  },
  "g1-melody": {
    "analysis.extract.g1": ["Before answering, check the <b>clef</b>, the <b>key signature</b> and the <b>time signature</b>. For a question about one bar, count bars from the start.", 0],
  },

  "g2-keys": {
    "keys.signature.major.g2": ["Three new major keys: <b>A</b> has three sharps, <b>B♭</b> two flats and <b>E♭</b> three flats. With two or more flats, the second-to-last flat names the key.", 0],
    "keys.signature.minor.g2": ["A minor key borrows the signature of the major key a <b>minor 3rd above</b>: A minor has none like C, E minor one sharp like G, D minor one flat like F.", 1],
    "keys.relative.g2": ["Relative keys share a key signature. From the major, go to the <b>6th</b> note of its scale; from the minor, go to the <b>3rd</b>.", 1],
    "keys.degree-number.g2": ["Count up from the key note as <b>1</b>, in minor keys as well as major. The clef and octave make no difference.", 0],
    "keys.scale.construct.harmonic-minor.g2": ["Start with the notes of the key signature, then <b>raise the 7th</b> by a semitone. It stays raised going up and coming down.", 1],
    "keys.scale.check.g2": ["Write the key signature's sharps or flats beside the scale first. A harmonic minor scale also raises the 7th, going up and coming down. Then compare note by note.", 0],
  },
  "g2-time": {
    "rhythm.time-signature.simple.g2": ["The bottom number names the beat: <b>2</b> is a minim, <b>4</b> a crotchet, <b>8</b> a quaver. The top number still counts the beats.", 0],
    "rhythm.tuplet.triplet": ["A <b>triplet</b> is three equal notes in the time of two. Three triplet quavers last as long as two ordinary quavers: one crotchet.", 1],
    "rhythm.barlines.g2": ["Read the bottom number first, then count in that beat: minims when it is 2, quavers when it is 8. Draw a bar line each time the bar is full.", 0],
    "rhythm.tuplet.construct.triplet": ["Look for a beat that holds three equal notes where two would fit. Mark those three with a <b>3</b>.", 1],
  },
  "g2-intervals": {
    "intervals.number.g2": ["Count letter names, starting with the lower note as <b>1</b>. Ignore sharps and flats: they never change the number.", 0],
    "intervals.number.construct.g2": ["Count up from the key note to the number asked for, then use the key's own sharp or flat. In a minor key the 7th is raised.", 0],
  },
  "g2-rhythm": {
    "rhythm.note-values.g2": ["A dot adds half the value again, so a dotted note or rest holds <b>three</b> of the next value down.", 0],
  },
  "g2-ledger-lines": {
    "notation.ledger-lines.read.g2": ["Carry on from the edge of the staff, one letter for each line or space. The ledger lines below the treble staff are <b>C, A</b>; above it <b>A, C</b>. Above the bass staff they are <b>C, E</b>; below it <b>E, C</b>.", 0],
    "notation.ledger-lines.construct.g2": ["Step away from the staff one letter at a time, counting both the ledger lines and the spaces between them.", 1],
  },
  "g2-same-pitch": {
    "notation.rewrite.same-pitch.g2": ["Use <b>middle C</b> as the hinge: one ledger line below the treble staff, one above the bass staff. Place each note the same distance from it in the new clef.", 0],
  },
  "g2-triad": {
    "harmony.tonic-triad.construct.g2": ["Stack notes 1, 3 and 5 of the scale and follow the key signature. In a minor key the 3rd is a semitone lower than in the major key on the same note.", 0],
    "harmony.tonic-triad.identify.g2": ["Take notes <b>1, 3 and 5</b> of the key. Major and minor keys on the same note share the 1st and 5th; only the 3rd differs.", 0],
  },
  "g2-terms": {
    "terminology.terms.g2": ["Learn the small words and you can read whole phrases: <i>molto</i> very, <i>poco</i> a little, <i>più</i> more, <i>meno</i> less, <i>con</i> with, <i>senza</i> without."],
    "terminology.signs.g2": ["Compare the touch marks: a line (<b>tenuto</b>) means full length, a small wedge (<b>staccatissimo</b>) very short, and dots under a slur (<b>semi-staccato</b>) gently detached."],
  },
  "g2-melody": {
    "analysis.extract.g2": ["A key signature now fits two keys. Look for a raised 7th: if that accidental is there, and the tune ends on the minor key note, the key is <b>minor</b>.", 0],
  },

  "g3-melodic": {
    "keys.scale.construct.minor.g3": ["<b>Harmonic</b>: raise the 7th, up and down. <b>Melodic</b>: raise the 6th and 7th going up, then go back to the key signature coming down.", 2],
    "keys.minor-scale.melodic-descending": ["Check only the 6th and 7th. Going up, both are raised a semitone. Coming down, neither is: the notes match the key signature.", 3],
    "keys.minor-scale.forms": ["Look at the 6th and 7th. Neither raised is <b>natural</b>, only the 7th raised is <b>harmonic</b>, and both raised is <b>melodic</b> going up.", 1],
  },
  "g3-keys": {
    "keys.signature.major.g3": ["With sharps, the key note is a semitone above the last sharp. With two or more flats, it is the second-to-last flat.", 0],
    "keys.signature.minor.g3": ["Go up a <b>minor 3rd</b> (three semitones, three letters) to the relative major, and use its signature.",
      example("<b>F♯ minor</b> takes the three sharps of A major, a minor 3rd above.", treble(line("F#4 A4"), inKey("A", "major")))],
    "keys.degree-number.g3": ["Count up from the key note as <b>1</b>. In a minor key, a raised 6th or 7th keeps its number.", 0],
    "harmony.tonic-triad.identify.g3": ["Take notes <b>1, 3 and 5</b> of the scale, with the key signature's sharps or flats. The raised 7th never affects the tonic triad.", EXAMPLES["g2-triad"][0]],
    "harmony.tonic-triad.construct.g3": ["Stack notes 1, 3 and 5, then check each one against the key signature. A major triad has 4 semitones from root to 3rd; a minor one has 3.", EXAMPLES["g2-triad"][0]],
    "keys.signature.construct.g3": ["Always write the signs in this order: sharps <b>F C G D A E B</b>, flats <b>B E A D G C F</b>. Work out how many the key has, then stop there.", 1],
    "keys.scale.check.g3": ["Start from the key signature. Harmonic minor raises the 7th both ways. Melodic minor raises the 6th and 7th going up, and coming down keeps the key signature's own notes.", 0],
  },
  "g3-compound": {
    "rhythm.metre.simple-compound": ["If the top number is <b>6, 9 or 12</b>, the time is <b>compound</b>: divide it by 3 to get the beats. Two beats are duple, three triple, four quadruple.", 1],
    "rhythm.barlines.g3": ["Count in <b>dotted crotchets</b>, each worth three quavers. 6/8 has two in a bar, 9/8 three and 12/8 four.", 1],
    "rhythm.beaming.g3": ["Beam in groups worth <b>three quavers</b>, one group for each dotted-crotchet beat. Never beam across from one beat into the next.", 1],
  },
  "g3-upbeat": {
    "rhythm.upbeat.barlines.g3": ["Leave the upbeat out of the count. Start from <b>1</b> just after the first bar line, and draw a line each time a bar is full.", 0],
    "rhythm.upbeat.complete.g3": ["The upbeat and the last bar together make <b>one whole bar</b>. Take the upbeat's length from a full bar to find how long the last bar should be.", 0],
  },
  "g3-quality": {
    "intervals.quality.construct.g3": ["Count letters to find the upper note's name. Then think of the lower note as the key note: its <b>major scale</b> gives the major and perfect intervals, and minor ones are a semitone smaller.", 0],
    "intervals.quality.identify.g3": ["Number first, by counting letters. Then ask whether the upper note is in the <b>major scale</b> of the lower one: if so it is major or perfect. A 3rd, 6th or 7th a semitone smaller is minor.", 0],
  },
  "g3-notation": {
    "rhythm.note-values.demisemiquaver": ["A <b>demisemiquaver</b> has three tails or beams and lasts half a semiquaver. Eight of them fill a crotchet.", 0],
    "rhythm.note-values.construct.g3": ["Add up the other notes and rests, and take that from the whole bar. Counting in demisemiquavers, eight to a crotchet, avoids fractions.", 0],
    "notation.transpose.octave": ["Compare the first note of each version against <b>middle C</b> to see whether it moved, and by how many octaves. Then check that every letter matches.", 1],
    "notation.rewrite.octave.g3": ["Every letter name and accidental stays the same; only the octave changes. Place the first note carefully, then follow the tune's steps and leaps.", 1],
    "notation.ledger-lines.read.g3": ["Ledger lines go up or down <b>two letters</b> at a time. Above the treble staff they are A, C, E, G; below the bass staff they are E, C, A, F.", LEDGER_LINES_ABOVE],
    "notation.ledger-lines.construct.g3": ["Start from the staff's outside line and count two letters for each ledger line, or one letter for each line or space.", LEDGER_LINES_ABOVE],
  },
  "g3-terms": {
    "terminology.terms.g3": ["Most new words describe <b>character</b>, and many look like English: <i>energico</i>, <i>animato</i>, <i>tranquillo</i>. Watch the ones that don't: <i>pesante</i> is heavy, <i>leggiero</i> light and <i>subito</i> sudden."],
  },
  "g3-melody": {
    "analysis.extract.g3": ["In 6/8, 9/8 and 12/8, count <b>dotted-crotchet</b> beats, not quavers. When you name an interval, give its type as well as its number.", 0],
  },

  "g4-degree-names": {
    "keys.scale-degree.names": ["From 1 to 7: <b>tonic, supertonic, mediant, subdominant, dominant, submediant, leading note</b>. Find the degree's number first, then its name.", 0],
  },
  "g4-intervals": {
    "intervals.quality.construct.g4": ["Find the letter by counting, then adjust it. <b>Augmented</b> is a semitone larger than major or perfect; <b>diminished</b> is a semitone smaller than minor or perfect.", 0],
    "intervals.quality.identify.g4": ["Count letters for the number, then semitones for the quality. A semitone wider than major or perfect is <b>augmented</b>; a semitone narrower than minor or perfect is <b>diminished</b>.", 2],
  },
  "g4-key-signatures": {
    "keys.signature.g4": ["New here are five sharps, <b>B major and G♯ minor</b>, and five flats, <b>D♭ major and B♭ minor</b>. The minor key note is always a minor 3rd below the major one.", 0],
    "keys.signature.construct.g4": ["For a minor key, go up a minor 3rd to its relative major first. Then write the signs in order: sharps <b>F C G D A</b>, flats <b>B E A D G</b>.", 1],
    "keys.scale.check.g4": ["Start from the key signature, then raise what the minor form asks for. Raising a note that is already sharp gives a double sharp; raising a flat gives a natural.", 0],
  },
  "g4-alto-clef": {
    "notation.clef.alto": ["The middle of the alto clef points to <b>middle C</b>, on the middle line. Count up or down from there, one letter for each line or space.", 0],
    "notation.note.construct.alto": ["Start on the middle line, <b>middle C</b>. The space above it is D and the space below it is B.", 0],
    "notation.rewrite.clef.g4": ["Work from <b>middle C</b>: the middle line in the alto clef, one ledger line below the treble staff and one above the bass staff. Check whether the question also moves the tune an octave.", 0],
  },
  "g4-double-acc": {
    "notation.enharmonic.double-accidentals": [`A double sharp ${N.glyphBeside("double sharp")} raises a note <b>two</b> semitones and a double flat ${N.glyphBeside("double flat")} lowers it two. Work out which piano key you land on, then find its other name.`, 0],
    "notation.enharmonic.construct": ["Keep the same piano key but move to a neighbouring <b>letter</b>, then add the sharp or flat that brings it back to the same pitch.", 0],
  },
  "g4-time": {
    "rhythm.note-values.breve": ["A <b>breve</b> lasts two semibreves, so it holds twice as many of any value as a semibreve does: 4 minims or 8 crotchets.", 2],
    "rhythm.note-values.double-dotted": ["The first dot adds half the note and the second adds half of <i>that</i>. A double-dotted minim is a minim, a crotchet and a quaver.", 1],
    "rhythm.tuplet.duplet": ["A <b>duplet</b> is two equal notes in the time of three, so it belongs in compound time.", 0],
    "rhythm.metre.simple-compound.g4": ["Look only at the top number. <b>2, 3 or 4</b> is simple. <b>6, 9 or 12</b> is compound: divide by 3 for the beats. The bottom number doesn't change this.", EXAMPLES["g3-compound"][1]],
    "rhythm.barlines.g4": ["In compound time the bottom number sets the beat: over 4 it is a dotted <b>minim</b>, over 8 a dotted <b>crotchet</b>, over 16 a dotted <b>quaver</b>.", EXAMPLES["g3-compound"][1]],
    "rhythm.beaming.g4": ["With 16 at the bottom and 6, 9 or 12 on top, each beat is a <b>dotted quaver</b>. Beam together the notes that add up to three semiquavers.",
      example("6/16: two dotted-quaver beats, each with its own beam.",
        treble(above(line("G4:16 A4:16 B4:16 C5:8 A4:16"), [1, null, null, 2]), { timeSignature: "6/16", beams: [[0, 2], [3, 4]] }))],
    "rhythm.tuplet.construct.duplet": ["Look for a dotted beat that holds only two equal notes where three would fit. Mark those two with a <b>2</b>.", 0],
    "rhythm.note-values.construct.g4": ["Add up everything else in the bar, and what is left is the missing value. Seven eighths of the next value up means a <b>double-dotted</b> note.", 1],
  },
  "g4-triads": {
    "harmony.primary-triads.function": ["Find the root, the bottom note when the triad is stacked in 3rds, and count it from the key note: <b>1</b> is tonic, <b>4</b> subdominant, <b>5</b> dominant.", 0],
    "harmony.primary-triads.construct": ["Build a 3rd and a 5th on degree 1, 4 or 5. In a minor key, raise the 3rd of the <b>dominant</b> triad: it is the leading note.", 1],
  },
  "g4-ornaments": {
    "terminology.ornaments.sound": ["Read the shape. A short zigzag is an <b>upper mordent</b>, and a stroke through it makes it <b>lower</b>. An S on its side is a <b>turn</b>. A small note with a slash is an <b>acciaccatura</b>, without one an <b>appoggiatura</b>.", 1],
  },
  "g4-chromatic": {
    "keys.scale.chromatic": ["Check three things: every step is a <b>semitone</b>, no letter is used more than <b>twice</b>, and no pitch is written twice in a row under two names.", 0],
    "keys.scale.chromatic.construct": ["Move by a semitone each time and use no letter more than twice. Finish on the same spelling you started with.", 0],
  },
  "g4-terms": {
    "terminology.terms.g4": ["Strings bring new pairs: <i>pizzicato</i> is plucked and <i>arco</i> bowed; <i>con sordino</i> is with the mute and <i>senza</i> without. French appears too: <i>vite</i> is quick, <i>lent</i> slow."],
    "terminology.signs.g4": ["Two bowing signs are new: a <b>V</b> is an up bow and a square bracket open at the bottom is a down bow. For a curve, compare pitches: the same is a <b>tie</b>, different a <b>slur</b>.", EXAMPLES["g1-melody"][0]],
  },
  "g4-instruments": {
    "terminology.instruments.passage": ["Place the instrument in its family: <b>strings, woodwind, brass or percussion</b>. Within a family, larger instruments sound lower."],
    "terminology.instruments.percussion": ["Ask whether you could play a tune on it. <b>Timpani</b> are tuned to notes, so their pitch is definite. A side drum, bass drum or cymbals cannot be, so theirs is indefinite."],
  },
  "g4-passage": {
    "analysis.extract.g4": ["Check the clef first, as it may be the <b>alto clef</b>. To count something, such as every perfect 4th, go through the notes pair by pair.", 0],
  },

  "g5-key-id": {
    "keys.identify.g5": ["Six sharps is <b>F♯ major or D♯ minor</b>; six flats is <b>G♭ major or E♭ minor</b>. For any minor key, use the major key a minor 3rd above.", 0],
    "keys.signature.construct.g5": ["Work out the number of signs, going through the relative major for a minor key. Then write them in order: <b>F C G D A E</b> or <b>B E A D G C</b>.", 0],
    "keys.scale.check.g5": ["With no clef given, try each one. Work out the first three notes: in a minor scale they rise by a tone and then a semitone. Then check the 6th and 7th.", 0],
  },
  "g5-intervals": {
    "intervals.quality.g5": ["Ignore the accidentals and count letters for the number. Then compare the upper note with the lower note's <b>major scale</b>, adjusting a semitone at a time.", 0],
    "intervals.inversion": ["The two numbers add up to <b>9</b>. Major swaps with minor and augmented with diminished, while perfect stays perfect.", 1],
    "intervals.compound": ["Bring the upper note down an octave and name that interval. Then add <b>7</b> to its number and keep its quality: a major 3rd becomes a major 10th.", 0],
    "intervals.construct.g5": ["For an interval above an octave, take 7 from the number and find the smaller interval. Move that note up an octave, keeping its accidental.", 0],
  },
  "g5-chords": {
    "harmony.dominant-seventh.construct": ["Start on the <b>5th</b> degree and stack 3rds: a major triad, then a minor 7th above the root. In G major that is D-F♯-A-C.",
      example("V7 of G major: D-F♯-A-C.", treble(line("D4+F#4+A4+C5:h")))],
    "harmony.chord.function-inversion": ["Rearrange the notes in 3rds to find the <b>root</b>, and number it from the key note. Then read the lowest note: root, 3rd (first inversion) or 5th (second inversion).", 3],
    "harmony.cadence.identify": ["Look at the last chord. If it is V, the cadence is <b>imperfect</b>. If it is I, look one back: V makes it <b>perfect</b>, IV <b>plagal</b>.", 0],
    "harmony.cadence.choose-chords": ["Find chords that contain each melody note, then pick a pair that makes a real cadence: <b>V-I</b>, <b>IV-I</b>, or something that ends on <b>V</b>.", 1],
    "harmony.cadence.interrupted": ["An <b>interrupted</b> cadence sets off like a perfect one, on V, but lands on <b>vi</b> instead of I.",
      example("<b>Interrupted</b> cadence in C major: V to vi.", treble(above(line("G4+B4+D5:h A4+C5+E5:h"), ["V", "vi"])))],
    "harmony.chord.construct-inversion": ["Spell the triad first: root, 3rd, 5th. Then choose the lowest note: the root for <b>a</b>, the 3rd for <b>b</b>, the 5th for <b>c</b>.", 3],
  },
  "g5-ornaments": {
    "terminology.ornaments.sign": ["Find the main note, then follow the line. Up and back is an <b>upper mordent</b>, down and back a <b>lower mordent</b>. Above, main, below, main is a <b>turn</b>; many alternations make a <b>trill</b>.", 0],
  },
  "g5-clefs": {
    "notation.clefs.four": ["Both C clefs centre on <b>middle C</b>: the middle line in the alto clef, the <b>fourth line up</b> in the tenor clef. Count from there.", 2],
    "notation.clefs.octave-rewrite": ["Take one note from each version and find its distance from <b>middle C</b>. Equal distances mean the same pitch; otherwise count the octaves between them.", 2],
    "notation.rewrite.clef.g5": ["Find <b>middle C</b> in both clefs: in the tenor clef it is the fourth line up. Place the first note from there, then follow the tune's steps and leaps.", 2],
  },
  "g5-transposition": {
    "notation.transpose.instrument": ["These instruments sound <b>lower</b> than written, so write <b>higher</b>: a major 2nd for B♭, a minor 3rd for A, a perfect 5th for F.", 0],
    "notation.transpose.interval": ["Count letters to the new note first, then choose the accidental that makes the interval the right quality.",
      example("G up a <b>minor 3rd</b>: three letters, G-A-B, then B♭ for three semitones.", treble(line("G4:h Bb4:h")))],
    "notation.transpose.melody": ["Decide the direction: concert pitch to written goes <b>up</b>, written to concert goes <b>down</b>. Move every note by the same interval, then match any accidentals to the new key.", 0],
  },
  "g5-terms": {
    "terminology.terms.g5": ["Three words for dying away look different but nearly match: <i>morendo, smorzando, perdendosi</i>. In German, <i>langsam</i> is slow, <i>schnell</i> fast and <i>ruhig</i> calm. <i>Una corda</i> means the soft pedal."],
    "terminology.signs.g5": ["Two piano signs are new. A wavy line beside a chord <b>spreads</b> it from the bottom note up, and a bracket under the staff shows how long to hold the <b>sustaining pedal</b>."],
  },
  "g5-instruments": {
    "terminology.instruments-voices": ["Ask what vibrates: a string, a reed or air across a hole (<b>woodwind</b>), the player's lips (<b>brass</b>), or something struck or shaken (<b>percussion</b>). Voices from the top: soprano, mezzo-soprano, alto, tenor, baritone, bass."],
  },
  "g5-irregular": {
    "rhythm.metre.irregular": ["A top number of <b>5 or 7</b> won't divide into equal twos or threes, so the bar falls into unequal groups. The bottom number still names the note you count.", 0],
    "rhythm.tuplet.irregular": ["<b>Five</b> (quintuplet) or <b>six</b> (sextuplet) notes take the time of <b>four</b> of the same value. So five or six semiquavers last one crotchet.", 1],
    "rhythm.barlines.g5": ["Count every beat, five or seven to a bar, in the value the bottom number names. The groups inside may be uneven, but each bar has the same total.", 0],
    "rhythm.beaming.g5": ["In 5/8 and 7/8, beam in groups of <b>2 and 3</b> quavers that add up to the bar. In regular time, beam by the beat as usual.", 0],
    "rhythm.tuplet.construct.irregular": ["Find the beat with five or six equal notes where four would fit, and mark the whole group with its number.", 1],
  },
  "g5-passage": {
    "analysis.extract.g5": ["On two staves, notes lined up vertically sound together. Read each hand in its own clef, and expect intervals between the hands to be wider than an octave.", 0],
  },

  "g6-figured-bass": {
    "harmony.figured-bass.positions": ["Figures count up from the <b>bass</b>. Triads: 5/3 root position, 6 first inversion, 6/4 second. Sevenths: 7, then 6/5, 4/3 and 4/2 for each inversion in turn.", 0],
    "harmony.dominant-seventh.positions": ["V7 has four notes, so four positions: <b>7</b> root in the bass, <b>6/5</b> the 3rd, <b>4/3</b> the 5th, <b>4/2</b> the 7th.", 1],
  },
  "g6-chords": {
    "harmony.dominant-seventh.identify": ["If two notes sit a step apart, the upper is the <b>root</b> and the lower the <b>7th</b>; if none do, the chord is in root position. Then see which chord note is in the bass.", EXAMPLES["g6-figured-bass"][1]],
    "harmony.supertonic-seventh.identify": ["Stack 3rds on degree <b>2</b>. The root in the bass is figured <b>7</b>; the 3rd in the bass is <b>6/5</b>, the first inversion.", 1],
  },
  "g6-non-chord": {
    "harmony.non-chord-notes": ["See how the marked note is reached and left. Step on in the same direction: <b>passing</b>. Step and return: <b>auxiliary</b>. Held, then down: <b>suspension</b>. Leap, then step: <b>appoggiatura</b>. Early arrival: <b>anticipation</b>.", 0],
  },
  "g6-modulation": {
    "harmony.modulation.principles": ["Let the new accidental guide you. A raised 4th points to the <b>dominant</b>, a flattened 7th to the <b>subdominant</b>, a raised 5th to the <b>relative minor</b>.", 0],
  },
  "g6-terms": {
    "terminology.terms.g6": ["Learn the little words in pairs: with and without are <i>avec, sans</i> in French and <i>mit, ohne</i> in German; very is <i>très</i> and <i>sehr</i>. Then read phrases word by word."],
  },

  "g7-chromatic": {
    "harmony.chromatic-chords.g7": ["All minor 3rds makes a <b>diminished 7th</b>. A major triad on the flattened 2nd degree, with its 3rd in the bass, is the <b>Neapolitan 6th</b>.", 1],
  },
  "g7-secondary-sevenths": {
    "harmony.secondary-sevenths": ["Find the root's degree, then the quality. In a major key, <b>I and IV</b> are major 7ths, <b>ii, iii and vi</b> minor 7ths, and <b>vii</b> half-diminished.", 0],
  },
  "g7-figured-bass": {
    "harmony.figured-bass.suspensions": ["The first figure is the held note, counted up from the bass; the second is where it falls to, one step lower. So <b>4-3</b> is a 4th falling to a 3rd.", 0],
    "harmony.figured-bass.g7": ["The bass note is not always the root. Count up from it by the figures, using the key signature, then stack those notes in 3rds to find the chord.", EXAMPLES["g6-figured-bass"][0]],
  },
  "g7-terms": {
    "terminology.terms.g7": ["Many new words change the speed: <i>cédez</i> and <i>ralentir</i> ease it, <i>en animant</i> and <i>en serrant</i> push it on. Don't confuse <i>segue</i> (go straight on) with <i>ossia</i> (or, alternatively)."],
  },

  "g8-aug-sixth": {
    "harmony.augmented-sixths": ["All have a major 3rd and an augmented 6th above the bass. Nothing more is <b>Italian</b>; add an augmented 4th for <b>French</b>, or a perfect 5th for <b>German</b>.", 0],
  },
  "g8-secondary-dominant": {
    "harmony.secondary-dominants": ["Find the chord it leads to: a <b>perfect 5th below</b> its root. If that chord is ii, the label is V/ii, or V7/ii when it has a 7th.", 0],
  },
  "g8-terms": {
    "terminology.terms.g8": ["Look inside the word. German <b>-er</b> means more, as in <i>schneller</i>, faster. Italian <b>-issimo</b> means as much as possible, as in <i>legatissimo</i>. <i>Loco</i> cancels an octave sign."],
  },
};

const LESSONS = Object.fromEntries(Object.entries(BY_TOPIC).map(([topicId, lessons]) =>
  [topicId, Object.fromEntries(Object.entries(lessons).map(([objectiveId, [point, shown = null]]) =>
    [objectiveId, { point, example: typeof shown === "number" ? EXAMPLES[topicId][shown] : shown }]))]));

const api = { LESSONS };

export default api;
