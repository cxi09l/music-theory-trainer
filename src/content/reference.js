/* content/reference.js - the Reference tab's look-up tables.
 *
 * A static, searchable reference built from the same data the drills use, so
 * learners can find a fact directly instead of only meeting it in practice.
 */
import M from "../music.js";
import helpers from "./helpers.js";
import notationData from "./data/notation.js";
import timeSignaturesData from "./data/time-signatures.js";
import ornamentsData from "./data/ornaments.js";
import termsData from "./data/terms.js";
import signsData from "./data/signs.js";
import instrumentsData from "./data/instruments.js";
import chordsData from "./data/chords.js";

const { cap, sigCount, sigOrder } = helpers;
const { ENHARM } = notationData;
const { TIMES } = timeSignaturesData;
const { ORNAMENTS } = ornamentsData;
const { TERMS } = termsData;
const { SIGNS } = signsData;
const { TRANSPOSERS, INSTRUMENTS, VOICES } = instrumentsData;
const { CADENCES, FIGURED, SUSPENSIONS, DIATONIC_SEVENTHS, CHROMATIC_CHORDS, AUG_SIXTHS } = chordsData;

function keySignatureRows() {
  return Object.keys(M.MAJOR_SIGNATURES).map((key) => {
    const sig = M.keySignature(key, "major");
    return [key + " major", sigCount(sig), sig.count === 0 ? "-" : sigOrder(sig), M.relativeMinorOf(key) + " minor"];
  });
}

const INTERVAL_REF = [
  ["Perfect unison", "0", "C - C"], ["Minor 2nd", "1", "C - D♭"], ["Major 2nd", "2", "C - D"],
  ["Minor 3rd", "3", "C - E♭"], ["Major 3rd", "4", "C - E"], ["Perfect 4th", "5", "C - F"],
  ["Aug 4th / dim 5th (tritone)", "6", "C - F♯ / C - G♭"], ["Perfect 5th", "7", "C - G"],
  ["Minor 6th", "8", "C - A♭"], ["Major 6th", "9", "C - A"], ["Minor 7th", "10", "C - B♭"],
  ["Major 7th", "11", "C - B"], ["Perfect octave", "12", "C - C"],
];

const DEGREE_REF = [
  ["1", "Tonic", "the home note the key is named after"],
  ["2", "Supertonic", "one step above the tonic"],
  ["3", "Mediant", "midway between tonic and dominant"],
  ["4", "Subdominant", "a 5th below the tonic"],
  ["5", "Dominant", "a 5th above the tonic - the strongest pull home"],
  ["6", "Submediant", "midway between tonic and subdominant going down"],
  ["7", "Leading note", "a semitone below the tonic, leaning up into it"],
];

const VALUE_REF = [
  ["Semibreve (whole note)", "4 beats", "= 2 minims = 4 crotchets"],
  ["Minim (half note)", "2 beats", "= 2 crotchets"],
  ["Crotchet (quarter note)", "1 beat", "= 2 quavers"],
  ["Quaver (eighth note)", "½ beat", "= 2 semiquavers"],
  ["Semiquaver (sixteenth)", "¼ beat", "= 2 demisemiquavers"],
  ["Dotted note", "1½ × its value", "a dot adds half the note's value again"],
];

const CLEF_REF = [
  ["Treble (G)", "2nd line up = G4", "violin, flute, oboe, right-hand piano, high voices"],
  ["Bass (F)", "2nd line down = F3", "cello, bassoon, trombone, tuba, left-hand piano, bass voice"],
  ["Alto (C)", "middle line = middle C", "viola"],
  ["Tenor (C)", "4th line up = middle C", "high cello, bassoon & trombone passages"],
];

const scalePat = (type) => M.SCALE_STEPS[type].map((s) => (s === 1 ? "S" : s === 2 ? "T" : "T½")).join(" ");
const SCALE_REF = [
  ["major", "Major", "bright, resolved"],
  ["naturalMinor", "Natural minor", "uses the key signature as-is"],
  ["harmonicMinor", "Harmonic minor", "raised 7th - an exotic augmented 2nd"],
  ["melodicMinorAsc", "Melodic minor (ascending)", "raised 6th and 7th on the way up"],
  ["dorian", "Dorian", "minor with a raised 6th"],
  ["phrygian", "Phrygian", "minor with a flat 2nd"],
  ["lydian", "Lydian", "major with a sharp 4th"],
  ["mixolydian", "Mixolydian", "major with a flat 7th"],
  ["aeolian", "Aeolian", "the natural minor scale"],
  ["locrian", "Locrian", "diminished and unstable"],
].map(([type, name, ch]) => [name, scalePat(type), ch]);

const CHORD_TYPE_REF = [
  { term: "Major triad", def: "root + major 3rd + perfect 5th (C-E-G)" },
  { term: "Minor triad", def: "root + minor 3rd + perfect 5th (C-E♭-G)" },
  { term: "Diminished triad", def: "root + minor 3rd + diminished 5th (C-E♭-G♭)" },
  { term: "Augmented triad", def: "root + major 3rd + augmented 5th (C-E-G♯)" },
  { term: "Dominant 7th", def: "major triad + a minor 7th (G-B-D-F) - pulls to the tonic" },
  { term: "Major 7th", def: "major triad + a major 7th (C-E-G-B)" },
  { term: "Minor 7th", def: "minor triad + a minor 7th (C-E♭-G-B♭)" },
  { term: "Diminished 7th", def: "four notes stacked in minor 3rds (B-D-F-A♭) - very tense" },
  { term: "Half-diminished 7th", def: "diminished triad + a minor 7th (B-D-F-A)" },
];

const TUPLET_REF = [
  { term: "Triplet", def: "3 equal notes in the time of 2" },
  { term: "Duplet", def: "2 equal notes in the time of 3 (in compound time)" },
  { term: "Quadruplet", def: "4 equal notes in the time of 3" },
  { term: "Quintuplet", def: "5 equal notes in the time of 4 (or 3)" },
  { term: "Sextuplet", def: "6 equal notes in the time of 4" },
];

const ORDER_REF = [
  { term: "Order of sharps", def: "F♯ C♯ G♯ D♯ A♯ E♯ B♯ - each new sharp key adds the next one" },
  { term: "Order of flats", def: "B♭ E♭ A♭ D♭ G♭ C♭ F♭ - the order of sharps reversed" },
];

const glossary = (list, key = "term") => list.map((t) => ({ term: t[key], def: cap(t.meaning) + ". " + t.note, glyph: t.glyph }));
const termsBy = (cat) => glossary(TERMS.filter((t) => t.cat === cat && (t.lang === "It." || t.lang === "Lat.")));
const termsIn = (lang) => glossary(TERMS.filter((t) => t.lang === lang));

// Just (5-limit) ratios vs equal temperament, in cents. Sign of the difference
// is how far the equal-tempered interval is sharp (+) or flat (-) of pure.
const RATIO_REF = [
  ["Unison", "1:1", "0", "0", "0"],
  ["Minor 2nd", "16:15", "112", "100", "−12"],
  ["Major 2nd", "9:8", "204", "200", "−4"],
  ["Minor 3rd", "6:5", "316", "300", "−16"],
  ["Major 3rd", "5:4", "386", "400", "+14"],
  ["Perfect 4th", "4:3", "498", "500", "+2"],
  ["Tritone", "45:32", "590", "600", "+10"],
  ["Perfect 5th", "3:2", "702", "700", "−2"],
  ["Minor 6th", "8:5", "814", "800", "−14"],
  ["Major 6th", "5:3", "884", "900", "+16"],
  ["Minor 7th", "9:5", "1018", "1000", "−18"],
  ["Major 7th", "15:8", "1088", "1100", "+12"],
  ["Octave", "2:1", "1200", "1200", "0"],
];

// Equal-tempered frequencies of the octave above middle C (A4 = 440 Hz).
const FREQ_REF = (() => {
  const names = ["C4", "C♯4", "D4", "D♯4", "E4", "F4", "F♯4", "G4", "G♯4", "A4", "A♯4", "B4", "C5"];
  return names.map((n, i) => {
    const semisFromA = i - 9; // A4 is index 9
    const hz = 440 * Math.pow(2, semisFromA / 12);
    return [n, hz.toFixed(2) + " Hz", (semisFromA >= 0 ? "+" : "") + semisFromA + " from A4"];
  });
})();

const ACOUSTICS_CONST = [
  { term: "Octave", def: "frequency ratio 2:1 in the ideal model - commonly heard with strong pitch similarity, and where this notation repeats note names" },
  { term: "Equal semitone", def: "×2^(1/12) ≈ 1.0595 - a 5.95% rise in frequency; twelve of them make an octave" },
  { term: "Cent", def: "1/100 of a semitone, 1/1200 of an octave; cents between two notes = 1200 × log₂(f₂/f₁)" },
  { term: "Just-noticeable difference", def: "the ear detects roughly 5-10 cents of pitch change in this register" },
  { term: "A4 = 440 Hz", def: "the modern concert-pitch standard (ISO 16); orchestras have tuned anywhere from ~415 to ~444 over history" },
  { term: "Pythagorean comma", def: "≈ 23.46 cents - the gap by which twelve pure 5ths overshoot seven octaves" },
  { term: "Syntonic comma", def: "ratio 81:80, ≈ 21.51 cents - the gap between four pure 5ths and a pure major 3rd-plus-two-octaves" },
  { term: "Critical band", def: "the cochlea's analysis window (~a minor 3rd wide mid-range); tones inside one band beat and sound rough" },
  { term: "Human hearing range", def: "≈ 20 Hz to 20,000 Hz; a piano spans about 27.5 Hz (A0) to 4186 Hz (C8)" },
];

const reference = [
  // Pitch & keys
  { id: "keys", group: "Pitch & keys", title: "Key signatures", type: "table", columns: ["Key", "Signature", "Accidentals", "Relative minor"], rows: keySignatureRows() },
  { id: "clefs", group: "Pitch & keys", title: "Clefs", type: "table",
    note: "<b>Clefs are stylised letters.</b> In medieval manuscripts a scribe fixed pitch by writing a plain letter on one staff line. Those letters hardened into today's symbols: the treble clef is an ornate <b>G</b> curling around the G line, the bass clef an <b>F</b> with two dots flanking the F line, and the alto and tenor clefs a <b>C</b> centred on whichever line carries middle C.",
    columns: ["Clef", "Reference point", "Used by"], rows: CLEF_REF,
    glyphs: { "Treble (G)": "treble clef", "Bass (F)": "bass clef", "Alto (C)": "C clef", "Tenor (C)": "C clef" } },
  { id: "order", group: "Pitch & keys", title: "Order of sharps & flats", type: "glossary",
    note: "The order is not arbitrary: each new sharp sits a perfect 5th above the last (F♯→C♯→G♯→D♯…), the very interval that generates the keys around the circle of fifths. The flats run in the exact reverse.",
    items: ORDER_REF },
  { id: "intervals", group: "Pitch & keys", title: "Intervals", type: "table",
    note: "Intervals are counted <i>inclusively</i> by letter name (C up to G counts C-D-E-F-G = a 5th), a habit inherited from medieval theorists who numbered the notes themselves, not the gaps. Unison, 4th, 5th and octave are <b>perfect</b> because their simple ratios (1:1, 4:3, 3:2, 2:1) were the consonances early music resolved its cadences onto. 3rds and 6ths were <b>imperfect</b> consonances, and 2nds and 7ths dissonances.",
    columns: ["Interval", "Semitones", "Example"], rows: INTERVAL_REF },
  { id: "enharmonics", group: "Pitch & keys", title: "Enharmonic equivalents", type: "table", columns: ["Note", "Same pitch as"], rows: ENHARM.map((e) => [e.a, e.b]) },
  { id: "scales", group: "Pitch & keys", title: "Scales & modes", type: "table",
    note: "The mode names are Greek - Dorian, Phrygian, Lydian, Mixolydian - but they are a medieval mislabelling: theorists from around the 9th century borrowed the ancient names and pinned them to the wrong scales. Major and minor are simply two modes (Ionian and Aeolian) that won out as tonal harmony took hold after about 1600.",
    columns: ["Scale", "Pattern (T/S)", "Character"], rows: SCALE_REF },
  { id: "degrees", group: "Pitch & keys", title: "Scale-degree names", type: "table",
    note: "The names describe each note's <i>pull</i>, not its letter. <b>Dominant</b> (a 5th above) and <b>subdominant</b> (a 5th below) mirror the tonic; <b>mediant</b> and <b>submediant</b> sit midway between them; the <b>leading note</b> leans up a semitone into the tonic. <i>Super-</i> means 'above', <i>sub-</i> 'below'. In natural minor the 7th isn't raised, so it sits a whole tone below the tonic and is called the <b>subtonic</b> rather than the leading note.",
    columns: ["Degree", "Name", "Role"], rows: DEGREE_REF },
  // Acoustics & physics
  { id: "ratios", group: "Acoustics & physics", title: "Interval ratios: just vs equal", type: "table",
    note: "No keyboard can sound all these pure (<i>just</i>) ratios at once: tune the 5ths perfectly and the 3rds go sour, and vice versa. Equal temperament resolves the clash by detuning every interval slightly so all keys are equally usable. Earlier 'well' temperaments solved it differently - keeping every key playable but each with its own colour - which is the world of Bach's <i>Well-Tempered Clavier</i> (1722); equal temperament became the keyboard norm only later.",
    columns: ["Interval", "Just ratio", "Just (cents)", "Equal (cents)", "Equal is"], rows: RATIO_REF },
  { id: "frequencies", group: "Acoustics & physics", title: "Note frequencies (A4 = 440 Hz)", type: "table", columns: ["Note", "Frequency", "Distance"], rows: FREQ_REF },
  { id: "constants", group: "Acoustics & physics", title: "Acoustic constants", type: "glossary", items: ACOUSTICS_CONST },
  // Chords & harmony
  { id: "chordtypes", group: "Chords & harmony", title: "Chord types", type: "glossary",
    note: "Building chords by stacking <b>3rds</b> is recent: medieval theory ranked 3rds as unstable <i>imperfect</i> consonances and built on open 4ths and 5ths. Only from the 15th century did the triad become the unit of harmony, and the dominant 7th's urge to resolve made it the engine of tonal music from the Baroque onward.",
    items: CHORD_TYPE_REF },
  { id: "cadences", group: "Chords & harmony", title: "Cadences", type: "glossary", items: CADENCES.map((c) => ({ term: c.name + " cadence", def: cap(c.why) + ". " + c.nameNote })) },
  { id: "figured", group: "Chords & harmony", title: "Figured bass", type: "glossary",
    note: "Figured bass is Baroque shorthand. From roughly 1600 to 1750 a keyboard or lute player (the <i>continuo</i>) improvised the inner harmony live from just the bass line and these numbers; the composer wrote only melody and bass. Fully written-out accompaniments became standard only later.",
    items: FIGURED.map((f) => ({ term: f.fig, def: f.inv })) },
  { id: "suspensions", group: "Chords & harmony", title: "Suspensions", type: "glossary",
    note: "A suspension holds a note over from one chord into the next, where it clashes, then resolves down by step. The pair of figures names the held interval above the bass and its resolution.",
    items: SUSPENSIONS.map((s) => ({ term: s.fig, def: cap(s.desc) })) },
  { id: "diatonic7ths", group: "Chords & harmony", title: "Diatonic 7th chords", type: "glossary",
    note: "Every degree of a major scale carries a 7th chord. All but the dominant 7th (V7) are the secondary 7ths.",
    items: DIATONIC_SEVENTHS.map((d) => ({ term: `${d.label} (on the ${d.degName})`, def: cap(d.make) + `, a ${d.quality} chord` })) },
  { id: "chromatic", group: "Chords & harmony", title: "Chromatic chords", type: "glossary", items: CHROMATIC_CHORDS.concat(AUG_SIXTHS).map((c) => ({ term: c.name, def: c.desc + ". " + cap(c.why) + "." })) },
  // Rhythm & metre
  { id: "values", group: "Rhythm & metre", title: "Note values", type: "table",
    note: "The names are medieval fossils. The <b>breve</b> ('short') was once the basic beat; a <b>semibreve</b> is half of it; the <b>minim</b> took its name from Latin <i>minima</i>, 'the smallest', because it was the shortest note written when it first appeared. <b>Crotchet</b> comes from French <i>crochet</i> (a little hook - the name first described a note with a hooked flag on its stem) and <b>quaver</b> from an old word for trembling. The American names - whole, half, quarter, eighth - just count the halving.",
    columns: ["Note", "Worth (in 4/4)", "Divides into"], rows: VALUE_REF,
    glyphs: { "Semibreve (whole note)": "semibreve", "Minim (half note)": "minim", "Crotchet (quarter note)": "crotchet",
      "Quaver (eighth note)": "quaver", "Semiquaver (sixteenth)": "semiquaver", "Dotted note": "dotted crotchet" } },
  { id: "time", group: "Rhythm & metre", title: "Time signatures", type: "table",
    note: "Medieval notation called triple time <i>tempus perfectum</i> - 'perfect', drawn as a full circle - because three stood for the Holy Trinity; duple time was <i>imperfect</i>, a broken circle. That broken circle survives as the <b>C</b> we still write for 4/4 (it is not an abbreviation for 'common'). Compound metres like 6/8 carry the swing of sung and danced music - the jig, the barcarolle.",
    columns: ["Signature", "Type", "Feel"], rows: TIMES.map((t) => [t.sig, t.cat, t.why]) },
  { id: "tuplets", group: "Rhythm & metre", title: "Tuplets", type: "glossary",
    note: "A tuplet borrows time from the prevailing beat: a triplet squeezes three notes where two belong (simple time), a duplet two where three belong (compound time). They let a composer cut across the metre's natural division without changing the time signature.",
    items: TUPLET_REF },
  // Tempo, dynamics & expression
  { id: "tempo", group: "Tempo & expression", title: "Tempo", type: "glossary",
    note: "Almost all of these are <b>Italian</b>, because Italy led European music when the vocabulary was standardised (roughly 1600-1750): opera, the sonata and the concerto all began there, and Italian publishers spread the notation across the continent. The convention held even after French and German composers came to the fore.",
    items: termsBy("tempo") },
  { id: "tempochange", group: "Tempo & expression", title: "Changing the tempo", type: "glossary", items: termsBy("tempochange") },
  { id: "dynamics", group: "Tempo & expression", title: "Dynamics", type: "glossary", items: termsBy("dynamics") },
  { id: "articulation", group: "Tempo & expression", title: "Articulation & touch", type: "glossary", items: termsBy("articulation") },
  { id: "technique", group: "Tempo & expression", title: "Instrumental directions", type: "glossary", items: termsBy("technique") },
  { id: "expression", group: "Tempo & expression", title: "Expression & mood", type: "glossary", items: termsBy("expression") },
  { id: "navigation", group: "Tempo & expression", title: "Navigation & signs", type: "glossary", items: termsBy("navigation") },
  { id: "qualifiers", group: "Tempo & expression", title: "Qualifying words", type: "glossary",
    note: "Small words that modify the terms around them: <i>poco rit.</i>, <i>molto cresc.</i>, <i>Allegro ma non troppo</i>.",
    items: termsBy("qualifier") },
  { id: "signs", group: "Tempo & expression", title: "Signs", type: "glossary",
    items: glossary(SIGNS, "name") },
  { id: "ornaments", group: "Tempo & expression", title: "Ornaments", type: "glossary",
    note: "Ornaments are relics of the harpsichord, whose plucked strings decay at once and cannot swell. Players alternated notes rapidly to keep a long note alive and to mark important beats - decoration the performer once improvised. The piano sustains by itself, so ornaments survive today as purely expressive gestures.",
    items: ORNAMENTS.map((o) => ({ term: o.name, glyph: o.name, def: o.desc + (o.ety ? ` (${o.ety})` : ` (also called ${o.alias})`) })) },
  // French & German
  { id: "french", group: "French & German", title: "French terms", type: "glossary",
    note: "French and German terms appear because not every composer wrote in Italian. Debussy and Ravel marked much of their music in French; Beethoven used German tempo markings in some late works, such as the Piano Sonata Op. 101.",
    items: termsIn("Fr.") },
  { id: "german", group: "French & German", title: "German terms", type: "glossary",
    note: "German markings (in Schumann, Brahms, Mahler, late Beethoven) reflect the same 19th-century turn away from Italian as music's automatic lingua franca.",
    items: termsIn("Ger.") },
  // Instruments & voices
  { id: "instruments", group: "Instruments & voices", title: "Instruments & families", type: "table",
    note: "A family is defined by <b>how</b> the sound is made, not what the instrument is made of. Strings are bowed or plucked; woodwind use a reed or an edge-blown hole (which is why the metal saxophone counts as woodwind); brass use the player's buzzing lips against a cup mouthpiece; percussion are struck or shaken.",
    columns: ["Instrument", "Family"], rows: INSTRUMENTS.map((i) => [i.name, i.family]) },
  { id: "voices", group: "Instruments & voices", title: "Voices", type: "glossary",
    note: "The four-part SATB layout is the texture of Renaissance church choral writing, which is why harmony is still taught and written in four voices today.",
    items: VOICES.map((v) => ({ term: v.name, def: v.note + " - " + v.why })) },
  { id: "transposing", group: "Instruments & voices", title: "Transposing instruments", type: "table",
    note: "Why write a part at the 'wrong' pitch? Because 18th-century horns and trumpets were built for a single key; to play in another the performer slotted in a <i>crook</i> - a length of tube that retuned the whole instrument - and kept the same fingerings and the same written notes. Clarinettists switched between instruments in C, B♭ and A for the same reason. Valves and modern keywork made crooks obsolete, but the notation convention stayed.",
    columns: ["Instrument", "Sounds", "Written part"], rows: TRANSPOSERS.map((t) => [t.name, t.blurb, `a ${t.quality} ${M.ordinal(t.number)} higher than concert pitch`]) },
];

const api = { reference };

export default api;
