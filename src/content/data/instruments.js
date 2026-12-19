/* content/data/instruments.js - transposing instruments, instrument families
 * and clefs, and the voice types.
 */
import M from "../../music.js";
import helpers from "../helpers.js";

const { keyName, aOrAn } = helpers;
const lowerBy = (t) => `${aOrAn(t.quality)} ${t.quality} ${M.ordinal(t.number)}`;
const transposer = (name, of, key, number, quality, aside = "") =>
  ({ name, of, key, number, quality, blurb: `sounds ${lowerBy({ number, quality })} lower than written${aside}` });

// Transposing instruments (Bb, A, F): written <-> sounding pitch. `of` names
// the INSTRUMENTS entry each is a form of.
const TRANSPOSERS = [
  transposer("B♭ clarinet", "clarinet", "Bb", 2, "major"),
  transposer("B♭ trumpet", "trumpet", "Bb", 2, "major"),
  transposer("clarinet in A", "clarinet", "A", 3, "minor"),
  transposer("horn in F", "horn", "F", 5, "perfect"),
  transposer("cor anglais", "cor anglais", "F", 5, "perfect", " (in F)"),
];

// How an instrument's sound differs from its written notes, from its
// TRANSPOSERS forms; `usually` for one also built in keys not listed.
function transposes(name, usually = false) {
  const [first, ...more] = TRANSPOSERS.filter((t) => t.of === name);
  return `it is ${usually ? "usually " : ""}in ${keyName(first.key)}, sounding ${lowerBy(first)} lower than written`
    + more.map((t) => `, or in ${keyName(t.key)}, ${lowerBy(t)} lower`).join("");
}

// Instruments: family, the clef each normally reads (`upper` for its higher
// passages, `staves` for a part on two staves) and how it makes its sound
// when that is not simply its family's. Percussion has a `pitch`. `transposes`
// says how a transposing instrument's sound differs from its written notes;
// `octave` marks one written an octave or two away from its sound, which the
// transposing question leaves out of both its answers and its distractors.
const INSTRUMENTS = [
  { name: "oboe", family: "woodwind", clef: "treble", sound: "a double reed" },
  { name: "clarinet", family: "woodwind", clef: "treble", sound: "a single reed",
    transposes: transposes("clarinet", true) },
  { name: "bassoon", family: "woodwind", clef: "bass", upper: "tenor", sound: "a double reed" },
  { name: "flute", family: "woodwind", clef: "treble", sound: "air blown across an edge" },
  { name: "trumpet", family: "brass", clef: "treble", transposes: transposes("trumpet", true) },
  { name: "trombone", family: "brass", clef: "bass", upper: "tenor" },
  { name: "horn", family: "brass", clef: "treble", transposes: transposes("horn") },
  { name: "tuba", family: "brass", clef: "bass" },
  { name: "violin", family: "strings", clef: "treble" },
  { name: "viola", family: "strings", clef: "alto" },
  { name: "cello", family: "strings", clef: "bass", upper: "tenor" },
  { name: "double bass", family: "strings", clef: "bass", octave: true },
  { name: "timpani", family: "percussion", clef: "bass", pitch: "definite",
    note: "Kettle-shaped drums, each tuned to a note; pedals let the player retune them while the music goes on." },
  { name: "side drum", family: "percussion", pitch: "indefinite",
    note: "Also called the snare drum, after the wires (snares) stretched across its lower head that give it a crisp rattle." },
  { name: "bass drum", family: "percussion", pitch: "indefinite",
    note: "The orchestra's biggest drum, struck with a soft beater for a deep boom on no particular note." },
  { name: "cymbals", family: "percussion", pitch: "indefinite",
    note: "A pair of thin brass plates clashed together, or a single one hung up and struck with a stick." },
  { name: "harp", family: "strings", staves: ["treble", "bass"], sound: "a plucked string",
    note: "Its strings are tuned to one scale, and seven pedals at its foot each retune every string of one letter name, so a harpist changes key with the feet." },
  { name: "piccolo", family: "woodwind", clef: "treble", sound: "air blown across an edge", octave: true,
    note: "A half-size flute and the highest woodwind of all. Its part is written an octave below the sound, to save ledger lines." },
  { name: "cor anglais", family: "woodwind", clef: "treble", sound: "a double reed",
    transposes: transposes("cor anglais"),
    note: "A larger, lower oboe with a bulb-shaped bell. Despite its name it is neither English nor a horn." },
  { name: "piano", family: "keyboard", staves: ["treble", "bass"], sound: "felt hammers striking strings",
    note: "Each key throws a felt hammer at its strings. The full name, <i>pianoforte</i> ('soft-loud'), celebrates what earlier keyboards lacked: volume controlled by touch." },
  { name: "triangle", family: "percussion", pitch: "indefinite",
    note: "A steel rod bent into a triangle and struck with a metal beater: a bright ring with no clear note." },
  { name: "tambourine", family: "percussion", pitch: "indefinite",
    note: "A small hand drum with pairs of metal jingles set into its frame, struck or shaken." },
  { name: "castanets", family: "percussion", pitch: "indefinite",
    note: "Two cupped pieces of hard wood clicked together, a sound bound up with Spanish dance." },
  { name: "tam-tam", family: "percussion", pitch: "indefinite",
    note: "A large hanging gong of no fixed note, whose roar keeps swelling after it is struck." },
  { name: "xylophone", family: "percussion", clef: "treble", pitch: "definite", octave: true,
    note: "Wooden bars struck with hard beaters (the name is Greek for 'wood sound'). It sounds an octave higher than written." },
  { name: "marimba", family: "percussion", staves: ["treble", "bass"], pitch: "definite",
    note: "A deeper, mellower cousin of the xylophone, with a long tube under each wooden bar to make it resonate." },
  { name: "glockenspiel", family: "percussion", clef: "treble", pitch: "definite", octave: true,
    note: "Steel bars struck with hard beaters (German for 'bell play'). It sounds two octaves higher than written." },
  { name: "vibraphone", family: "percussion", clef: "treble", pitch: "definite",
    note: "Metal bars over tubes in which turning discs give the sound a gentle throb; a pedal lets the notes ring on." },
  { name: "celesta", family: "percussion", staves: ["treble", "bass"], pitch: "definite", octave: true,
    note: "It looks like a small upright piano, but its hammers strike metal plates: the tinkling sound of the Sugar Plum Fairy in Tchaikovsky's <i>Nutcracker</i>. It sounds an octave higher than written." },
  { name: "tubular bells", family: "percussion", clef: "treble", pitch: "definite",
    note: "Tuned metal tubes hung in a frame and struck with a mallet, standing in for church bells." },
];
// The grade whose specification lists each instrument.
const INSTRUMENT_GRADES = {
  4: ["violin", "viola", "cello", "double bass", "flute", "oboe", "clarinet", "bassoon", "trumpet", "horn",
    "trombone", "tuba", "timpani", "side drum", "bass drum", "cymbals"],
  5: ["harp", "piccolo", "cor anglais", "piano", "triangle", "tambourine", "castanets", "tam-tam", "xylophone",
    "marimba", "glockenspiel", "vibraphone", "celesta", "tubular bells"],
};
helpers.stampGrades(INSTRUMENTS, INSTRUMENT_GRADES, (i) => i.name);
// Sounding ranges in ordinary orchestral writing, [lowest, highest] as
// [note, octave]. Each top is the conservative usual limit rather than the
// furthest a virtuoso reaches; the B♭ trumpet's is its written F♯3-C6 a
// major 2nd lower, and the clarinet's is the B♭ clarinet's. Sources are in
// FACT-CHECK.md.
const SOUNDING_RANGES = {
  violin: [["G", 3], ["E", 7]],
  viola: [["C", 3], ["A", 6]],
  cello: [["C", 2], ["A", 5]],
  clarinet: [["D", 3], ["G", 6]],
  horn: [["B", 1], ["F", 5]],
  flute: [["C", 4], ["C", 7]],
  oboe: [["B♭", 3], ["G", 6]],
  trumpet: [["E", 3], ["B♭", 5]],
  bassoon: [["B♭", 1], ["C", 5]],
  trombone: [["E", 2], ["D", 5]],
  tuba: [["F", 1], ["C", 4]],
  "double bass": [["E", 1], ["G", 3]],
};
const FAMILY_SOUND = {
  strings: "a bowed or plucked string",
  brass: "the player's lips buzzing in a cup mouthpiece",
  percussion: "being struck",
};
// Sounds that partly describe one another (a harp's string is plucked, a
// piano's struck), so none is offered as a wrong answer for another.
const LIKE_SOUNDS = [
  ["a bowed or plucked string", "a plucked string", "felt hammers striking strings"],
  ["being struck", "felt hammers striking strings"],
];
const CLEF_WHY = {
  treble: "it suits a part that sits mostly above middle C",
  alto: "the viola's range centres on middle C, the alto clef's middle line, so it needs few ledger lines in either direction",
  bass: "it suits a part that sits mostly below middle C",
};
const FAMILIES = ["strings", "woodwind", "brass", "percussion"];
const FAMILY_ADJECTIVE = { strings: "string", woodwind: "woodwind", brass: "brass", percussion: "percussion" };
// The highest- and lowest-sounding of each family's Grade 4 instruments, the
// set a passage is written for.
const FAMILY_EXTREMES = {
  strings: { highest: "violin", lowest: "double bass", why: "the smaller the instrument and the shorter its strings, the higher it sounds" },
  woodwind: { highest: "flute", lowest: "bassoon", why: "the longer the tube of air, the lower it sounds (the bassoon's tube is folded back on itself to keep it a manageable size)" },
  brass: { highest: "trumpet", lowest: "tuba", why: "the longer and wider the tubing, the lower it sounds" },
};
// What defines each family is how the sound is made, not what the instrument
// is made of - which is why the (metal) saxophone is woodwind.
const PITCH_WHY = {
  definite: "it sounds clear notes that can be named, so its part is written on a stave in a clef",
  indefinite: "it makes a sound with no clear note, so its part shows only rhythm, usually on a single line",
};
const FAMILY_WHY = {
  strings: "the sound comes from a bowed or plucked string",
  woodwind: "the sound is made by a vibrating reed or by blowing across an edge - the material is irrelevant, which is why the metal saxophone counts as woodwind",
  brass: "the sound comes from the player's own lips buzzing against a cup mouthpiece, not from any reed",
  percussion: "the sound comes from being struck or shaken",
};
// The standard voice types, highest first.
const VOICES = [
  { name: "soprano", note: "highest female/treble voice", why: "from Italian <i>sopra</i> (above) - the part sitting above the others" },
  { name: "mezzo-soprano", note: "female voice between soprano and alto", why: "from Italian <i>mezzo</i> (half, middle) - a 'half soprano', with a darker, fuller sound in a slightly lower range" },
  { name: "alto", note: "lowest female voice", why: "from Italian/Latin <i>altus</i> (high) - originally the high male voice <i>above</i> the tenor, before the term shifted to the low female voice" },
  { name: "tenor", note: "highest male voice", why: "from Latin <i>tenere</i> (to hold) - in early polyphony this part 'held' the main plainchant melody while others decorated around it" },
  { name: "baritone", note: "male voice between tenor and bass", why: "from Greek <i>barytonos</i> (deep-sounding) - lower than a tenor but lighter than a bass" },
  { name: "bass", note: "lowest male voice", why: "from Italian <i>basso</i> (low) - the foundation the harmony is built up from" },
];

const api = { TRANSPOSERS, INSTRUMENTS, INSTRUMENT_GRADES, SOUNDING_RANGES, FAMILY_SOUND, LIKE_SOUNDS, CLEF_WHY,
  FAMILIES, FAMILY_ADJECTIVE, FAMILY_EXTREMES, FAMILY_WHY, PITCH_WHY, VOICES };

export default api;
