/* content/data/chords.js - cadences, figured-bass positions and suspensions,
 * and the seventh, chromatic and augmented-sixth chords.
 */
(function (global) {
  "use strict";

  const P = global.MTT.contentParts;

  const CADENCES = [
    { name: "perfect", prog: [5, 1], why: "V to I - the strongest, most final close", nameNote: "Called 'perfect' because it ends on the tonic (I) approached from the dominant (V) - the most conclusive close available. Its strongest form, and the one written-theory questions use, has both chords in root position; inverting either chord weakens the close but it is still a perfect cadence." },
    { name: "plagal", prog: [4, 1], why: "IV to I - the gentle 'Amen' close", nameNote: "Called 'plagal' from Greek <i>plagios</i> (oblique) - it was the standard 'Amen' cadence in church music, approaching the tonic from the subdominant below rather than the dominant above, so it feels quieter and less forceful." },
    { name: "imperfect", prog: [1, 5], why: "ends ON chord V - it sounds unfinished, expecting more", nameNote: "Called 'imperfect' because ending on V is the opposite of landing on the tonic - it leaves the music hanging, waiting for a reply." },
    { name: "interrupted", prog: [5, 6], why: "V leads not to I but to vi - the expected resolution is 'interrupted'", nameNote: "Called 'interrupted' because the ear expects V to resolve to I, but instead it goes to vi - the expected cadence is cut short." },
  ];
  const FIGURED = [
    { fig: "5/3 (or no figure)", inv: "root-position triad" },
    { fig: "6 (or 6/3)", inv: "first-inversion triad" },
    { fig: "6/4", inv: "second-inversion triad" },
    { fig: "7", inv: "root-position 7th chord" },
    { fig: "6/5", inv: "first-inversion 7th chord" },
    { fig: "4/3", inv: "second-inversion 7th chord" },
    { fig: "4/2 (or 2)", inv: "third-inversion 7th chord" },
  ];

  // Suspensions figured by held-interval and its downward step of resolution.
  const SUSPENSIONS = [
    { fig: "4-3", desc: "a 4th above the bass, held over then resolving down by step to the 3rd" },
    { fig: "7-6", desc: "a 7th above the bass, held over then resolving down by step to the 6th" },
    { fig: "9-8", desc: "a 9th above the bass, held over then resolving down by step to the octave" },
  ];

  // Diatonic 7th chords of a major key. The secondary 7ths are all of these
  // except the dominant 7th (V7).
  const DIATONIC_SEVENTHS = [
    { degree: 1, label: "Imaj7", degName: "tonic", quality: "major 7th", make: "a major triad with a major 7th" },
    { degree: 2, label: "ii7", degName: "supertonic", quality: "minor 7th", make: "a minor triad with a minor 7th" },
    { degree: 3, label: "iii7", degName: "mediant", quality: "minor 7th", make: "a minor triad with a minor 7th" },
    { degree: 4, label: "IVmaj7", degName: "subdominant", quality: "major 7th", make: "a major triad with a major 7th" },
    { degree: 5, label: "V7", degName: "dominant", quality: "dominant 7th", make: "a major triad with a minor 7th" },
    { degree: 6, label: "vi7", degName: "submediant", quality: "minor 7th", make: "a minor triad with a minor 7th" },
    { degree: 7, label: "viiø7", degName: "leading note", quality: "half-diminished 7th", make: "a diminished triad with a minor 7th" },
  ];

  const CHROMATIC_CHORDS = [
    { name: "diminished 7th", desc: "four notes stacked in minor 3rds, often built on the leading note (vii°7), very tense", why: "stacking equal minor 3rds makes it symmetrical - it divides the octave into four equal parts, so it has no clear root and the same four notes can resolve to several different keys, which is exactly why composers use it to pivot between distant keys" },
    { name: "Neapolitan 6th", desc: "a major triad on the flattened supertonic (♭II), usually in first inversion, with a pre-dominant function", why: "flattening the supertonic puts a strong major chord a semitone above the tonic; in first inversion its bass (the subdominant) rises a step to the dominant while the flattened supertonic sinks toward the leading note, giving the dark colour and the pull toward V" },
    { name: "supertonic 7th", desc: "a 7th chord built on the second degree (ii7), often leading to V", why: "its notes overlap heavily with IV but its root lies a 5th above V, so it sets up the dominant with an even stronger root-motion pull" },
    { name: "dominant 7th", desc: "a major triad on the dominant with a minor 7th added (V7), resolving to the tonic", why: "the added 7th forms a tritone with the chord's 3rd, and that tritone's inward resolution is what drives the chord home to the tonic" },
  ];

  const AUG_SIXTHS = [
    { name: "Italian 6th", desc: "augmented 6th + a major 3rd above the bass (three notes)", why: "the leanest of the three - it doubles the 3rd to fill out four-part texture" },
    { name: "French 6th", desc: "augmented 6th + major 3rd + augmented 4th above the bass", why: "the extra augmented 4th adds a second tritone, giving its distinctive tense, whole-tone-flavoured sound" },
    { name: "German 6th", desc: "augmented 6th + major 3rd + perfect 5th above the bass (enharmonically a dominant 7th)", why: "the added perfect 5th makes it sound exactly like a dominant 7th, so it needs careful voice-leading to dodge the parallel 5ths that would otherwise appear as it resolves" },
  ];

  const api = { CADENCES, FIGURED, SUSPENSIONS, DIATONIC_SEVENTHS, CHROMATIC_CHORDS, AUG_SIXTHS };

  Object.assign(P.data, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
