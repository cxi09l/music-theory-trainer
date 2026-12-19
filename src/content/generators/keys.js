/* content/generators/keys.js - question generators for the keys strand: key
 * signatures, relative keys, scale degrees, minor-scale forms and the chromatic
 * scale.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const audio = () => global.MTT.audio;
  const P = global.MTT.contentParts;
  const { pick, choices, tieredChoices, taggedChoices, staffBlock, a11y, keyName, cap, sigCount,
    sigOrder, pickKeyAndMode } = P.helpers;
  const SCOPE = global.MTT.curriculum.WRITTEN_SCOPE;

  // The reverse of naming a key's signature: read the drawn signature.
  function readKeySignatureQuestion(rng, key, mode, pool) {
    const sig = M.keySignature(key, mode);
    const spec = { clef: pick(rng, ["treble", "bass"]), keySignature: sig };
    const label = (k) => `${keyName(k)} ${mode}`;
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
    return {
      prompt: `Which <b>${mode}</b> key has this key signature?` + staffBlock(spec),
      a11yText: a11y(`Which ${mode} key has this key signature?`, spec),
      choices: list,
      answer: label(key),
      explanation: why,
      meta: { type: "keyRead", key, mode, distractors },
    };
  }

  // "How many sharps or flats" choices, led by the parallel major's signature
  // for a minor key.
  function keysigChoices(rng, key, mode, pool) {
    const answer = sigCount(M.keySignature(key, mode));
    const tagged = [];
    if (mode === "minor" && key in M.MAJOR_SIGNATURES) tagged.push([sigCount(M.keySignature(key, "major")), "relative-parallel"]);
    const { choices: list, distractors } = taggedChoices(rng, answer, tagged.filter(([c]) => pool.includes(c)), pool);
    return { choices: list, answer, meta: { type: "keysig", key, mode, distractors } };
  }

  function keySigSubset(rng, keys, mode) {
    const key = pick(rng, keys);
    const m = mode || "major";
    if (rng.bool()) return readKeySignatureQuestion(rng, key, m, keys);
    const sig = M.keySignature(key, m);
    const n = Math.abs(sig.count);
    const correct = sigCount(sig);
    const order = sigOrder(sig);
    return {
      prompt: `How many sharps or flats are in the key signature of <b>${key} ${m}</b>?`,
      ...keysigChoices(rng, key, m, ["none", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "1 flat", "2 flats", "3 flats", "4 flats"]),
      explanation: (n === 0 ? `${key} ${m} has no sharps or flats.` : `${key} ${m} has <b>${correct}</b>: ${order}.`) + staffBlock({ clef: "treble", keySignature: sig }),
    };
  }

  // Minor keys use the harmonic form, whose degrees the specification numbers.
  function degreeNumberQuestion(rng, majors, minors = []) {
    const { key, mode } = pickKeyAndMode(rng, majors, minors);
    const sc = M.scale(key, mode === "minor" ? "harmonicMinor" : "major");
    const degree = rng.int(2, 7);
    const note = sc[degree - 1];
    const keyLabel = `${keyName(key)} ${mode}`;
    const spec = { clef: "treble", keySignature: M.keySignature(key, mode), notes: [note] };
    const correct = String(degree);
    return {
      prompt: `In <b>${keyLabel}</b>, which degree of the scale is <b>${M.spelledName(note)}</b>? (the tonic is 1)` + staffBlock(spec),
      a11yText: a11y(`In ${keyLabel}, which degree of the scale is ${M.spelledName(note, { unicode: false })}? The tonic is 1.`, spec),
      choices: choices(rng, correct, ["2", "3", "4", "5", "6", "7"]),
      answer: correct,
      explanation: `Counting ${keyName(key)} as 1 and stepping up the scale, ${M.spelledName(note)} is degree <b>${degree}</b>. The degree number and the interval number above the tonic are the same count.`,
      audio: () => audio().sequence([sc[0], note]),
    };
  }

  // Relative keys share a key signature; the parallel key (same tonic) is the
  // usual mix-up, so it is always offered.
  function relativeKeyQuestion(rng, majors) {
    const major = pick(rng, majors);
    const minor = M.relativeMinorOf(major);
    const askMinor = rng.bool();
    const from = askMinor ? `${keyName(major)} major` : `${keyName(minor)} minor`;
    const correct = askMinor ? `${keyName(minor)} minor` : `${keyName(major)} major`;
    const parallel = askMinor ? `${keyName(major)} minor` : `${keyName(minor)} major`;
    const others = majors.filter((k) => k !== major)
      .map((k) => askMinor ? `${keyName(M.relativeMinorOf(k))} minor` : `${keyName(k)} major`);
    return {
      prompt: `What is the <b>relative ${askMinor ? "minor" : "major"}</b> of <b>${from}</b>?`,
      choices: tieredChoices(rng, correct, [[parallel], others]),
      answer: correct,
      explanation: `${keyName(major)} major and ${keyName(minor)} minor share a key signature, so each is the other's relative. The relative minor's tonic is the 6th degree of the major scale, a minor 3rd below its tonic. ${parallel} has the same tonic as ${from}, which makes it the <i>parallel</i> key, not the relative.` + staffBlock({ clef: "treble", keySignature: M.keySignature(major, "major") }),
    };
  }

  const MINOR_SCALE_ROOTS = ["A", "D", "E", "G", "C", "B"];
  const MINOR_FORMS = [["naturalMinor", "natural minor"], ["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic (ascending) minor"]];
  const MELODIC_FORMS = {
    natural: "Neither raised (as in natural minor)",
    harmonic: "Only the 7th raised",
    raised: "6th and 7th both raised",
  };
  // The raised 6th and 7th appear only going up, so both directions are asked.
  function melodicMinorQuestion(rng) {
    const root = pick(rng, MINOR_SCALE_ROOTS);
    const up = rng.bool();
    const notes = up ? M.scale(root, "melodicMinorAsc") : M.scale(root, "naturalMinor").slice().reverse();
    const dir = up ? "ascending" : "descending";
    const spec = { clef: "treble", notes };
    const correct = up ? MELODIC_FORMS.raised : MELODIC_FORMS.natural;
    const explanation = up
      ? `Ascending, melodic minor raises both the 6th and the 7th: the raised 7th gives a leading note that pulls <i>upward</i> into the tonic, and raising the 6th as well avoids the awkward augmented 2nd of harmonic minor. Coming down, both revert to <b>${root} natural minor</b>.`
      : `Descending, melodic minor drops the raised 6th and 7th used going up - that raised leading note only serves to pull <i>upward</i> into the tonic, so it isn't needed coming down. ${root} melodic minor descending is spelled identically to <b>${root} natural minor</b>.`;
    return {
      prompt: `<b>${root} melodic minor, ${dir}</b> - which notes does it use?` + staffBlock(spec),
      a11yText: a11y(`${root} melodic minor ${dir} - which notes does it use?`, spec),
      choices: choices(rng, correct, Object.values(MELODIC_FORMS)),
      answer: correct,
      explanation,
      audio: () => audio().sequence(notes),
    };
  }
  function minorFormQuestion(rng) {
    const root = pick(rng, MINOR_SCALE_ROOTS);
    const [type, label] = pick(rng, MINOR_FORMS);
    const note = type === "harmonicMinor"
      ? " The 7th is raised a semitone to create a leading note - a semitone below the tonic - so the V chord becomes major and the V→I cadence has the same strong pull as in major. The side-effect is an augmented 2nd between the 6th and raised 7th."
      : type === "melodicMinorAsc"
      ? " Both the 6th and 7th are raised going up: this smooths out the awkward augmented 2nd of the harmonic form while keeping the raised leading note needed for the V→I pull. Descending, that pull is irrelevant, so both revert to the key signature."
      : " No degrees are raised - the pure key-signature minor, which matches the Aeolian mode.";
    const spec = { clef: "treble", notes: M.scale(root, type) };
    return {
      prompt: `<b>${root} minor</b> - which form is this?` + staffBlock(spec),
      a11yText: a11y(`Which form of ${root} minor is this scale?`, spec),
      choices: choices(rng, label, MINOR_FORMS.map((f) => f[1])),
      answer: label,
      explanation: `This is <b>${root} ${label}</b>.${note}`,
      audio: () => audio().sequence(M.scale(root, type)),
    };
  }

  const DEGREE_NAME_KEYS = ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "B"];
  function degreeNameQuestion(rng) {
    const key = pick(rng, DEGREE_NAME_KEYS);
    const degree = rng.int(1, 7);
    const sc = M.scale(key, "major");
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
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [sc[degree - 1]] };
    return {
      prompt: `In ${key} major, what is the technical name of this note (degree ${degree}, <b>${noteName}</b>)?` + staffBlock(spec),
      a11yText: a11y(`In ${key} major, the technical name of degree ${degree}, ${noteName}.`, spec),
      choices: choices(rng, correct, M.DEGREE_NAMES),
      answer: correct,
      explanation: `Degree ${degree} of ${key} major is <b>${noteName}</b>, the <b>${correct}</b> - ${blurbs[correct]}.`,
      audio: () => audio().note(sc[degree - 1]),
    };
  }
  function keySignatureQuestion(rng) {
    const minor = rng.bool();
    const mode = minor ? "minor" : "major";
    const pool = minor ? SCOPE[4].minorKeys : SCOPE[4].majorKeys;
    const key = pick(rng, pool);
    if (rng.bool()) return readKeySignatureQuestion(rng, key, mode, pool);
    const sig = M.keySignature(key, mode);
    const n = Math.abs(sig.count);
    const correct = sigCount(sig);
    const order = sigOrder(sig);
    let explanation;
    if (n === 0) {
      explanation = minor
        ? `${key} minor has no sharps or flats, sharing the empty signature of its relative major, C.`
        : `${key} major has no sharps or flats - the one major key with an empty signature.`;
    } else {
      explanation = `${key} ${mode} has <b>${correct}</b>: ${order}, added in the fixed circle-of-fifths order.`;
      if (minor) explanation += ` A minor key borrows the signature of its relative major, ${M.relativeMajorOf(key)} major.`;
    }
    return {
      prompt: `How many sharps or flats are in the key signature of <b>${key} ${mode}</b>?`,
      ...keysigChoices(rng, key, mode, ["none", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "1 flat", "2 flats", "3 flats", "4 flats", "5 sharps", "5 flats"]),
      explanation: explanation + staffBlock({ clef: "treble", keySignature: sig }),
    };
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
    return {
      prompt: `Is this a correctly written <b>chromatic scale</b>, ${dir} from <b>${M.spelledName(tonic)}</b>?` + staffBlock(spec),
      a11yText: a11y(`Is this a correctly written chromatic scale, ${dir} from ${M.spelledName(tonic, { unicode: false })}?`, spec),
      choices: choices(rng, answer, Object.values(CHROMATIC_VERDICTS)),
      answer,
      explanation: `<b>${answer}.</b> ${why} ${CHROMATIC_RULE} One correct spelling:` + staffBlock({ clef: "treble", notes: correct, accidentals: "bar" }),
      audio: () => audio().sequence(notes, 0.3, 0.34),
    };
  }

  // Grade 4: the chromatic scale - all twelve semitones. Tested by its defining
  // properties rather than a single spelling (chromatic spelling varies).
  function chromaticFactQuestion(rng) {
    const forms = [
      { prompt: `A <b>chromatic scale</b> moves entirely by which interval?`, answer: "semitones",
        distractors: ["tones", "alternating tones and semitones", "minor 3rds"],
        why: `Every step is the smallest on the keyboard - one semitone - so the scale touches every key, white and black, in turn. 'Chromatic' is from Greek <i>chroma</i>, colour: these in-between notes add colour outside the plain diatonic scale.` },
      { prompt: `How many different pitches does a <b>chromatic scale</b> have within one octave (before it repeats)?`, answer: "12",
        distractors: ["7", "8", "5", "13"],
        why: `Twelve semitones divide the octave. The major and minor scales each select 7 of those 12; the chromatic scale uses all of them. The 13th note is the starting pitch an octave higher.` },
      { prompt: `A major scale has 7 notes per octave. How many <i>extra</i> notes does a chromatic scale add to fill the octave?`, answer: "5",
        distractors: ["3", "7", "12", "2"],
        why: `7 diatonic + 5 chromatic = 12. Those 5 fill the whole-tone gaps of the major scale - the same 5 as the black keys in the pattern starting on C.` },
    ];
    const f = pick(rng, forms);
    return {
      prompt: f.prompt,
      choices: choices(rng, f.answer, f.distractors),
      answer: f.answer,
      explanation: `<b>${f.answer}.</b> ${f.why}`,
      meta: { type: "scale" },
    };
  }

  function chromaticScaleQuestion(rng) {
    return rng.bool(0.8) ? chromaticStaffQuestion(rng) : chromaticFactQuestion(rng);
  }

  // Key identification, both directions, all keys to 6 sharps/flats.
  function keyIdQuestion(rng) {
    const mode = rng.bool() ? "major" : "minor";
    const keys = mode === "major" ? SCOPE[5].majorKeys : SCOPE[5].minorKeys;
    const key = pick(rng, keys);
    if (rng.bool()) return readKeySignatureQuestion(rng, key, mode, keys);
    const sig = M.keySignature(key, mode);
    const sigText = sig.count === 0 ? "no sharps or flats" : sigCount(sig);
    const sigSpec = { clef: "treble", keySignature: sig };
    const distract = ["none", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "5 sharps", "6 sharps", "1 flat", "2 flats", "3 flats", "4 flats", "5 flats", "6 flats"];
    return {
      prompt: `What is the key signature of <b>${key} ${mode}</b>?`,
      ...keysigChoices(rng, key, mode, distract),
      explanation: (`${key} ${mode} has <b>${sigText}</b>.` + (mode === "minor" ? ` It shares the signature of its relative major, ${M.relativeMajorOf(key)} major.` : "")) + staffBlock(sigSpec),
    };
  }

  const api = { keySigSubset, degreeNumberQuestion, relativeKeyQuestion, melodicMinorQuestion,
    minorFormQuestion, degreeNameQuestion, keySignatureQuestion, chromaticScaleQuestion,
    keyIdQuestion };

  Object.assign(P.generators, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
