/* content/data/ornaments.js - the ornaments: names, origins, signs and the
 * notes each plays.
 */

// `shape` is the realisation in diatonic steps from the written note; `sign`
// is how the staff draws it (an ornament sign, or a grace note `step` away).
const ORNAMENTS = [
  { name: "trill", desc: "a rapid alternation between the written note and the note above", ety: "from Italian <i>trillo</i>, a warble",
    shape: [0, 1, 0, 1, 0, 1, 0], sign: { ornament: "trill" }, looks: "the letters <b>tr</b> above the note" },
  { name: "upper mordent", desc: "a single quick alternation with the note above, then back", ety: "from Italian <i>mordere</i>, to bite - it 'bites' at the note",
    shape: [0, 1, 0], sign: { ornament: "upperMordent" }, looks: "a short zigzag above the note" },
  { name: "lower mordent", desc: "a single quick alternation with the note below, then back", ety: "from Italian <i>mordere</i>, to bite",
    shape: [0, -1, 0], sign: { ornament: "lowerMordent" }, looks: "a short zigzag with a vertical stroke through it" },
  { name: "turn", desc: "the note above, the written note, the note below, then the note again", alias: "<i>gruppetto</i>, a 'little group'",
    shape: [1, 0, -1, 0], sign: { ornament: "turn" }, looks: "a sideways S above the note" },
  { name: "acciaccatura", desc: "a very quick 'crushed' grace note just before the main note", ety: "from Italian <i>acciaccare</i>, to crush",
    shape: [-1, 0], sign: { grace: true, slash: true }, looks: "a small grace note with a stroke through its stem" },
  { name: "appoggiatura", desc: "a leaning grace note that takes part of the main note's value", ety: "from Italian <i>appoggiare</i>, to lean",
    shape: [1, 0], sign: { grace: true }, looks: "a small grace note with no stroke" },
];
const ORNAMENT_HISTORY = "In the Baroque period singers and players were expected to decorate melodies themselves, and much of this was improvised rather than written. Signs let composers ask for particular decorations, though exactly how each was played varied by country and period.";

const api = { ORNAMENTS, ORNAMENT_HISTORY };

export default api;
