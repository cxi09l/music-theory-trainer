/* content/generators/harmony-forms.js - questions on triads and chords in the
 * forms a written exam sets them: statements to judge, triads to find the key
 * of, and chords to name in a passage.
 *
 * Each takes the seeded rng and a grade and draws on everything WRITTEN_SCOPE
 * gives that grade. content/exam-forms.js says which skills ask them.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import staffSound from "../../staff-sound.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";

const { pick, choices, tieredChoices, withNotes, trueOrFalse, staffBlock, a11y, noteList, placeFrom, stepInKey } = helpers;
const { keyLabel, gradeKeys, pickGradeKey, scopeChords } = buildTasks;
const SCOPE = curriculum.WRITTEN_SCOPE;

// `chord` in root position or inversion, on the staff of `clef`.
const onStaff = (chord, clef) => placeFrom(chord, M.fromDiatonic(N.middleLine(clef) - 5));
const triadSpec = (key, mode, degree, clef) => ({ clef, notes: [onStaff(M.triad(key, mode, degree), clef)] });

// "This is the tonic triad of D major", or of the grade's other chords.
function triadStatementQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const clef = pick(rng, SCOPE[grade].clefs);
  const { degrees } = scopeChords(grade);
  const degree = pick(rng, degrees);
  const isTrue = rng.bool();
  const right = triadSpec(key, mode, degree, clef);
  const [root, third, fifth] = right.notes[0];
  const wrong = [
    { ...right, notes: [[root, M.spelled(third.letter, third.accidental + (M.interval(root, third).quality === "major" ? -1 : 1), third.octave), fifth]] },
    ...degrees.filter((d) => d !== degree).map((d) => triadSpec(key, mode, d, clef)),
    triadSpec(key, mode, degree === 1 ? pick(rng, [4, 5]) : 1, clef),
  ];
  const spec = isTrue ? right : pick(rng, wrong);
  const name = M.degreeName(degree);
  return trueOrFalse(`This is the <b>${name} triad</b> of <b>${label}</b>.`, isTrue, [spec], {
    explanation: `The ${name} triad of ${label} is <b>${noteList(right.notes[0])}</b>${isTrue ? "" : `, and this one is ${noteList(spec.notes[0])}`}.`,
    audio: () => audio.chord(spec.notes[0]),
    meta: { key, mode },
  });
}

function triadKeyQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const spec = triadSpec(key, mode, 1, pick(rng, SCOPE[grade].clefs));
  const tonic = (k) => M.triad(k.key, k.mode, 1);
  const letters = (k) => tonic(k).map((n) => n.letter);
  const here = letters({ key, mode });
  const others = gradeKeys(grade).filter((k) => keyLabel(k) !== label);
  const sharing = others.filter((k) => letters(k).filter((l) => here.includes(l)).length >= 2);
  const byLabel = new Map(others.map((k) => [keyLabel(k), k]));
  return withNotes({
    prompt: "Which key is this the <b>tonic triad</b> of?" + staffBlock(spec),
    a11yText: a11y("Which key is this the tonic triad of?", spec),
    choices: tieredChoices(rng, label, [sharing.map(keyLabel), others.map(keyLabel)]),
    answer: label,
    explanation: `The lowest note of a tonic triad in root position is the key note, and the 3rd above it shows whether the key is major or minor. <b>${noteList(spec.notes[0])}</b> is the tonic triad of ${label}.`,
    audio: () => audio.chord(spec.notes[0]),
    meta: { key, mode },
  }, (c) => `The tonic triad of <b>${c}</b> is ${noteList(tonic(byLabel.get(c)))}.`);
}

const INVERSIONS = ["", ", first inversion", ", second inversion"];
const BASS_FLOOR = M.spelled("F", 0, 2);

// Three bars for keyboard, one chord to each, with the melody moving over
// them; the chord marked is the one to name.
function passageChordQuestion(rng, grade) {
  const { key, mode, label } = pickGradeKey(rng, grade);
  const { degrees, inversions } = scopeChords(grade);
  const sig = M.keySignature(key, mode);
  const asked = rng.int(0, 2);
  const chords = [];
  for (let i = 0; i < 3; i++) {
    const degree = pick(rng, degrees.filter((d) => !chords.length || d !== chords[i - 1].degree));
    chords.push({ degree, inversion: pick(rng, inversions) });
  }
  const spelled = ({ degree, inversion }) => M.triad(key, mode, degree, inversion);
  const name = ({ degree, inversion }) => M.romanNumeral(key, mode, degree) + INVERSIONS[inversion];
  const bass = chords.map((c) => placeFrom(spelled(c), BASS_FLOOR).map((n) => ({ ...n, duration: "h" })));
  const melody = chords.flatMap((c, i) => {
    const [first, second] = rng.shuffle(onStaff(spelled(c), "treble")).slice(0, 2);
    const moves = [second, stepInKey(first, pick(rng, [-1, 1]), sig)];
    return [{ ...first, duration: "q", mark: i === asked }, { ...pick(rng, moves), duration: "q" }];
  });
  const spec = {
    brace: true,
    staves: [
      { clef: "treble", keySignature: sig, timeSignature: "2/4", accidentals: "bar", notes: melody, barlines: [1, 3], endBar: "final" },
      { clef: "bass", keySignature: sig, timeSignature: "2/4", accidentals: "bar", notes: bass, barlines: [0, 1], endBar: "final" },
    ],
  };
  const answer = name(chords[asked]);
  const all = degrees.flatMap((degree) => inversions.map((inversion) => ({ degree, inversion })));
  const near = all.filter((c) => c.degree === chords[asked].degree || c.inversion === chords[asked].inversion);
  const byName = new Map(all.map((c) => [name(c), c]));
  const position = inversions.length > 1 ? " and its position" : "";
  return withNotes({
    prompt: `The key is <b>${label}</b>. Name the chord in the bar marked *${position}.` + staffBlock(spec),
    a11yText: a11y(`The key is ${label}. Name the chord in the marked bar${position}.`, spec),
    choices: degrees.length * inversions.length > 4 ? tieredChoices(rng, answer, [near.map(name), all.map(name)]) : choices(rng, answer, all.map(name)),
    answer,
    explanation: `The left hand has <b>${noteList(bass[asked])}</b>. Stacked in thirds that is ${noteList(M.triad(key, mode, chords[asked].degree))}, the ${M.degreeName(chords[asked].degree)} triad${inversions.length > 1 ? `, with ${M.spelledName(bass[asked][0])} in the bass` : ""}: <b>${answer}</b>.`,
    audio: () => audio.events(staffSound.soundOf(spec)),
    meta: { key, mode },
  }, (c) => { const notes = spelled(byName.get(c)); return `<b>${c}</b> is ${noteList(notes)}, with ${M.spelledName(notes[0])} in the bass.`; });
}

const api = { triadStatementQuestion, triadKeyQuestion, passageChordQuestion };

export default api;
