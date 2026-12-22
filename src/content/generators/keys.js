/* content/generators/keys.js - question generators for the keys strand: key
 * signatures, relative keys, scale degrees, minor-scale forms and the chromatic
 * scale.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";

const { pick, choices, tieredChoices, taggedChoices, staffBlock, a11y, keyName, cap, sigCount,
  sigOrder, andList, melodicMinorWhy, withNotes } = helpers;
const { keyLabel, gradeKeys, pickInScope, pickGradeKey, pickGradeMinor } = buildTasks;
const SCOPE = curriculum.WRITTEN_SCOPE;
const signs = (key, mode) => { const sig = M.keySignature(key, mode); return sig.count ? sigCount(sig) : "no sharps or flats"; };

// The reverse of naming a key's signature: read the drawn signature.
function readKeySignatureQuestion(rng, key, mode, pool) {
  const sig = M.keySignature(key, mode);
  const spec = { clef: pick(rng, ["treble", "bass"]), keySignature: sig };
  const label = (k) => keyLabel({ key: k, mode });
  let why = sig.count === 0
    ? `No sharps or flats: <b>${label(key)}</b>.`
    : `${cap(sigCount(sig))} (${sigOrder(sig)}) is the signature of <b>${label(key)}</b>.`;
  if (mode === "major" && sig.count > 0) why += " With sharps, the key note is a semitone above the last sharp.";
  if (mode === "major" && sig.count < -1) why += " With flats, the key note is the second-to-last flat.";
  if (mode === "minor") why += ` A minor key shares its relative major's signature (${keyName(M.relativeMajorOf(key))} major), a minor 3rd above.`;
  const tagged = [];
  if (mode === "minor") tagged.push([M.relativeMajorOf(key), "relative-parallel"]);
  else if (sig.count !== 0) tagged.push([sig.accidentals[sig.accidentals.length - 1] + (sig.type === "sharp" ? "#" : "b"), "keysig-last-accidental"]);
  const { choices: list, distractors } = taggedChoices(rng, label(key),
    tagged.filter(([k]) => pool.includes(k)).map(([k, id]) => [label(k), id]), pool.map(label));
  return withNotes({
    prompt: `Which <b>${mode}</b> key has this key signature?` + staffBlock(spec),
    a11yText: a11y(`Which ${mode} key has this key signature?`, spec),
    choices: list,
    answer: label(key),
    explanation: why,
    meta: { type: "keyRead", key, mode, about: [label(key)], distractors },
  }, (c) => `<b>${c}</b> has ${signs(pool.find((k) => label(k) === c), mode)}.`);
}

// "How many sharps or flats" choices, led by the parallel major's signature
// for a minor key.
function keysigChoices(rng, key, mode, pool) {
  const answer = sigCount(M.keySignature(key, mode));
  const tagged = [];
  if (mode === "minor" && key in M.MAJOR_SIGNATURES) tagged.push([sigCount(M.keySignature(key, "major")), "relative-parallel"]);
  const { choices: list, distractors } = taggedChoices(rng, answer, tagged.filter(([c]) => pool.includes(c)), pool);
  return { choices: list, answer, meta: { type: "keysig", key, mode, about: [keyLabel({ key, mode })], distractors } };
}

// The signatures a grade's keys use, as "how many" answers.
function signatureCounts(grade) {
  const sigs = gradeKeys(grade).map(({ key, mode }) => M.keySignature(key, mode));
  return [...new Set(sigs.sort((x, y) => x.count - y.count).map(sigCount))];
}

// A grade's key signatures, read from the staff or counted from the key name,
// weighted toward the keys the grade adds. Without a mode, major and minor
// are equally likely.
function keySignatureQuestion(rng, grade, mode = rng.bool() ? "major" : "minor") {
  const keys = `${mode}Keys`;
  const key = pickInScope(rng, grade, keys);
  if (rng.bool()) return readKeySignatureQuestion(rng, key, mode, SCOPE[grade][keys]);
  const sig = M.keySignature(key, mode);
  const label = keyLabel({ key, mode });
  let explanation = sig.count === 0
    ? `${label} has no sharps or flats.`
    : `${label} has <b>${sigCount(sig)}</b>: ${sigOrder(sig)}, added in the fixed circle-of-fifths order.`;
  if (mode === "minor") explanation += ` A minor key borrows the signature of its relative major, ${keyName(M.relativeMajorOf(key))} major.`;
  return withNotes({
    prompt: `How many sharps or flats are in the key signature of <b>${label}</b>?`,
    ...keysigChoices(rng, key, mode, signatureCounts(grade)),
    explanation: explanation + staffBlock({ clef: "treble", keySignature: sig }),
  }, (c) => {
    const owners = gradeKeys(grade).filter((k) => sigCount(M.keySignature(k.key, k.mode)) === c);
    const owner = owners.find((k) => k.mode === mode) || owners[0];
    return `<b>${keyLabel(owner)}</b> has ${signs(owner.key, owner.mode)}.`;
  });
}

// Minor keys use the harmonic form, whose degrees the specification numbers.
function degreeNumberQuestion(rng, grade) {
  const { key, mode, label: keyLabel } = pickGradeKey(rng, grade);
  const sc = M.keyScale(key, mode);
  const degree = rng.int(2, 7);
  const note = sc[degree - 1];
  const spec = { clef: "treble", keySignature: M.keySignature(key, mode), notes: [note] };
  const correct = String(degree);
  return withNotes({
    prompt: `In <b>${keyLabel}</b>, which degree of the scale is <b>${M.spelledName(note)}</b>? (the tonic is 1)` + staffBlock(spec),
    a11yText: a11y(`In ${keyLabel}, which degree of the scale is ${M.spelledName(note, { unicode: false })}? The tonic is 1.`, spec),
    choices: choices(rng, correct, ["2", "3", "4", "5", "6", "7"]),
    answer: correct,
    explanation: `Counting ${keyName(key)} as 1 and stepping up the scale, ${M.spelledName(note)} is degree <b>${degree}</b>. The degree number and the interval number above the tonic are the same count.`,
    audio: () => audio.sequence([sc[0], note]),
  }, (c) => `Degree ${c} of ${keyLabel} is <b>${M.spelledName(sc[c - 1])}</b>.`);
}

// Relative keys share a key signature; the parallel key (same tonic) is the
// usual mix-up, so it is offered whenever the grade sets it.
function relativeKeyQuestion(rng, grade) {
  const { minorKeys, majorKeys } = SCOPE[grade];
  const majors = minorKeys.map(M.relativeMajorOf);
  const major = pick(rng, majors);
  const minor = M.relativeMinorOf(major);
  const askMinor = rng.bool();
  const from = askMinor ? `${keyName(major)} major` : `${keyName(minor)} minor`;
  const correct = askMinor ? `${keyName(minor)} minor` : `${keyName(major)} major`;
  const parallel = askMinor ? `${keyName(major)} minor` : `${keyName(minor)} major`;
  const parallelSet = askMinor ? minorKeys.includes(major) : majorKeys.includes(minor);
  const others = majors.filter((k) => k !== major)
    .map((k) => askMinor ? `${keyName(M.relativeMinorOf(k))} minor` : `${keyName(k)} major`);
  const signature = (label) => {
    const [tonic, mode] = label.split(" ");
    return signs(M.spelledName(M.parseSpelled(tonic), { unicode: false }), mode);
  };
  return withNotes({
    prompt: `What is the <b>relative ${askMinor ? "minor" : "major"}</b> of <b>${from}</b>?`,
    choices: tieredChoices(rng, correct, [parallelSet ? [parallel] : [], others]),
    answer: correct,
    meta: { about: [`relative of ${keyName(major)} major`] },
    explanation: `${keyName(major)} major and ${keyName(minor)} minor share a key signature, so each is the other's relative. The relative minor's tonic is the 6th degree of the major scale, a minor 3rd below its tonic. ${parallel} has the same tonic as ${from}, which makes it the <i>parallel</i> key, not the relative.` + staffBlock({ clef: "treble", keySignature: M.keySignature(major, "major") }),
  }, (c) => `<b>${c}</b> has ${signature(c)}, but ${from} has ${signature(from)}. Relative keys share one signature.`);
}

const MINOR_FORMS = [["naturalMinor", "natural minor"], ["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic (ascending) minor"]];
// A melodic minor scale on the staff, either correct or with its 6th, its 7th
// or both spelt as they would be going the other way.
function melodicMinorQuestion(rng) {
  const root = keyName(pickGradeMinor(rng, 3));
  const up = rng.bool();
  const dir = up ? "ascending" : "descending";
  const correct = M.scaleInDirection(root, "melodicMinor", !up);
  const otherWay = M.scaleInDirection(root, "melodicMinor", up).reverse();
  const variable = up ? [5, 6] : [1, 2];
  const faults = [[], [variable[0]], [variable[1]], variable];
  const fault = pick(rng, faults);
  const notes = correct.map((n, i) => (fault.includes(i) ? otherWay[i] : n));
  const signed = (n) => (n.accidental ? M.spelledName(n) : `${n.letter}♮`);
  // Every choice describes the notes printed: a note that is right as it
  // stands is offered with the change that would spoil it.
  const verdict = (places) => (places.length
    ? `No - ${andList(places.map((i) => `${M.spelledName(notes[i])} should be ${signed((fault.includes(i) ? correct : otherWay)[i])}`))}`
    : "Yes - it is written correctly");
  const answer = verdict(fault);
  // Whether the notes the picked verdict changes needed it, and whether it
  // leaves a wrong note unmentioned; never which.
  const verdictNote = (c) => {
    const claimed = faults.find((places) => verdict(places) === c);
    const spoiled = claimed.filter((i) => !fault.includes(i)).map((i) => `<b>${M.spelledName(notes[i])}</b>`);
    if (!claimed.length) return "Something is wrong here: look at the 6th and 7th degrees, the only two that change.";
    if (spoiled.length) return `${andList(spoiled)} ${spoiled.length > 1 ? "are" : "is"} right as written, so changing ${spoiled.length > 1 ? "them" : "it"} would spoil the scale.`;
    return "That note does need changing, but it is not the only one.";
  };
  const spec = { clef: "treble", notes };
  return withNotes({
    prompt: `Is this a correctly written <b>${root} melodic minor</b> scale, <b>${dir}</b>?` + staffBlock(spec),
    a11yText: a11y(`Is this a correctly written ${root} melodic minor scale, ${dir}?`, spec),
    choices: choices(rng, answer, faults.map(verdict)),
    answer,
    explanation: `<b>${answer}.</b> ${melodicMinorWhy(correct, !up)}` + staffBlock({ clef: "treble", notes: correct }),
    audio: () => audio.sequence(notes),
    // With its 6th changed, an ascending scale is the harmonic form.
    meta: { about: [`${root} melodic minor scale`], shows: [`${root} harmonic minor scale`] },
  }, verdictNote);
}
const MINOR_FORM_NOTES = {
  "natural minor": "The natural minor keeps the key signature's own 6th and 7th.",
  "harmonic minor": "The harmonic minor raises the 7th but not the 6th.",
  "melodic (ascending) minor": "The ascending melodic minor raises both the 6th and the 7th.",
};
function minorFormQuestion(rng) {
  const root = keyName(pickGradeMinor(rng, 3));
  const [type, label] = pick(rng, MINOR_FORMS);
  const notes = M.scale(root, type);
  const [sixth, seventh] = [notes[5], notes[6]].map((n) => M.spelledName(n));
  const why = {
    naturalMinor: `<b>${sixth}</b> and <b>${seventh}</b> are the notes the key signature gives, and ${seventh} is a whole tone below the tonic, so there is no leading note.`,
    harmonicMinor: `<b>${seventh}</b> is the leading note, a semitone below the tonic, and it makes chord V major. ${sixth} stays as the key signature gives it, which leaves an augmented 2nd between ${sixth} and ${seventh}.`,
    melodicMinorAsc: `<b>${seventh}</b> is the leading note, a semitone below the tonic, and <b>${sixth}</b> before it avoids the augmented 2nd of the harmonic form. Coming down, both go back to the notes of the key signature.`,
  }[type];
  const spec = { clef: "treble", notes };
  return withNotes({
    prompt: `<b>${root} minor</b> - which form is this?` + staffBlock(spec),
    a11yText: a11y(`Which form of ${root} minor is this scale?`, spec),
    choices: choices(rng, label, MINOR_FORMS.map((f) => f[1])),
    answer: label,
    explanation: `This is <b>${root} ${label}</b>. ${why}`,
    audio: () => audio.sequence(notes),
    // A melodic minor scale comes down as the natural minor.
    meta: { about: [`${root} ${label.replace(" (ascending)", "")} scale`], shows: [`${root} melodic minor scale`] },
  }, (c) => MINOR_FORM_NOTES[c]);
}

// Minor keys use the harmonic form, whose raised 7th is the leading note.
function degreeNameQuestion(rng) {
  const { key, mode, label: k } = pickGradeKey(rng, 4);
  const degree = rng.int(1, 7);
  const sc = M.keyScale(key, mode);
  const noteName = M.spelledName(sc[degree - 1]);
  const correct = M.degreeName(degree);
  const blurbs = {
    tonic: "the home note the key is named after (from Latin <i>tonus</i>, tone)",
    supertonic: "one step above the tonic (Latin <i>super</i> = above)",
    mediant: "midpoint between tonic (1) and dominant (5) - degree 3 sits exactly in the middle (Latin <i>medius</i> = middle)",
    subdominant: "a 5th <i>below</i> the tonic - the dominant's mirror image (Latin <i>sub</i> = below/beneath). The naming scheme pairs each upper degree with a lower one: dominant ↔ subdominant, mediant ↔ submediant.",
    dominant: "a 5th above the tonic - the most powerful pull back home",
    submediant: "midpoint between the tonic and the subdominant below it, just as the mediant is the midpoint between the tonic and the dominant above it (Latin <i>sub</i> = below)",
    "leading note": "a semitone below the tonic, leaning up into it - the 'leader' toward home. This name only applies in major and harmonic/melodic (ascending) minor, where the 7th is raised; in natural minor the 7th sits a whole tone below the tonic and is called the <i>subtonic</i> instead.",
  };
  const spec = { clef: "treble", keySignature: M.keySignature(key, mode), notes: [sc[degree - 1]] };
  return withNotes({
    prompt: `In ${k}, what is the technical name of this note (degree ${degree}, <b>${noteName}</b>)?` + staffBlock(spec),
    a11yText: a11y(`In ${k}, the technical name of degree ${degree}, ${noteName}.`, spec),
    choices: choices(rng, correct, M.DEGREE_NAMES),
    answer: correct,
    explanation: `Degree ${degree} of ${k} is <b>${noteName}</b>, the <b>${correct}</b> - ${blurbs[correct]}.`,
    audio: () => audio.note(sc[degree - 1]),
  }, (c) => `The <b>${c}</b> is degree ${M.DEGREE_NAMES.indexOf(c) + 1} of the scale.`);
}
// The harmonic chromatic scale: every letter but the dominant's used twice,
// the same spelling up and down.
const CHROMATIC_STEPS = [
  [1, "perfect"], [2, "minor"], [2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [4, "augmented"],
  [5, "perfect"], [6, "minor"], [6, "major"], [7, "minor"], [7, "major"], [8, "perfect"],
];
const stepAt = (num, qual) => CHROMATIC_STEPS.findIndex(([n, q]) => n === num && q === qual);
const SHARP_FOURTH = stepAt(4, "augmented");
const FLAT_THIRD_OR_SEVENTH = [stepAt(3, "minor"), stepAt(7, "minor")];
const CHROMATIC_VERDICTS = {
  correct: "Yes - it is written correctly",
  missing: "No - a semitone is missing",
  repeated: "No - the same pitch is written twice",
  letter: "No - a letter name is used three times",
};
const CHROMATIC_NOTES = {
  [CHROMATIC_VERDICTS.correct]: "There is a fault here. Check that every step is a semitone, then count how often each letter is used.",
  [CHROMATIC_VERDICTS.missing]: "A missing semitone would leave a step of a whole tone, and no step here is that wide.",
  [CHROMATIC_VERDICTS.repeated]: "A pitch written twice would put two notes that sound the same side by side, and no two here do.",
  [CHROMATIC_VERDICTS.letter]: "Count each letter name, with or without its sharp or flat: none is used three times here.",
};
const CHROMATIC_RULE = "A chromatic scale moves only by semitones, sounds each of the twelve pitches once before the octave, and uses no letter name more than twice.";

// A chromatic scale on the staff that is either correct or has one fault.
function chromaticStaffQuestion(rng) {
  const tonic = M.parseSpelled(pick(rng, ["C", "D", "F", "G", "A", "Bb"]), 4);
  const correct = CHROMATIC_STEPS.map(([num, qual]) => M.transpose(tonic, num, qual));
  const notes = correct.slice();
  const fault = pick(rng, Object.keys(CHROMATIC_VERDICTS));
  let why;
  if (fault === "missing") {
    const i = rng.int(1, CHROMATIC_STEPS.length - 2);
    const [gone] = notes.splice(i, 1);
    why = `${M.spelledName(notes[i - 1])} to ${M.spelledName(notes[i])} is a tone: ${M.spelledName(gone)} is missing between them.`;
  } else if (fault === "repeated") {
    const twin = M.transpose(notes[SHARP_FOURTH], 2, "diminished");
    notes.splice(SHARP_FOURTH + 1, 0, twin);
    why = `${M.spelledName(notes[SHARP_FOURTH])} and ${M.spelledName(twin)} are the same pitch, so the scale stands still for a step.`;
  } else if (fault === "letter") {
    const i = pick(rng, FLAT_THIRD_OR_SEVENTH);
    const respelt = M.transpose(notes[i], 2, "diminished", -1);
    notes[i] = respelt;
    const three = notes.filter((n) => n.letter === respelt.letter).map((n) => M.spelledName(n)).join(", ");
    why = `Every step is a semitone, but ${respelt.letter} is used three times (${three}). Write ${M.spelledName(correct[i])} instead of ${M.spelledName(respelt)}.`;
  } else {
    why = "Every step is a semitone, each pitch appears once, and no letter is used more than twice.";
  }
  const descending = rng.bool();
  const dir = descending ? "descending" : "ascending";
  if (descending) { notes.reverse(); correct.reverse(); }
  const spec = { clef: "treble", notes, accidentals: "bar" };
  const answer = CHROMATIC_VERDICTS[fault];
  return withNotes({
    prompt: `Is this a correctly written <b>chromatic scale</b>, ${dir} from <b>${M.spelledName(tonic)}</b>?` + staffBlock(spec),
    a11yText: a11y(`Is this a correctly written chromatic scale, ${dir} from ${M.spelledName(tonic, { unicode: false })}?`, spec),
    choices: choices(rng, answer, Object.values(CHROMATIC_VERDICTS)),
    answer,
    explanation: `<b>${answer}.</b> ${why} ${CHROMATIC_RULE} One correct spelling:` + staffBlock({ clef: "treble", notes: correct, accidentals: "bar" }),
    audio: () => audio.sequence(notes, 0.3, 0.34),
    meta: { about: [`chromatic scale from ${M.spelledName(tonic)}`] },
  }, (c) => CHROMATIC_NOTES[c]);
}

// Grade 4: the chromatic scale - all twelve semitones. Tested by its defining
// properties rather than a single spelling (chromatic spelling varies).
function chromaticFactQuestion(rng) {
  const forms = [
    { prompt: `A <b>chromatic scale</b> moves entirely by which interval?`, answer: "semitones",
      distractors: {
        tones: "Moving only by tones gives a whole-tone scale, which leaves out half the keys on the piano.",
        "alternating tones and semitones": "Every step of a chromatic scale is the same size.",
        "minor 3rds": "Moving by minor 3rds reaches the octave in only four steps, leaving most keys out.",
      },
      why: `Every step is the smallest on the keyboard - one semitone - so the scale touches every key, white and black, in turn. 'Chromatic' is from Greek <i>chroma</i>, colour: these in-between notes add colour outside the plain diatonic scale.` },
    { prompt: `How many different pitches does a <b>chromatic scale</b> have within one octave (before it repeats)?`, answer: "12",
      distractors: {
        7: "7 is how many different notes a major or minor scale has.",
        8: "8 is a major scale with its key note counted again at the top.",
        5: "5 is only the black keys in an octave.",
        13: "13 counts the starting note again at the top.",
      },
      why: `Twelve semitones divide the octave. The major and minor scales each select 7 of those 12; the chromatic scale uses all of them. The 13th note is the starting pitch an octave higher.` },
    { prompt: `A major scale has 7 notes per octave. How many <i>extra</i> notes does a chromatic scale add to fill the octave?`, answer: "5",
      distractors: {
        3: "7 and 3 make 10. Count every key in an octave, black and white.",
        7: "7 is how many the major scale already has.",
        12: "12 is all the notes, including the major scale's own.",
        2: "7 and 2 make 9. Count every key in an octave, black and white.",
      },
      why: `7 diatonic + 5 chromatic = 12. Those 5 fill the whole-tone gaps of the major scale - the same 5 as the black keys in the pattern starting on C.` },
  ];
  const f = pick(rng, forms);
  return withNotes({
    prompt: f.prompt,
    choices: choices(rng, f.answer, Object.keys(f.distractors)),
    answer: f.answer,
    explanation: `<b>${f.answer}.</b> ${f.why}`,
    meta: { type: "scale" },
  }, (c) => f.distractors[c]);
}

function chromaticScaleQuestion(rng) {
  return rng.bool(0.8) ? chromaticStaffQuestion(rng) : chromaticFactQuestion(rng);
}

const api = { keySignatureQuestion, degreeNumberQuestion, relativeKeyQuestion, melodicMinorQuestion,
  minorFormQuestion, degreeNameQuestion, chromaticScaleQuestion };

export default api;
