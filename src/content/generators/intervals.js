/* content/generators/intervals.js - question generators for the intervals
 * strand: tones and semitones, interval number and quality, compound intervals
 * and inversion.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const audio = () => global.MTT.audio;
  const P = global.MTT.contentParts;
  const { pick, choices, tieredChoices, taggedChoices, staffBlock, kbBlock, a11y, keyName, aOrAn,
    EDITOR_RANGE, buildIntervalQ, pickKeyAndMode, pickScopeKey } = P.helpers;
  const inKey = (q, key, mode) => Object.assign(q, { meta: { ...q.meta, key, mode } });
  const SCOPE = global.MTT.curriculum.WRITTEN_SCOPE;

  function intervalContrast(iv) {
    const noun = M.ordinal(iv.number);
    if ([1, 4, 5, 8].indexOf(M.simpleNumber(iv.number)) !== -1) {
      if (iv.quality === "perfect") return `These intervals are called <b>'perfect'</b> because medieval theorists considered them the purest consonances - they arise from the simplest frequency ratios (2:1, 3:2, 4:3) and were stable enough to close a phrase. A semitone wider gives an <b>augmented ${noun}</b>; a semitone narrower, a <b>diminished ${noun}</b>.`;
      if (iv.quality === "augmented") return `<b>Augmented</b> means enlarged: this ${noun} has been stretched a semitone beyond its perfect form. Narrow it by a semitone and it becomes a <b>perfect ${noun}</b>.`;
      return `<b>Diminished</b> means made smaller: this ${noun} has been shrunk a semitone below its perfect form. Widen it by a semitone and it becomes a <b>perfect ${noun}</b>.`;
    }
    if (iv.quality === "major") {
      if (iv.number === 2) return `A major 2nd is a whole step (2 semitones) - the standard step size. It appears between the tonic and 2nd degree of every major <i>and</i> natural minor scale (e.g. C to D in C major or C minor). A semitone narrower gives a <b>minor 2nd</b>; wider, an <b>augmented 2nd</b>.`;
      const exNote = { 3: "E", 6: "A", 7: "B" }[iv.number];
      return `In a major scale, the 3rd, 6th, and 7th above the tonic are all major - that is where these quality names come from. A <b>major ${noun}</b> is the ${noun} as it appears above the tonic in a major scale${exNote ? ` (e.g. C to ${exNote} in C major)` : ""}. A semitone narrower gives a <b>minor ${noun}</b>; wider, an <b>augmented ${noun}</b>.`;
    }
    if (iv.quality === "minor") {
      if (iv.number === 2) return `A minor 2nd is a half step (1 semitone) - the smallest interval in Western music. Unlike the 3rd, 6th, and 7th, the minor 2nd does not appear between the tonic and 2nd degree of any major or minor scale; 'minor' simply marks it as the smaller of the two step sizes. A semitone wider gives a <b>major 2nd</b>; narrower, a <b>diminished 2nd</b>.`;
      const exNote = { 3: "E♭", 6: "A♭", 7: "B♭" }[iv.number];
      return `In a natural minor scale, the 3rd, 6th, and 7th above the tonic are all minor - that is where these quality names come from. A <b>minor ${noun}</b> is the ${noun} as it appears above the tonic in a minor scale${exNote ? ` (e.g. C to ${exNote} in C minor)` : ""}. A semitone wider gives a <b>major ${noun}</b>; narrower, a <b>diminished ${noun}</b>.`;
    }
    if (iv.quality === "augmented") return `<b>Augmented</b> means enlarged: this ${noun} has been stretched a semitone beyond its major form. Narrow it by a semitone and it becomes a <b>major ${noun}</b>.`;
    return `<b>Diminished</b> means made smaller: this ${noun} has been shrunk a semitone below its minor form. Widen it by a semitone and it becomes a <b>minor ${noun}</b>.`;
  }

  const INTERVAL_NAME_POOL = [
    "minor 2nd", "major 2nd", "minor 3rd", "major 3rd", "perfect 4th", "augmented 4th",
    "diminished 5th", "perfect 5th", "minor 6th", "major 6th", "minor 7th", "major 7th", "perfect octave",
  ];

  const TS_PAIRS = [
    ["E", "F", "semitone"], ["B", "C", "semitone"], ["C", "D", "tone"], ["F", "G", "tone"],
    ["G", "A", "tone"], ["A", "B", "tone"], ["D", "E", "tone"], ["C", "C#", "semitone"], ["F", "F#", "semitone"],
    ["E", "F#", "tone"], ["B", "C#", "tone"], ["Bb", "C", "tone"], ["A", "Bb", "semitone"], ["F#", "G", "semitone"],
  ];
  function toneSemitoneQuestion(rng) {
    const [a, b, ans] = pick(rng, TS_PAIRS);
    const aBase = a[0], bBase = b[0];
    const noteA = M.parseSpelled(a, 4);
    // If b's letter wraps around below a (e.g. B→C), it lives in the next octave.
    const noteB = M.parseSpelled(b, M.LETTERS.indexOf(bBase) < M.LETTERS.indexOf(aBase) ? 5 : 4);
    const spec = { clef: "treble", notes: [noteA, noteB], accidentals: "all" };
    return {
      prompt: `Is the distance from <b>${a}</b> up to <b>${b}</b> a tone or a semitone?`,
      choices: choices(rng, ans, ["tone", "semitone"]),
      answer: ans,
      explanation: `${a} up to ${b} is a <b>${ans}</b> - ${ans === "semitone" ? "the smallest step, one key on the piano" : "two semitones"}.` + staffBlock(spec) + kbBlock([M.spelledToMidi(noteA), M.spelledToMidi(noteB)]),
      audio: () => audio().sequence([noteA, noteB]),
    };
  }

  // Interval-number choices led by the steps-between count and the semitone count.
  function intervalNumberChoices(rng, number, semitones) {
    const pool = ["2nd", "3rd", "4th", "5th", "6th", "7th", "octave", "unison"];
    const answer = M.ordinal(number);
    const tagged = [];
    if (number > 1) tagged.push([M.ordinal(number - 1), "interval-exclusive-count"]);
    if (semitones >= 1 && semitones <= 8 && semitones !== number) tagged.push([M.ordinal(semitones), "interval-semitone-count"]);
    const { choices: list, distractors } = taggedChoices(rng, answer, tagged, pool);
    return { choices: list, answer, meta: { type: "intervalNumber", number, semitones, distractors } };
  }

  // Minor keys use the harmonic form.
  function intervalNumberQuestion(rng, majors, minors = []) {
    const { key, mode } = pickKeyAndMode(rng, majors, minors);
    const sc = M.scale(key, mode === "minor" ? "harmonicMinor" : "major");
    const top = pick(rng, sc.slice(1));
    const iv = M.interval(sc[0], top);
    const correct = M.ordinal(iv.number);
    const spec = { clef: "treble", notes: [sc[0], top] };
    return inKey({
      prompt: `What is the <b>interval number</b> from <b>${M.spelledName(sc[0])}</b> up to <b>${M.spelledName(top)}</b>? (count the letter names)` + staffBlock(spec),
      a11yText: a11y(`Interval number from ${M.spelledName(sc[0], { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
      ...intervalNumberChoices(rng, iv.number, M.spelledToMidi(top) - M.spelledToMidi(sc[0])),
      explanation: `Counting ${M.spelledName(sc[0])} as 1, up to ${M.spelledName(top)} is ${iv.number} letter names - ${correct === "octave" || correct === "unison" ? "an " + correct : "a " + correct}. The number counts letter names; sharps and flats change the <i>quality</i>, not the number.`,
      audio: () => audio().sequence([sc[0], top]),
    }, key, mode);
  }

  function intervalQuestion(rng) {
    const { key, mode } = pickScopeKey(rng, 3);
    const sc = M.scale(key, mode === "minor" ? "naturalMinor" : "major");
    const top = pick(rng, sc.slice(1));
    return inKey(nameIntervalQuestion(sc[0], top, choices(rng, M.interval(sc[0], top).name, INTERVAL_NAME_POOL)), key, mode);
  }
  function nameIntervalQuestion(low, high, offered, note = "") {
    const iv = M.interval(low, high);
    const spec = { clef: "treble", notes: [low, high] };
    return {
      prompt: `Name the interval from <b>${M.spelledName(low)}</b> up to <b>${M.spelledName(high)}</b>.` + staffBlock(spec),
      a11yText: a11y(`Name the interval from ${M.spelledName(low, { unicode: false })} up to ${M.spelledName(high, { unicode: false })}.`, spec),
      choices: offered,
      answer: iv.name,
      explanation: `${M.spelledName(low)} up to ${M.spelledName(high)} spans ${iv.number} letter names and ${M.semitoneCount(iv.semitones)}, making it ${aOrAn(iv.name)} <b>${iv.name}</b>.${note} ${intervalContrast(iv)}`,
      audio: () => audio().sequence([low, high]),
      meta: { type: "interval", number: iv.number, quality: iv.quality },
    };
  }

  // Grade 4 measures between any two notes of a key, not only up from the
  // tonic, so the minor forms supply the augmented 2nd and 5th and the
  // diminished 4th and 7th, and the major scale the augmented 4th and
  // diminished 5th.
  const G4_FORMS = {
    major: [["major", "major"]],
    minor: [["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic minor (ascending)"], ["naturalMinor", "natural minor"]],
  };
  const G4_INTERVAL_POOL = [...INTERVAL_NAME_POOL, "augmented 2nd", "diminished 4th", "augmented 5th", "diminished 7th"];
  const isAltered = (iv) => iv.quality === "augmented" || iv.quality === "diminished";
  const octaveDown = (n) => M.spelled(n.letter, n.accidental, n.octave - 1);
  const G4_ALTERED = G4_INTERVAL_POOL.filter((n) => /^(augmented|diminished) /.test(n));
  const G4_INTERVALS = [];
  [["minor", SCOPE[4].minorKeys], ["major", SCOPE[4].majorKeys]].forEach(([mode, keys]) => keys.forEach((key) => G4_FORMS[mode].forEach(([form, formLabel]) => {
    const sc = [...M.scale(key, form), ...M.scale(key, form, 5).slice(1)];
    for (let i = 0; i < 7; i++) {
      for (let j = i + 1; j < i + 7; j++) {
        let [low, high] = [sc[i], sc[j]];
        while (M.spelledToMidi(high) > EDITOR_RANGE.treble.maxMidi) [low, high] = [octaveDown(low), octaveDown(high)];
        G4_INTERVALS.push({ low, high, iv: M.interval(low, high), context: `${keyName(key)} ${formLabel}`, key, mode });
      }
    }
  })));
  // Nearly half the questions target one augmented or diminished interval,
  // picked evenly, so the major scale's tritone does not crowd out the
  // harmonic-minor ones.
  function g4DiatonicInterval(rng) {
    const want = rng.bool(0.45) ? pick(rng, G4_ALTERED) : null;
    return pick(rng, G4_INTERVALS.filter((x) => (want ? x.iv.name === want : !isAltered(x.iv))));
  }
  const sameNumber = (iv) => G4_INTERVAL_POOL.filter((n) => n.endsWith(" " + M.ordinal(iv.number)));

  function g4IntervalQuestion(rng) {
    const { low, high, iv, context, key, mode } = g4DiatonicInterval(rng);
    return inKey(nameIntervalQuestion(low, high, tieredChoices(rng, iv.name, [sameNumber(iv), G4_INTERVAL_POOL]), ` Both notes belong to ${context}.`), key, mode);
  }

  function buildG4IntervalQuestion(rng) {
    const { low, high, context, key, mode } = g4DiatonicInterval(rng);
    return inKey(buildIntervalQ(rng, low, high, context), key, mode);
  }

  // Full interval identification including augmented/diminished, from natural-ish
  // roots so spellings stay sane. The qualities come from constructing the upper
  // note with M.transpose, then re-deriving the name with M.interval.
  const G5_INTERVALS = [
    [2, "minor"], [2, "major"], [3, "minor"], [3, "major"],
    [4, "perfect"], [4, "augmented"], [5, "diminished"], [5, "perfect"],
    [6, "minor"], [6, "major"], [7, "minor"], [7, "major"], [8, "perfect"],
  ];
  // Simple intervals sit on a root in octave 4; compound ones start lower so
  // the upper note stays inside the treble editor's range.
  const G5_COMPOUND_ROOTS = ["A", "A#", "Bb", "B"].map((n) => [n, 3]).concat(["C", "C#", "Db", "D", "D#", "Eb"].map((n) => [n, 4]));
  const G5_COMPOUND_BUILDS = [
    [9, "minor"], [9, "major"], [10, "minor"], [10, "major"], [11, "perfect"], [12, "perfect"], [13, "minor"], [13, "major"],
  ];
  function buildG5IntervalQuestion(rng) {
    const compound = rng.bool(0.4);
    const [num, qual] = pick(rng, compound ? G5_COMPOUND_BUILDS : G5_INTERVALS);
    const root = compound
      ? M.parseSpelled(...pick(rng, G5_COMPOUND_ROOTS))
      : M.spelled(pick(rng, M.LETTERS), pick(rng, [-1, 0, 0, 1]), 4);
    return buildIntervalQ(rng, root, M.transpose(root, num, qual));
  }

  function intervalQualityQuestion(rng) {
    const root = M.parseSpelled(pick(rng, M.LETTERS), 4);
    const [num, qual] = pick(rng, G5_INTERVALS);
    const top = M.transpose(root, num, qual);
    const iv = M.interval(root, top);
    const spec = { clef: "treble", notes: [root, top] };
    return {
      prompt: `Name this interval (number <i>and</i> quality) from <b>${M.spelledName(root)}</b> up to <b>${M.spelledName(top)}</b>.` + staffBlock(spec),
      a11yText: a11y(`Name the interval from ${M.spelledName(root, { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
      choices: choices(rng, iv.name, INTERVAL_NAME_POOL),
      answer: iv.name,
      explanation: `${M.spelledName(root)} up to ${M.spelledName(top)} is ${iv.number} letter names and ${M.semitoneCount(iv.semitones)} - ${aOrAn(iv.name)} <b>${iv.name}</b>. ${intervalContrast(iv)}`,
      audio: () => audio().sequence([root, top]),
      meta: { type: "interval", number: iv.number, quality: iv.quality },
    };
  }

  // Compound intervals (greater than an octave).
  function compoundIntervalQuestion(rng) {
    const root = M.parseSpelled(pick(rng, ["C", "D", "E", "F", "G"]), 3);
    const [num, qual] = pick(rng, [[2, "major"], [3, "major"], [3, "minor"], [6, "major"], [7, "minor"]]);
    const top = M.transpose(root, num + 7, qual); // an octave higher
    const iv = M.interval(root, top);
    const simple = M.interval(root, M.transpose(root, num, qual));
    const spec = { clef: "treble", notes: [root, top] };
    return {
      prompt: `This interval is larger than an octave. Name it (as a compound interval) from <b>${M.spelledName(root)}</b> up to <b>${M.spelledName(top)}</b>.` + staffBlock(spec),
      a11yText: a11y(`Name this compound interval from ${M.spelledName(root, { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
      choices: choices(rng, iv.name, [
        simple.name, "major 9th", "minor 9th", "major 10th", "minor 10th", "perfect 11th", "perfect 12th", "major 13th",
      ]),
      answer: iv.name,
      explanation: `It spans ${iv.number} letter names - ${aOrAn(iv.name)} <b>${iv.name}</b>. Reduce it by an octave (7 letter names) and you get its simple form, ${aOrAn(simple.name)} <b>${simple.name}</b>.`,
      audio: () => audio().sequence([root, top]),
      meta: { type: "interval", number: iv.number, quality: iv.quality },
    };
  }

  // Interval inversion.
  function intervalInversionQuestion(rng) {
    const [num, qual] = pick(rng, G5_INTERVALS.filter(([n]) => n >= 2 && n <= 7));
    const original = qual + " " + M.ordinal(num);
    const inv = M.invertInterval(num, qual);
    // Concrete example rooted on C for the explanation staff.
    const exLow = M.parseSpelled("C", 4);
    const exHigh = M.transpose(exLow, num, qual);
    const exInvHigh = M.transpose(exHigh, inv.number, inv.quality);
    const spec1 = { clef: "treble", notes: [exLow, exHigh], label: `${original}: C up to ${M.spelledName(exHigh)}` };
    const spec2 = { clef: "treble", notes: [exHigh, exInvHigh], label: `${inv.name}: ${M.spelledName(exHigh)} up to ${M.spelledName(exInvHigh)}` };
    const qualityRule = qual === inv.quality
      ? [`a ${qual} interval stays ${qual}`, "A perfect interval and its inversion together fill the octave exactly, so neither gains or loses a semitone."]
      : [`the quality flips (${qual} becomes ${inv.quality})`, "Quality flips because inverting turns a major interval's extra semitone into a deficit, and vice versa."];
    return {
      prompt: `What is the <b>inversion</b> of ${aOrAn(original)} <b>${original}</b>?`,
      choices: choices(rng, inv.name, INTERVAL_NAME_POOL),
      answer: inv.name,
      explanation: `Invert ${aOrAn(original)} ${original} and you get ${aOrAn(inv.name)} <b>${inv.name}</b>: the numbers add up to 9 (${num} + ${inv.number}), and ${qualityRule[0]}. The sum-to-9 rule follows from the octave: both intervals together span 8 letter-names (C to C), but the shared boundary note is counted in both, so ${num} + ${inv.number} = 8 + 1 = 9. ${qualityRule[1]}`
        + `<div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-top:10px">`
        + `<div><div class="muted" style="font-size:.82rem;margin-bottom:2px">${original}</div>${staffBlock(spec1)}</div>`
        + `<div><div class="muted" style="font-size:.82rem;margin-bottom:2px">inverted → ${inv.name}</div>${staffBlock(spec2)}</div>`
        + `</div>`,
      meta: { type: "interval", number: inv.number, quality: inv.quality },
    };
  }

  const api = { toneSemitoneQuestion, intervalNumberQuestion, intervalQuestion,
    g4IntervalQuestion, buildG4IntervalQuestion, buildG5IntervalQuestion, intervalQualityQuestion,
    compoundIntervalQuestion, intervalInversionQuestion };

  Object.assign(P.generators, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
