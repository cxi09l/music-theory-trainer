/* content/generators/keys-forms.js - questions on keys and scales in the forms
 * a written exam sets them: signatures and scales to choose, correct or
 * complete, and melodies to find the key of.
 *
 * Each takes the seeded rng and a grade and draws on everything WRITTEN_SCOPE
 * gives that grade. content/exam-forms.js says which skills ask them.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import notation from "./notation.js";

const { pick, choices, tieredChoices, withNotes, staveChoices, trueOrFalse, ORDINALS, notesAt, staffBlock, a11y, keyName, cap,
  sigCount, sigOrder, andList, keyPitches, keyWalk, plain } = helpers;
const { keyLabel, gradeKeys, pickGradeKey } = buildTasks;
const { placeWords } = notation;
const SCOPE = curriculum.WRITTEN_SCOPE;

const sameKey = (a, b) => a.key === b.key && a.mode === b.mode;
const inMode = (mode) => ({ mode: m }) => !mode || m === mode;
const midi = M.spelledToMidi;
const altered = (n, by) => M.spelled(n.letter, n.accidental + by, n.octave);
const nameWithSign = (n) => (n.accidental ? M.spelledName(n) : `${n.letter}♮`);

// --- Key signatures -------------------------------------------------------

function signSpec(clef, signs) {
  return { clef, signature: signs, label: `${cap(clef)} clef, signs for ${signs.map((n) => `${M.spelledName(n)} ${placeWords(n, clef)}`).join(", ")}.` };
}

// Which signature is this key's, written correctly for its clef?
function signatureChoiceQuestion(rng, grade, mode) {
  const { key, mode: m, label } = pickGradeKey(rng, grade, (k) => inMode(mode)(k) && M.keySignature(k.key, k.mode).count !== 0);
  const sig = M.keySignature(key, m);
  const { clefs } = SCOPE[grade];
  const clef = pick(rng, clefs);
  const signs = N.keySignatureNotes(sig, clef);
  const ofCount = (count) => M.keySignature(Object.keys(M.MAJOR_SIGNATURES).find((k) => M.MAJOR_SIGNATURES[k] === count), "major");
  const other = (count, note) => ({ spec: signSpec(clef, N.keySignatureNotes(ofCount(count), clef)), note });
  const step = Math.sign(sig.count);
  const size = Math.abs(sig.count);
  const moved = rng.int(0, size - 1);
  const direction = M.diatonic(signs[moved]) > N.middleLine(clef) ? -1 : 1;
  const misplaced = signs.map((n, i) => (i === moved ? M.spelled(n.letter, n.accidental, n.octave + direction) : n));
  const wrong = [
    { spec: signSpec(clef, misplaced), note: "The letters are right. Check that each sign sits in its usual octave." },
    other(-sig.count, "Decide first whether this key has sharps or flats."),
    ...(size < 7 ? [other(sig.count + step, "Count the signs: there is one too many.")] : []),
    ...(size > 1 ? [other(sig.count - step, "Count the signs: there is one too few."),
      { spec: signSpec(clef, [signs[1], signs[0], ...signs.slice(2)]), note: "The signs are the right ones, but they are always written in one fixed order." }] : []),
  ];
  return staveChoices(rng, {
    prompt: `Which is the correctly written key signature of <b>${label}</b>?`,
    explanation: `${label} has <b>${sigCount(sig)}</b>: ${sigOrder(sig)}, always in that order and in the same places on the ${clef} clef.`,
    meta: { key, mode: m },
  }, [{ spec: signSpec(clef, signs) }, ...rng.shuffle(wrong)]);
}

// --- Accidentals in a melody ----------------------------------------------

// Wrong sets of places like `right`: one place left out, added or changed.
function setsNear(rng, right, length) {
  const rest = Array.from({ length }, (_, i) => i).filter((i) => !right.includes(i));
  const sorted = (list) => list.slice().sort((a, b) => a - b);
  return [
    ...right.map((r) => right.filter((x) => x !== r)),
    ...rest.map((x) => sorted([...right, x])),
    ...right.flatMap((r) => rest.map((x) => sorted([...right.filter((y) => y !== r), x]))),
  ].filter((set) => set.length);
}

// Question fields for picking a set of a melody's notes; `slip(i)` hints at
// why note i was wrongly put in or left out.
function pickNotes(rng, right, length, slip) {
  const sets = setsNear(rng, right, length);
  const names = new Map([right, ...sets].map((set) => [notesAt(set), set]));
  const answer = notesAt(right);
  return (q) => withNotes({ ...q, choices: choices(rng, answer, sets.map(notesAt)), answer }, (c) => {
    const picked = names.get(c);
    return slip([...picked, ...right].find((i) => picked.includes(i) !== right.includes(i)));
  });
}

const MELODY_LENGTH = 6;
const inKeySignature = (sig, n) => n.accidental === M.keyAccidental(sig, n.letter);

// A melody of six notes in the key; notes with a sharp or flat are not
// repeated, since an accidental lasts for the rest of its bar.
function melodyIn(rng, { key, mode }, clef, keep) {
  const pitches = keyPitches(key, mode);
  let notes, signed;
  do {
    notes = Array.from({ length: MELODY_LENGTH }, keyWalk(rng, pitches, N.middleLine(clef), 5));
    signed = notes.filter((n) => pitches.at(M.diatonic(n)).accidental !== 0 || M.keyAccidental(M.keySignature(key, mode), n.letter) !== 0);
  } while (new Set(signed.map(M.diatonic)).size < signed.length || !keep(notes));
  return notes;
}

// With no key signature, which notes need a sharp or flat?
function accidentalsNeededQuestion(rng, grade, mode) {
  const found = pickGradeKey(rng, grade, (k) => inMode(mode)(k) && M.keyScale(k.key, k.mode).some((n) => n.accidental));
  const { key, mode: m, label } = found;
  const clef = pick(rng, SCOPE[grade].clefs);
  const notes = melodyIn(rng, found, clef, (ns) => { const signs = ns.filter((n) => n.accidental).length; return signs > 0 && signs < 5; });
  const right = notes.flatMap((n, i) => (n.accidental ? [i] : []));
  const spec = { clef, notes: notes.map((n) => M.spelled(n.letter, 0, n.octave)) };
  const ask = `This melody should be in <b>${label}</b>, but its sharps or flats are missing. Which notes need one?`;
  return pickNotes(rng, right, notes.length, (i) => `Look again at ${notesAt([i])}, ${notes[i].letter}. Does the scale of ${label} change that letter?`)({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(plain(ask), spec),
    explanation: `The scale of ${label} is ${M.keyScale(key, m).slice(0, 7).map((n) => M.spelledName(n)).join(" ")}, so the notes to change are ${andList(right.map((i) => `<b>${M.spelledName(notes[i])}</b>`))}.` + staffBlock({ clef, notes }),
    audio: () => audio.sequence(notes),
    meta: { key, mode: m },
  });
}

// With the key signature there, which printed accidentals only repeat it? Set
// in minor keys, whose raised 7th does need its sign.
function accidentalsSpareQuestion(rng, grade) {
  const found = pickGradeKey(rng, grade, (k) => k.mode === "minor" && M.keySignature(k.key, k.mode).count !== 0);
  const { key, mode, label } = found;
  const sig = M.keySignature(key, mode);
  const clef = pick(rng, SCOPE[grade].clefs);
  const signed = (n) => n.accidental !== 0 || !inKeySignature(sig, n);
  const notes = melodyIn(rng, found, clef, (ns) => ns.some((n) => !inKeySignature(sig, n)) && ns.some((n) => signed(n) && inKeySignature(sig, n)));
  const right = notes.flatMap((n, i) => (signed(n) && inKeySignature(sig, n) ? [i] : []));
  const spec = { clef, keySignature: sig, notes, accidentals: "all" };
  const ask = `This melody is in <b>${label}</b>. Which notes have an accidental they do <b>not</b> need?`;
  return pickNotes(rng, right, notes.length, (i) => (signed(notes[i])
    ? `Compare ${notesAt([i])}, ${nameWithSign(notes[i])}, with the key signature.`
    : `${cap(notesAt([i]))} has no accidental at all.`))({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(plain(ask), spec),
    explanation: `The key signature already gives ${sigOrder(sig)}, so an accidental that repeats one of those is not needed. The raised 7th, <b>${nameWithSign(M.keyScale(key, mode)[6])}</b>, does need its sign.` + staffBlock({ clef, keySignature: sig, notes }),
    audio: () => audio.sequence(notes),
    meta: { key, mode },
  });
}

// --- The key of a melody ---------------------------------------------------

// Every letter and accidental a key's scales use.
const NOTES_IN_KEY = new Map();
function notesInKey({ key, mode }) {
  const id = `${key} ${mode}`;
  if (!NOTES_IN_KEY.has(id)) {
    const forms = mode === "major" ? ["major"] : ["naturalMinor", "harmonicMinor", "melodicMinorAsc"];
    NOTES_IN_KEY.set(id, new Set(forms.flatMap((form) => M.scale(key, form).map((n) => n.letter + n.accidental))));
  }
  return NOTES_IN_KEY.get(id);
}

function melodyKeyQuestion(rng, grade, mode) {
  const found = pickGradeKey(rng, grade, inMode(mode));
  const { key, mode: m, label } = found;
  const clef = pick(rng, SCOPE[grade].clefs);
  const pitches = keyPitches(key, m);
  const strayFrom = (k, notes) => notes.find((n) => !notesInKey(k).has(n.letter + n.accidental));
  const relative = m === "major" ? { key: M.relativeMinorOf(key), mode: "minor" } : { key: M.relativeMajorOf(key), mode: "major" };
  let notes, others;
  do {
    const next = keyWalk(rng, pitches, N.middleLine(clef), 5);
    notes = Array.from({ length: 7 }, next);
    const close = [-1, 0, 1].map((o) => M.parseSpelled(key, 4 + o)).concat(M.parseSpelled(key, 2))
      .sort((a, b) => Math.abs(M.diatonic(a) - M.diatonic(notes[6])) - Math.abs(M.diatonic(b) - M.diatonic(notes[6])))[0];
    notes.push(close);
    others = gradeKeys(grade).filter((k) => !sameKey(k, found) && strayFrom(k, notes));
  } while (others.length < 3 || (m === "minor" && !notes.some((n) => pitches.degree(M.diatonic(n)) === 7)));
  const count = (k) => M.keySignature(k.key, k.mode).count;
  const near = others.filter((k) => sameKey(k, relative) || k.key === key || Math.abs(count(k) - count(found)) <= 1);
  const spec = { clef, notes, accidentals: "bar", timeSignature: "4/4", barlines: [3], endBar: "final" };
  const byLabel = new Map(others.map((k) => [keyLabel(k), k]));
  return withNotes({
    prompt: "Which key is this melody in?" + staffBlock(spec),
    a11yText: a11y("Which key is this melody in?", spec),
    choices: tieredChoices(rng, label, [near.map(keyLabel), others.map(keyLabel)]),
    answer: label,
    explanation: `Every note belongs to the scale of <b>${label}</b>${m === "minor" ? `, whose raised 7th is ${nameWithSign(M.keyScale(key, m)[6])}` : ""}, and the melody ends on its key note.`,
    audio: () => audio.sequence(notes),
    meta: { key, mode: m },
  }, (c) => `<b>${c}</b> has no ${nameWithSign(strayFrom(byLabel.get(c), notes))}, and this melody does.`);
}

// --- Scales -----------------------------------------------------------------

const FORM_NAMES = { major: "major", harmonicMinor: "harmonic minor", melodicMinor: "melodic minor" };
const MINOR_FORMS = { 2: ["harmonicMinor"], 3: ["harmonicMinor", "melodicMinor"], 4: ["harmonicMinor", "melodicMinor"], 5: ["harmonicMinor", "melodicMinor"] };

// An octave that sits on the staff of `clef`, a little below it at the lowest.
function scaleNotes(key, form, descending, clef) {
  const middle = N.middleLine(clef);
  const at = (octave) => M.diatonic(M.parseSpelled(key, octave));
  const octave = [1, 2, 3, 4, 5].find((o) => at(o) >= middle - 7 && at(o) < middle);
  return M.scaleInDirection(key, form, descending, octave);
}

function pickScale(rng, grade) {
  const { key, mode } = pickGradeKey(rng, grade);
  const form = mode === "major" ? "major" : pick(rng, MINOR_FORMS[grade]);
  const descending = rng.bool();
  const clef = pick(rng, SCOPE[grade].clefs);
  const notes = scaleNotes(key, form, descending, clef);
  const name = `${keyName(key)} ${FORM_NAMES[form]}`;
  const dir = descending ? "descending" : "ascending";
  return { key, mode, form, descending, clef, notes, name, dir, title: `<b>${name}</b>, ${dir}`, meta: { key, mode } };
}

// `n` a semitone out, by the sign most likely to be mistaken for it: dropped
// where it has one, added where it has not.
function misspelt(rng, n) {
  return altered(n, n.accidental ? -Math.sign(n.accidental) : pick(rng, [-1, 1]));
}

// A scale's 1st and 8th notes name it, so faults go between them.
const INNER = [1, 2, 3, 4, 5, 6];
const withFaults = (rng, notes, places) => notes.map((n, i) => (places.includes(i) ? misspelt(rng, n) : n));

function scaleChoiceQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const otherForms = s.mode === "major" ? [] : ["naturalMinor", "harmonicMinor", "melodicMinor"].map((form) => scaleNotes(s.key, form, s.descending, s.clef));
  const faults = rng.shuffle([...otherForms, ...rng.shuffle(INNER.slice()).slice(0, 2).map((i) => withFaults(rng, s.notes, [i]))]);
  const spec = (notes) => ({ clef: s.clef, notes });
  return staveChoices(rng, {
    prompt: `Which is the correctly written scale of ${s.title}?`,
    explanation: `The scale of ${s.title}, is <b>${s.notes.map((n) => M.spelledName(n)).join(" ")}</b>.`,
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, [{ spec: spec(s.notes) }, ...faults.map((notes) => {
    const at = notes.findIndex((n, i) => !M.sameSpelling(n, s.notes[i]));
    return { spec: spec(notes), note: at >= 0 ? `Check the ${ORDINALS[at]} note, ${nameWithSign(notes[at])}.` : undefined };
  })], 3);
}

function wrongNotesQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const right = rng.shuffle(INNER.slice()).slice(0, 2).sort((a, b) => a - b);
  const notes = withFaults(rng, s.notes, right);
  const pairs = INNER.flatMap((a) => INNER.filter((b) => b > a).map((b) => [a, b]));
  const words = (pair) => pair.map((i) => nameWithSign(notes[i])).join(" and ");
  const shared = (pair) => pair.filter((i) => right.includes(i)).length;
  const byWords = new Map(pairs.map((pair) => [words(pair), pair]));
  const spec = { clef: s.clef, notes };
  const ask = `Two notes are wrong in this scale of ${s.title}. Which two?`;
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(plain(ask), spec),
    choices: tieredChoices(rng, words(right), [pairs.filter((p) => shared(p) === 1).map(words), pairs.map(words)]),
    answer: words(right),
    explanation: `${andList(right.map((i) => `${nameWithSign(notes[i])} should be <b>${nameWithSign(s.notes[i])}</b>`))}.` + staffBlock({ clef: s.clef, notes: s.notes }),
    audio: () => audio.sequence(notes),
    meta: s.meta,
  }, (c) => `The scale does have ${nameWithSign(notes[byWords.get(c).find((i) => !right.includes(i))])}.`);
}

function missingNotesQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const [x, y] = pick(rng, INNER.flatMap((a) => INNER.filter((b) => b > a + 1).map((b) => [a, b])));
  const spec = { clef: s.clef, notes: s.notes.map((n, i) => (i === x || i === y ? { ...n, gap: true } : n)) };
  const [wrongX, wrongY] = [misspelt(rng, s.notes[x]), misspelt(rng, s.notes[y])];
  const words = (a, b) => `${nameWithSign(a)} then ${nameWithSign(b)}`;
  const answer = words(s.notes[x], s.notes[y]);
  const notes = {
    [words(wrongX, s.notes[y])]: "The second gap is right. Think again about the first.",
    [words(s.notes[x], wrongY)]: "The first gap is right. Think again about the second.",
    [words(wrongX, wrongY)]: "Both letters are right. Think again about both signs.",
  };
  const ask = `Which two notes fill the gaps in this scale of ${s.title}?`;
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(plain(ask), spec),
    choices: rng.shuffle([answer, ...Object.keys(notes)]),
    answer,
    explanation: `The scale of ${s.title}, is <b>${s.notes.map((n) => M.spelledName(n)).join(" ")}</b>.` + staffBlock({ clef: s.clef, notes: s.notes }),
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, (c) => notes[c]);
}

const stepsOf = (notes) => notes.slice(1).map((n, i) => Math.abs(midi(n) - midi(notes[i])));

function semitonePairsQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const steps = stepsOf(s.notes);
  const pairName = (i) => `${M.spelledName(s.notes[i])}-${M.spelledName(s.notes[i + 1])}`;
  const right = steps.flatMap((step, i) => (step === 1 ? [i] : []));
  const rest = steps.flatMap((step, i) => (step === 1 ? [] : [i]));
  const words = (pairs) => andList(pairs.slice().sort((a, b) => a - b).map(pairName));
  const swaps = right.flatMap((r) => rest.map((x) => ({ x, words: words([...right.filter((y) => y !== r), x]) })));
  const spec = { clef: s.clef, notes: s.notes };
  const ask = `Which pairs of neighbouring notes in this scale of ${s.title}, are a <b>semitone</b> apart?`;
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(plain(ask), spec),
    choices: choices(rng, words(right), swaps.map((x) => x.words)),
    answer: words(right),
    explanation: `The semitones are <b>${words(right)}</b>. ${s.mode === "major" ? "A major scale has them between degrees 3 and 4 and between 7 and 8." : "In a minor scale the 2nd and 3rd degrees are always a semitone apart, and the form decides the rest."}`,
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, (c) => `${pairName(swaps.find((x) => x.words === c).x)} is wider than a semitone.`);
}

const scaleDegree = (i, descending) => (descending ? 7 - i : i) % 7 + 1;

// A statement about a written scale: its widest step, its semitones, or the
// technical name of a degree.
function scaleStatementQuestion(rng, grade) {
  const s = pickScale(rng, grade);
  const steps = stepsOf(s.notes);
  const isTrue = rng.bool();
  const semitones = steps.filter((x) => x === 1).length;
  const augmented = steps.includes(3);
  const degree = rng.int(2, 7);
  const at = s.notes.findIndex((_, i) => scaleDegree(i, s.descending) === degree);
  const claimedAt = isTrue ? at : pick(rng, INNER.filter((i) => i !== at));
  // A lowered 7th is not a leading note, so that name is kept to the forms that raise it.
  const degreeNamed = degree === 7 && s.form === "melodicMinor" && s.descending ? null : {
    says: `The <b>${M.degreeName(degree)}</b> is ${M.spelledName(s.notes[claimedAt])}.`,
    why: `The ${M.degreeName(degree)} is degree ${degree}, which is <b>${M.spelledName(s.notes[at])}</b>.`,
  };
  const { says, why } = pick(rng, [
    { says: `The widest step between neighbouring notes is ${isTrue === augmented ? "an <b>augmented 2nd</b>" : "a <b>major 2nd</b>"}.`,
      why: augmented ? "A harmonic minor scale has an <b>augmented 2nd</b> between its 6th and 7th degrees." : "Every step of this scale is a tone or a semitone, so the widest is a <b>major 2nd</b>." },
    { says: `It has <b>${isTrue ? semitones : semitones === 2 ? 3 : 2}</b> pairs of neighbouring notes a semitone apart.`,
      why: `There are <b>${semitones}</b>: ${andList(steps.flatMap((x, i) => (x === 1 ? [`${M.spelledName(s.notes[i])}-${M.spelledName(s.notes[i + 1])}`] : [])))}.` },
    degreeNamed,
  ].filter(Boolean));
  return trueOrFalse(`This is the scale of ${s.title}. ${says}`, isTrue, [{ clef: s.clef, notes: s.notes }], {
    explanation: why, audio: () => audio.sequence(s.notes), meta: s.meta,
  });
}

const inClef = (n, from, to) => ({ ...M.fromDiatonic(M.diatonic(n) + N.middleLine(to) - N.middleLine(from)), accidental: n.accidental });

// A scale with no clef: which clef makes it a minor scale?
function clefForScaleQuestion(rng, grade) {
  const { clefs } = SCOPE[grade];
  let s, reading;
  const isMinor = (notes) => Object.keys(FORM_NAMES).filter((f) => f !== "major").concat("naturalMinor")
    .some((form) => stepsOf(M.scaleInDirection("A", form, s.descending)).join() === stepsOf(notes).join());
  do {
    s = pickScale(rng, grade);
    reading = Object.fromEntries(clefs.map((c) => [c, s.notes.map((n) => inClef(n, s.clef, c))]));
  } while (s.mode !== "minor" || clefs.filter((c) => isMinor(reading[c])).length !== 1);
  const spec = { clef: s.clef, hideClef: true, notes: s.notes,
    label: `A scale with no clef, ${s.dir}: ${s.notes.map((n) => `${{ "-2": "double flat ", "-1": "flat ", 0: "", 1: "sharp ", 2: "double sharp " }[n.accidental]}${placeWords(n, s.clef)}`).join(", ")}.` };
  return withNotes({
    prompt: "Which clef makes this a <b>minor</b> scale?" + staffBlock(spec),
    a11yText: a11y("Which clef makes this a minor scale?", spec),
    choices: choices(rng, `${s.clef} clef`, clefs.map((c) => `${c} clef`)),
    answer: `${s.clef} clef`,
    explanation: `In the <b>${s.clef} clef</b> it is the scale of ${s.title}.` + staffBlock({ clef: s.clef, notes: s.notes }),
    audio: () => audio.sequence(s.notes),
    meta: s.meta,
  }, (c) => {
    const [a, b, d] = reading[c.split(" ")[0]];
    return `In the ${c} it would start ${[a, b, d].map((n) => M.spelledName(n)).join(" ")}, which is not how a minor scale ${s.descending ? "comes down" : "begins"}.`;
  });
}

// --- Degrees -----------------------------------------------------------------

// Numbered up to Grade 3 and named after it.
function degreeStatementQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const clef = pick(rng, SCOPE[grade].clefs);
  const notes = scaleNotes(key, mode === "major" ? "major" : "harmonicMinor", false, clef);
  const degree = rng.int(1, 7);
  const isTrue = rng.bool();
  const claimed = isTrue ? degree : pick(rng, [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== degree));
  const name = (d) => (grade < 4 ? `${ORDINALS[d - 1]} degree` : M.degreeName(d));
  const note = notes[degree - 1];
  return trueOrFalse(`This is the <b>${name(claimed)}</b> of <b>${label}</b>.`, isTrue, [{ clef, notes: [note] }], {
    explanation: `${M.spelledName(note)} is the <b>${name(degree)}</b> of ${label}, counting ${keyName(key)} as 1.`,
    audio: () => audio.sequence([notes[0], note]),
    meta: { key, mode },
  });
}

const api = { signatureChoiceQuestion, accidentalsNeededQuestion, accidentalsSpareQuestion, melodyKeyQuestion, scaleChoiceQuestion,
  wrongNotesQuestion, missingNotesQuestion, semitonePairsQuestion, scaleStatementQuestion, clefForScaleQuestion, degreeStatementQuestion };

export default api;
