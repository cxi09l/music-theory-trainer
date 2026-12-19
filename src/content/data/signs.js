/* content/data/signs.js - the notation signs, each with a recipe for drawing it
 * in a short phrase.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const P = global.MTT.contentParts;
  const { pick, diatonicShift, phrase, tieSpec } = P.helpers;

  const articulated = (articulation, every = 1) => (rng) =>
    ({ clef: "treble", notes: phrase(rng, 4, (i) => (i % every === 0 ? { articulation } : {})) });
  const SIGNS = [
    { id: "staccato", name: "staccato", glyph: "staccato", lvl: 1, meaning: "play the notes short and detached",
      note: "Italian for 'detached'. The dot shortens the sound, not the beat: the next note still starts on time.",
      spec: articulated("staccato") },
    { id: "accent", name: "accent", glyph: "accent", lvl: 1, meaning: "play the note with extra emphasis",
      note: "From Latin <i>accentus</i>, 'added to the song': the wedge opens like a small hairpin, a burst of extra weight that dies away.",
      spec: articulated("accent", 2) },
    { id: "slur", name: "slur", lvl: 1, meaning: "play the notes smoothly, joined in one gesture",
      note: "A slur joins <b>different</b> notes into one smooth gesture: one bow stroke for strings, one breath for wind, legato for keyboard. A tie looks the same but joins two notes of the <b>same</b> pitch.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), slurs: [[0, 3]] }) },
    { id: "tie", name: "tie", lvl: 1, meaning: "hold the note for both values without playing it again",
      note: "A tie joins two notes of the <b>same</b> pitch into one sound, usually because the length crosses a bar line or cannot be written as a single note value.",
      spec: (rng) => tieSpec(rng) },
    { id: "cresc", name: "crescendo hairpin", glyph: "crescendo hairpin", lvl: 1, meaning: "gradually get louder",
      note: "The opening wedge widens as the sound grows, and shows exactly where the change starts and ends, which the word <i>cresc.</i> cannot.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), hairpins: [[0, 3, "cresc"]] }) },
    { id: "dim", name: "diminuendo hairpin", glyph: "diminuendo hairpin", lvl: 1, meaning: "gradually get quieter",
      note: "The closing wedge narrows as the sound fades: the sign for <i>diminuendo</i> or <i>decrescendo</i>.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), hairpins: [[0, 3, "dim"]] }) },
    { id: "repeat", name: "repeat marks", glyph: ["start repeat", "end repeat"], lvl: 1, meaning: "play the music between the marks twice",
      note: "The dots face the music to be repeated. With no start mark, go back to the beginning. Dance forms played each half twice, and the marks save writing the music out again.",
      spec: (rng) => ({ clef: "treble", timeSignature: "2/4", barlines: [1], startBar: "repeat-begin", endBar: "repeat-end", notes: phrase(rng, 4) }) },
    { id: "tenuto", name: "tenuto", glyph: "tenuto", lvl: 2, meaning: "hold each note for its full value, with slight weight",
      note: "Italian for 'held'. The line asks for the whole length of the note, the opposite of staccato's dot.",
      spec: articulated("tenuto") },
    { id: "fermata", name: "pause (fermata)", glyph: "fermata", lvl: 2, meaning: "hold the note longer than its written value",
      note: "Italian <i>fermata</i>, 'stop'. How long is the performer's choice; in concertos it once marked where the soloist improvised a cadenza.",
      spec: (rng) => {
        const notes = phrase(rng, 4);
        notes[3] = Object.assign({}, notes[3], { duration: "h", articulation: "fermata" });
        return { clef: "treble", timeSignature: "4/4", notes };
      } },
    { id: "voltas", name: "first- and second-time bars", lvl: 2, meaning: "on the repeat, skip the 1st-time bar and play the 2nd-time bar",
      note: "From Italian <i>prima volta</i> and <i>seconda volta</i>, 'first time' and 'second time': two endings for one repeated passage.",
      spec: (rng) => {
        const n = phrase(rng, 4);
        const end = Object.assign({}, n[0], { duration: "h" });
        return { clef: "treble", timeSignature: "2/4", barlines: [1, 3], barStyles: { 3: "repeat-end" }, endBar: "final",
          voltas: [[2, 3, "1."], [4, 4, "2.", true]], notes: [...n, end] };
      } },
    { id: "pedal", name: "pedal marking", glyph: ["pedal", "pedal release"], lvl: 2, meaning: "press the sustaining pedal, releasing where the bracket ends",
      note: "The right pedal lifts every damper, so strings keep sounding after the keys are released. <i>Ped.</i> marks where it goes down; the end of the bracket (or an asterisk) where it comes up.",
      spec: (rng) => {
        const root = pick(rng, [["C", 4], ["D", 4], ["F", 4], ["G", 4]]);
        const r = M.spelled(root[0], 0, root[1]);
        const a = [r, diatonicShift(r, 2), diatonicShift(r, 4)];
        return { clef: "treble", notes: [a, a.map((x) => diatonicShift(x, 1)), a.map((x) => diatonicShift(x, -1)), a], pedal: [[0, 3]] };
      } },
    { id: "staccatissimo", name: "staccatissimo", glyph: "staccatissimo", lvl: 3, meaning: "play the notes very short and detached",
      note: "<i>Staccato</i> with the superlative '-issimo': the wedge asks for even shorter notes than the dot.",
      spec: articulated("staccatissimo") },
    { id: "marcato", name: "marcato", glyph: "marcato", lvl: 3, meaning: "play the note with a strong accent, stronger than >",
      note: "Italian for 'marked'. The upright wedge is a heavier accent than the sideways one.",
      spec: articulated("marcato", 2) },
    { id: "ottava", name: "8va (ottava)", glyph: "ottava", lvl: 3, meaning: "play an octave higher than written",
      note: "Short for <i>all'ottava</i>, 'at the octave'. It spares the reader a ladder of ledger lines; the line shows how far it lasts. Below the notes (<i>8vb</i>) it means an octave lower.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4).map((n) => diatonicShift(n, 3)), ottava: [[0, 3]] }) },
  ];

  const api = { SIGNS };

  Object.assign(P.data, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
