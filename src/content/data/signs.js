/* content/data/signs.js - the notation signs, each with a recipe for drawing it
 * in a short phrase.
 */
import M from "../../music.js";
import helpers from "../helpers.js";

const { pick, diatonicShift, phrase, tieSpec } = helpers;

const articulated = (articulation, every = 1) => (rng) =>
  ({ clef: "treble", notes: phrase(rng, 4, (i) => (i % every === 0 ? { articulation } : {})) });

// A rising or falling step pattern from E4 to A4, all stems up, so marks on
// the noteheads and a slur round them share the lower side.
function lowPhrase(rng, extra) {
  const steps = rng.bool() ? [0, 1, 2, 3] : [3, 2, 1, 0];
  return steps.map((s) => Object.assign(diatonicShift(M.spelled("E", 0, 4), s), extra));
}

// A root-position triad on each of four roots from the stave's lower half.
function triads(rng, extra) {
  const root = M.spelled(...pick(rng, [["C", 0, 4], ["D", 0, 4], ["F", 0, 4], ["G", 0, 4]]));
  return [0, 1, -1, 0].map((step) => {
    const r = diatonicShift(root, step);
    return [Object.assign({}, r, extra), diatonicShift(r, 2), diatonicShift(r, 4)];
  });
}
const SIGNS = [
  { id: "staccato", name: "staccato", glyph: "staccato", meaning: "play the notes short and detached",
    note: "Italian for 'detached'. The dot shortens the sound, not the beat: the next note still starts on time.",
    spec: articulated("staccato") },
  { id: "accent", name: "accent", glyph: "accent", meaning: "play the note with extra emphasis",
    note: "From Latin <i>accentus</i>, 'added to the song': the wedge opens like a small hairpin, a burst of extra weight that dies away.",
    spec: articulated("accent", 2) },
  { id: "slur", name: "slur", meaning: "play the notes smoothly, joined in one gesture",
    note: "A slur joins <b>different</b> notes into one smooth gesture: one bow stroke for strings, one breath for wind, legato for keyboard. A tie looks the same but joins two notes of the <b>same</b> pitch.",
    spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), slurs: [[0, 3]] }) },
  { id: "tie", name: "tie", meaning: "hold the note for both values without playing it again",
    note: "A tie joins two notes of the <b>same</b> pitch into one sound, usually because the length crosses a bar line or cannot be written as a single note value.",
    spec: (rng) => tieSpec(rng) },
  { id: "cresc", name: "crescendo hairpin", glyph: "crescendo hairpin", meaning: "gradually get louder",
    note: "The opening wedge widens as the sound grows, and shows exactly where the change starts and ends, which the word <i>cresc.</i> cannot.",
    spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), hairpins: [[0, 3, "cresc"]] }) },
  { id: "dim", name: "diminuendo hairpin", glyph: "diminuendo hairpin", meaning: "gradually get quieter",
    note: "The closing wedge narrows as the sound fades: the sign for <i>diminuendo</i> or <i>decrescendo</i>.",
    spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), hairpins: [[0, 3, "dim"]] }) },
  { id: "repeat", name: "repeat marks", glyph: ["start repeat", "end repeat"], meaning: "play the music between the marks twice",
    note: "The dots face the music to be repeated. With no start mark, go back to the beginning. Dance forms played each half twice, and the marks save writing the music out again.",
    spec: (rng) => ({ clef: "treble", timeSignature: "2/4", barlines: [1], startBar: "repeat-begin", endBar: "repeat-end", notes: phrase(rng, 4) }) },
  { id: "tenuto", name: "tenuto", glyph: "tenuto", meaning: "hold each note for its full value, with slight weight",
    note: "Italian for 'held'. The line asks for the whole length of the note, the opposite of staccato's dot.",
    spec: articulated("tenuto") },
  { id: "fermata", name: "pause (fermata)", glyph: "fermata", meaning: "hold the note longer than its written value",
    note: "Italian <i>fermata</i>, 'stop'. How long is the performer's choice; in concertos it once marked where the soloist improvised a cadenza.",
    spec: (rng) => {
      const notes = phrase(rng, 4);
      notes[3] = Object.assign({}, notes[3], { duration: "h", articulation: "fermata" });
      return { clef: "treble", timeSignature: "4/4", notes };
    } },
  { id: "voltas", name: "first- and second-time bars", meaning: "on the repeat, skip the 1st-time bar and play the 2nd-time bar",
    note: "From Italian <i>prima volta</i> and <i>seconda volta</i>, 'first time' and 'second time': two endings for one repeated passage.",
    spec: (rng) => {
      const n = phrase(rng, 4);
      const end = Object.assign({}, n[0], { duration: "h" });
      return { clef: "treble", timeSignature: "2/4", barlines: [1, 3], barStyles: { 3: "repeat-end" }, endBar: "final",
        voltas: [[2, 3, "1."], [4, 4, "2.", true]], notes: [...n, end] };
    } },
  { id: "pedal", name: "pedal marking", glyph: ["pedal", "pedal release"], meaning: "press the sustaining pedal, releasing where the bracket ends",
    note: "The right pedal lifts every damper, so strings keep sounding after the keys are released. <i>Ped.</i> marks where it goes down; the end of the bracket (or an asterisk) where it comes up.",
    spec: (rng) => ({ clef: "treble", notes: triads(rng), pedal: [[0, 3]] }) },
  { id: "staccatissimo", name: "staccatissimo", glyph: "staccatissimo", meaning: "play the notes very short and detached",
    note: "<i>Staccato</i> with the superlative '-issimo': the wedge asks for even shorter notes than the dot.",
    spec: articulated("staccatissimo") },
  { id: "marcato", name: "strong accent", glyph: "marcato", meaning: "play the note with a heavy accent, stronger than >",
    note: "Also called <i>marcato</i>, Italian for 'marked'. The upright wedge is a heavier accent than the sideways one.",
    spec: articulated("marcato", 2) },
  { id: "ottava", name: "8va (ottava)", glyph: "ottava", meaning: "play an octave higher than written",
    note: "Short for <i>all'ottava</i>, 'at the octave'. It spares the reader a ladder of ledger lines; the line shows how far it lasts. Below the notes (<i>8vb</i>) it means an octave lower.",
    spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4).map((n) => diatonicShift(n, 3)), ottava: [[0, 3]] }) },
  { id: "metronome", name: "metronome mark", meaning: "play at this many beats per minute",
    note: "A crotchet = 60 means sixty crotchet beats a minute, one each second. The number may follow <i>M.M.</i>, for Maelzel's Metronome, after the maker who patented the clockwork device in 1815.",
    spec: (rng) => ({ clef: "treble", timeSignature: "4/4", tempo: { duration: "q", bpm: pick(rng, [60, 72, 84, 96, 108, 120]) }, notes: phrase(rng, 4) }) },
  { id: "common", name: "common time", glyph: "common time", meaning: "count four crotchet beats in each bar, as in 4/4",
    note: "The C is not short for 'common'. Medieval notation drew a full circle for triple time and a broken one for duple time, and the broken circle survives as this sign.",
    spec: (rng) => ({ clef: "treble", timeSignature: "C", notes: phrase(rng, 4) }) },
  { id: "semistaccato", name: "semi-staccato", meaning: "play the notes slightly detached, less short than staccato",
    note: "Staccato dots under a slur: each note is gently separated from the next, halfway between smooth and short. Also called <i>mezzo-staccato</i>; a string player takes the group in one bow, stopping it slightly between notes.",
    spec: (rng) => ({ clef: "treble", notes: lowPhrase(rng, { articulation: "staccato" }), slurs: [[0, 3]] }) },
  { id: "allabreve", name: "alla breve sign", glyph: "alla breve", meaning: "count two minim beats in each bar, as in 2/2",
    note: "The line through the C halves the count: two minim beats in place of four crotchets, for music that moves quickly enough to feel in two. The name means 'at the breve': in older notation the beat fell on the breve rather than the shorter semibreve.",
    spec: (rng) => ({ clef: "treble", timeSignature: "C|", notes: phrase(rng, 4, () => ({ duration: "h" })), barlines: [1] }) },
  { id: "multirest", name: "multiple-bar rest", meaning: "rest for the number of whole bars shown",
    note: "One thick bar with a number stands in for a row of empty bars, so a player with a long wait counts the bars without reading page after page of rests.",
    spec: (rng) => ({ clef: "treble", timeSignature: pick(rng, ["2/4", "3/4", "4/4"]), multiRest: rng.int(2, 9) }) },
  { id: "upBow", name: "up bow", glyph: "up bow", meaning: "push the bow, moving from its tip towards the hand",
    note: "An up bow starts light at the tip and gathers weight as it nears the hand, so it suits an upbeat leading into a strong beat.",
    spec: articulated("upBow", 2) },
  { id: "downBow", name: "down bow", glyph: "down bow", meaning: "pull the bow, moving from the hand towards its tip",
    note: "A down bow starts at the heel, where the hand's weight sits, so it suits strong beats and the first note of a bar. A slur over several notes puts them all in the one stroke.",
    spec: articulated("downBow", 2) },
  { id: "arpeggio", name: "arpeggiation (spread chord)", glyph: "arpeggio", meaning: "spread the notes of the chord quickly, from the lowest upwards",
    note: "From Italian <i>arpa</i>, harp: the chord is rolled one note after another, the way a harpist sweeps the strings. The wavy line stands just before the chord.",
    spec: (rng) => ({ clef: "treble", notes: triads(rng, { arpeggio: true }) }) },
];

// The grade whose specification list first names each sign: the Signs lists
// for Grades 1 and 2, and the instrumental directions for Grades 4 and 5.
const SIGN_GRADES = {
  1: ["staccato", "accent", "slur", "tie", "cresc", "dim", "repeat", "fermata", "metronome", "common"],
  2: ["tenuto", "staccatissimo", "marcato", "ottava", "voltas", "semistaccato", "allabreve", "multirest"],
  4: ["upBow", "downBow"],
  5: ["pedal", "arpeggio"],
};
const gradeOf = new Map(Object.entries(SIGN_GRADES).flatMap(([g, ids]) => ids.map((id) => [id, +g])));
SIGNS.forEach((s) => { s.lvl = gradeOf.get(s.id) ?? Infinity; });

const api = { SIGNS, SIGN_GRADES };

export default api;
