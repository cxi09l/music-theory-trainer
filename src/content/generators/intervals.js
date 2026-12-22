/* content/generators/intervals.js - question generators for the intervals
 * strand: tones and semitones, interval number and quality, compound intervals
 * and inversion.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";

const { pick, choices, tieredChoices, taggedChoices, staffBlock, kbBlock, a11y, keyName, aOrAn, cap, notePair, withNotes } = helpers;
const { EDITOR_RANGE, buildIntervalQ, pickGradeKey, pickInScope, intervalAboveTonic, KEY_FORMS } = buildTasks;
const inKey = (q, key, mode, ...about) => Object.assign(q, { meta: { ...q.meta, key, mode, ...(about.length ? { about } : {}) } });
const SCOPE = curriculum.WRITTEN_SCOPE;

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

const numberOf = (name) => M.parseIntervalName(name).number;
const sameNumber = (name, pool) => pool.filter((n) => numberOf(n) === numberOf(name));
// Choices for naming an interval: the other qualities of its number first.
const intervalChoices = (rng, name, pool) => tieredChoices(rng, name, [sameNumber(name, pool), pool]);

// How wide a picked interval is, to compare with the one asked about.
function widthNote(name) {
  const { number, quality } = M.parseIntervalName(name);
  return `${cap(aOrAn(name))} <b>${name}</b> spans ${number} letter names and ${M.semitoneCount(M.intervalSemitones(number, quality))}.`;
}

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
    audio: () => audio.sequence([noteA, noteB]),
  };
}

// Interval-number choices led by the steps-between count and the semitone count.
function intervalNumberChoices(rng, number, semitones) {
  const pool = SCOPE[1].intervalNumbers;
  const answer = M.ordinal(number);
  const tagged = [[M.ordinal(number - 1), "interval-exclusive-count"], [M.ordinal(semitones), "interval-semitone-count"]]
    .filter(([c]) => c !== answer && pool.includes(c));
  const { choices: list, distractors } = taggedChoices(rng, answer, tagged, pool);
  return { choices: list, answer, meta: { type: "intervalNumber", number, semitones, distractors } };
}

// Minor keys use the harmonic form.
function intervalNumberQuestion(rng, grade) {
  const { key, mode } = pickGradeKey(rng, grade);
  const sc = M.keyScale(key, mode);
  const top = pick(rng, sc.slice(1));
  const iv = M.interval(sc[0], top);
  const correct = M.ordinal(iv.number);
  const spec = { clef: "treble", notes: [sc[0], top] };
  return inKey(withNotes({
    prompt: `What is the <b>interval number</b> from <b>${M.spelledName(sc[0])}</b> up to <b>${M.spelledName(top)}</b>? (count the letter names)` + staffBlock(spec),
    a11yText: a11y(`Interval number from ${M.spelledName(sc[0], { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
    ...intervalNumberChoices(rng, iv.number, M.spelledToMidi(top) - M.spelledToMidi(sc[0])),
    explanation: `Counting ${M.spelledName(sc[0])} as 1, up to ${M.spelledName(top)} is ${iv.number} letter names - ${correct === "octave" || correct === "unison" ? "an " + correct : "a " + correct}. The number counts letter names; sharps and flats change the <i>quality</i>, not the number.`,
    audio: () => audio.sequence([sc[0], top]),
  }, (c) => {
    const n = M.fromDiatonic(M.diatonic(sc[0]) + M.parseOrdinal(c) - 1);
    return `${cap(aOrAn(c))} <b>${c}</b> up from ${sc[0].letter} reaches ${n.letter}.`;
  }), key, mode, notePair(sc[0], top));
}

function intervalQuestion(rng) {
  const { key, mode, low, high } = intervalAboveTonic(rng, 3);
  return inKey(nameIntervalQuestion(low, high, intervalChoices(rng, M.interval(low, high).name, SCOPE[3].intervals)), key, mode);
}
function nameIntervalQuestion(low, high, offered, note = "") {
  const iv = M.interval(low, high);
  const spec = { clef: "treble", notes: [low, high] };
  return withNotes({
    prompt: `Name the interval from <b>${M.spelledName(low)}</b> up to <b>${M.spelledName(high)}</b>.` + staffBlock(spec),
    a11yText: a11y(`Name the interval from ${M.spelledName(low, { unicode: false })} up to ${M.spelledName(high, { unicode: false })}.`, spec),
    choices: offered,
    answer: iv.name,
    explanation: `${M.spelledName(low)} up to ${M.spelledName(high)} spans ${iv.number} letter names and ${M.semitoneCount(iv.semitones)}, making it ${aOrAn(iv.name)} <b>${iv.name}</b>.${note} ${intervalContrast(iv)}`,
    audio: () => audio.sequence([low, high]),
    meta: { type: "interval", number: iv.number, quality: iv.quality, about: [notePair(low, high)] },
  }, widthNote);
}

// Grade 4 measures between any two notes of a key, not only up from the
// tonic, so the minor forms supply the augmented 2nd and 5th and the
// diminished 4th and 7th, and the major scale the augmented 4th and
// diminished 5th.
const octaveDown = (n) => M.spelled(n.letter, n.accidental, n.octave - 1);
function fitTreble(low, high) {
  while (M.spelledToMidi(high) > EDITOR_RANGE.treble.maxMidi) [low, high] = [octaveDown(low), octaveDown(high)];
  return [low, high];
}
const G4_BY_NAME = new Map(SCOPE[4].intervals.map((name) => [name, []]));
[["minor", SCOPE[4].minorKeys], ["major", SCOPE[4].majorKeys]].forEach(([mode, keys]) => keys.forEach((key) => KEY_FORMS[mode].forEach(([form, formLabel]) => {
  const sc = [...M.scale(key, form), ...M.scale(key, form, 5).slice(1)];
  for (let i = 0; i < 7; i++) {
    for (let j = i + 1; j <= i + 7; j++) {
      const [low, high] = fitTreble(sc[i], sc[j]);
      const iv = M.interval(low, high);
      if (G4_BY_NAME.has(iv.name)) G4_BY_NAME.get(iv.name).push({ low, high, iv, context: `${keyName(key)} ${formLabel}`, key, mode });
    }
  }
})));
// The name comes first, then a key and pair of notes that give it, so the
// intervals every scale holds many times do not crowd out the rarer ones.
function g4DiatonicInterval(rng) {
  return pick(rng, G4_BY_NAME.get(pickInScope(rng, 4, "intervals")));
}

function g4IntervalQuestion(rng) {
  const { low, high, iv, context, key, mode } = g4DiatonicInterval(rng);
  return inKey(nameIntervalQuestion(low, high, intervalChoices(rng, iv.name, SCOPE[4].intervals), ` Both notes belong to ${context}.`), key, mode);
}

function buildG4IntervalQuestion(rng) {
  const { low, high, context, key, mode } = g4DiatonicInterval(rng);
  return inKey(buildIntervalQ(rng, low, high, context), key, mode);
}

// Grade 5 names any interval, simple or compound, from any note: here the
// key notes of its keys. A root whose upper note would need more than a
// double sharp or flat, or that cannot sit in the treble editor's range with
// its upper note, is left out.
const isCompound = (name) => numberOf(name) > 8;
const isSimple = (name) => !isCompound(name);
const G5_SIMPLE = SCOPE[5].intervals.filter(isSimple);
const G5_COMPOUND = SCOPE[5].intervals.filter(isCompound);
const G5_ROOTS = [...new Set([...SCOPE[5].majorKeys, ...SCOPE[5].minorKeys])].map((key) => M.parseSpelled(key, 4));
const G5_PAIRS = new Map(SCOPE[5].intervals.map((name) => {
  const { number, quality } = M.parseIntervalName(name);
  const pairs = G5_ROOTS.map((root) => fitTreble(root, M.transpose(root, number, quality)))
    .filter(([low, high]) => Math.abs(high.accidental) <= 2 && M.spelledToMidi(low) >= EDITOR_RANGE.treble.minMidi);
  if (!pairs.length) throw new Error("No Grade 5 root gives a " + name);
  return [name, pairs];
}));
function g5Interval(rng, keep) {
  const [low, high] = pick(rng, G5_PAIRS.get(pickInScope(rng, 5, "intervals", keep)));
  return { low, high };
}

function buildG5IntervalQuestion(rng) {
  const { low, high } = g5Interval(rng);
  return buildIntervalQ(rng, low, high);
}

function intervalQualityQuestion(rng) {
  const { low: root, high: top } = g5Interval(rng, isSimple);
  const iv = M.interval(root, top);
  const spec = { clef: "treble", notes: [root, top] };
  return withNotes({
    prompt: `Name this interval (number <i>and</i> quality) from <b>${M.spelledName(root)}</b> up to <b>${M.spelledName(top)}</b>.` + staffBlock(spec),
    a11yText: a11y(`Name the interval from ${M.spelledName(root, { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
    choices: intervalChoices(rng, iv.name, G5_SIMPLE),
    answer: iv.name,
    explanation: `${M.spelledName(root)} up to ${M.spelledName(top)} is ${iv.number} letter names and ${M.semitoneCount(iv.semitones)} - ${aOrAn(iv.name)} <b>${iv.name}</b>. ${intervalContrast(iv)}`,
    audio: () => audio.sequence([root, top]),
    meta: { type: "interval", number: iv.number, quality: iv.quality, about: [notePair(root, top)] },
  }, widthNote);
}

// Compound intervals (greater than an octave). The simple interval an octave
// smaller is the likeliest slip, so it is always offered.
function compoundIntervalQuestion(rng) {
  const { low: root, high: top } = g5Interval(rng, isCompound);
  const iv = M.interval(root, top);
  const simple = M.interval(root, octaveDown(top));
  const spec = { clef: "treble", notes: [root, top] };
  return withNotes({
    prompt: `This interval is larger than an octave. Name it (as a compound interval) from <b>${M.spelledName(root)}</b> up to <b>${M.spelledName(top)}</b>.` + staffBlock(spec),
    a11yText: a11y(`Name this compound interval from ${M.spelledName(root, { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
    choices: tieredChoices(rng, iv.name, [[simple.name], sameNumber(iv.name, G5_COMPOUND), G5_COMPOUND]),
    answer: iv.name,
    explanation: `It spans ${iv.number} letter names - ${aOrAn(iv.name)} <b>${iv.name}</b>. Reduce it by an octave (7 letter names) and you get its simple form, ${aOrAn(simple.name)} <b>${simple.name}</b>.`,
    audio: () => audio.sequence([root, top]),
    meta: { type: "interval", number: iv.number, quality: iv.quality, about: [notePair(root, top)] },
  }, widthNote);
}

// Interval inversion, for the simple intervals whose inversion Grade 5 also
// names.
const invertible = (name) => {
  const { number, quality } = M.parseIntervalName(name);
  return number < 8 && G5_SIMPLE.includes(M.invertInterval(number, quality).name);
};
function intervalInversionQuestion(rng) {
  const { number: num, quality: qual } = M.parseIntervalName(pickInScope(rng, 5, "intervals", invertible));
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
  return withNotes({
    prompt: `What is the <b>inversion</b> of ${aOrAn(original)} <b>${original}</b>?`,
    choices: intervalChoices(rng, inv.name, G5_SIMPLE),
    answer: inv.name,
    explanation: `Invert ${aOrAn(original)} ${original} and you get ${aOrAn(inv.name)} <b>${inv.name}</b>: the numbers add up to 9 (${num} + ${inv.number}), and ${qualityRule[0]}. The sum-to-9 rule follows from the octave: both intervals together span 8 letter-names (C to C), but the shared boundary note is counted in both, so ${num} + ${inv.number} = 8 + 1 = 9. ${qualityRule[1]}`
      + `<div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-top:10px">`
      + `<div><div class="muted" style="font-size:.82rem;margin-bottom:2px">${original}</div>${staffBlock(spec1)}</div>`
      + `<div><div class="muted" style="font-size:.82rem;margin-bottom:2px">inverted → ${inv.name}</div>${staffBlock(spec2)}</div>`
      + `</div>`,
    meta: { type: "interval", number: inv.number, quality: inv.quality, about: [`inversion: ${[original, inv.name].sort().join(" and ")}`] },
  }, (c) => `${widthNote(c)} An interval and its inversion together span an octave, 12 semitones.`);
}

const api = { intervalNumberChoices, intervalChoices, toneSemitoneQuestion, intervalNumberQuestion, intervalQuestion,
  g4IntervalQuestion, buildG4IntervalQuestion, buildG5IntervalQuestion, intervalQualityQuestion,
  compoundIntervalQuestion, intervalInversionQuestion };

export default api;
