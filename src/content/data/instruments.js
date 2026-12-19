/* content/data/instruments.js - transposing instruments, instrument families
 * and clefs, and the SATB voices.
 */

// Transposing instruments (Bb, A, F): written <-> sounding pitch.
const TRANSPOSERS = [
  { name: "B♭ clarinet", key: "Bb", number: 2, quality: "major", semis: -2, blurb: "sounds a major 2nd lower than written" },
  { name: "B♭ trumpet", key: "Bb", number: 2, quality: "major", semis: -2, blurb: "sounds a major 2nd lower than written" },
  { name: "clarinet in A", key: "A", number: 3, quality: "minor", semis: -3, blurb: "sounds a minor 3rd lower than written" },
  { name: "horn in F", key: "F", number: 5, quality: "perfect", semis: -7, blurb: "sounds a perfect 5th lower than written" },
  { name: "cor anglais", key: "F", number: 5, quality: "perfect", semis: -7, blurb: "sounds a perfect 5th lower than written (in F)" },
];

// Instruments & voices: families and SATB ranges.
const INSTRUMENTS = [
  { name: "oboe", family: "woodwind", clef: "treble", sound: "a double reed" },
  { name: "clarinet", family: "woodwind", clef: "treble", sound: "a single reed" },
  { name: "bassoon", family: "woodwind", clef: "bass", upper: "tenor", sound: "a double reed" },
  { name: "flute", family: "woodwind", clef: "treble", sound: "air blown across an edge" },
  { name: "trumpet", family: "brass", clef: "treble" },
  { name: "trombone", family: "brass", clef: "bass", upper: "tenor" },
  { name: "horn", family: "brass", clef: "treble" },
  { name: "tuba", family: "brass", clef: "bass" },
  { name: "violin", family: "strings", clef: "treble" },
  { name: "viola", family: "strings", clef: "alto" },
  { name: "cello", family: "strings", clef: "bass", upper: "tenor" },
  { name: "double bass", family: "strings", clef: "bass" },
  { name: "timpani", family: "percussion", clef: "bass" },
  { name: "xylophone", family: "percussion", clef: "treble" },
  { name: "snare drum", family: "percussion" },
];
// Sounding ranges in ordinary orchestral writing, [lowest, highest] as
// [note, octave]. Each top is the conservative usual limit rather than the
// furthest a virtuoso reaches; the B♭ trumpet's is its written F♯3-C6 a
// major 2nd lower. Sources are in FACT-CHECK.md.
const SOUNDING_RANGES = {
  violin: [["G", 3], ["E", 7]],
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
const CLEF_WHY = {
  treble: "it suits a part that sits mostly above middle C",
  alto: "the viola's range centres on middle C, the alto clef's middle line, so it needs few ledger lines in either direction",
  bass: "it suits a part that sits mostly below middle C",
};
const FAMILIES = ["strings", "woodwind", "brass", "percussion"];
const FAMILY_ADJECTIVE = { strings: "string", woodwind: "woodwind", brass: "brass", percussion: "percussion" };
// The highest- and lowest-sounding of each family's standard instruments in
// INSTRUMENTS (no piccolo, cor anglais or contrabassoon).
const FAMILY_EXTREMES = {
  strings: { highest: "violin", lowest: "double bass", why: "the smaller the instrument and the shorter its strings, the higher it sounds" },
  woodwind: { highest: "flute", lowest: "bassoon", why: "the longer the tube of air, the lower it sounds (the bassoon's tube is folded back on itself to keep it a manageable size)" },
  brass: { highest: "trumpet", lowest: "tuba", why: "the longer and wider the tubing, the lower it sounds" },
};
// What defines each family is how the sound is made, not what the instrument
// is made of - which is why the (metal) saxophone is woodwind.
const FAMILY_WHY = {
  strings: "the sound comes from a bowed or plucked string",
  woodwind: "the sound is made by a vibrating reed or by blowing across an edge - the material is irrelevant, which is why the metal saxophone counts as woodwind",
  brass: "the sound comes from the player's own lips buzzing against a cup mouthpiece, not from any reed",
  percussion: "the sound comes from being struck or shaken",
};
const VOICES = [
  { name: "soprano", note: "highest female/treble voice", why: "from Italian <i>sopra</i> (above) - the part sitting above the others" },
  { name: "alto", note: "lower female voice", why: "from Italian/Latin <i>altus</i> (high) - originally the high male voice <i>above</i> the tenor, before the term shifted to the low female voice" },
  { name: "tenor", note: "higher male voice", why: "from Latin <i>tenere</i> (to hold) - in early polyphony this part 'held' the main plainchant melody while others decorated around it" },
  { name: "bass", note: "lowest male voice", why: "from Italian <i>basso</i> (low) - the foundation the harmony is built up from" },
];

const api = { TRANSPOSERS, INSTRUMENTS, SOUNDING_RANGES, FAMILY_SOUND, CLEF_WHY, FAMILIES, FAMILY_ADJECTIVE, FAMILY_EXTREMES, FAMILY_WHY, VOICES };

export default api;
