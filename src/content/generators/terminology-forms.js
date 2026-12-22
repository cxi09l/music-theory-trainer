/* content/generators/terminology-forms.js - questions on terms, instruments
 * and voices in the forms a written exam sets them: a term to match with one
 * like it, and statements to judge.
 *
 * Each takes the seeded rng and a grade and draws on every term, instrument
 * and voice up to that grade. content/exam-forms.js says which skills ask them.
 */
import helpers from "../helpers.js";
import instrumentsData from "../data/instruments.js";
import terminology from "./terminology.js";

const { pick, pickAdded, tieredChoices, withNotes, trueOrFalse, aOrAn, andList } = helpers;
const { INSTRUMENTS, FAMILIES, FAMILY_ADJECTIVE, FAMILY_EXTREMES, FAMILY_WHY, PITCH_WHY, VOICES } = instrumentsData;
const { synonyms, relatedTerms, termSubjects, termIs, termExplain, termsUpTo, termsAt, soundOf, unlike, inFamily, PERCUSSION, membersOf } = terminology;

const alike = (t, pool) => pool.filter((x) => x !== t && x.cat === t.cat && synonyms(x, t));

// The terms up to a grade that have another like them, and those it adds.
const MATCHED = new Map();
function matchedTerms(grade) {
  if (!MATCHED.has(grade)) {
    const all = termsUpTo(grade).filter((t) => alike(t, termsUpTo(grade)).length);
    MATCHED.set(grade, { all, added: all.filter((t) => termsAt(grade).includes(t)) });
  }
  return MATCHED.get(grade);
}

function similarTermQuestion(rng, grade) {
  const pool = termsUpTo(grade);
  const { all, added } = matchedTerms(grade);
  const t = pickAdded(rng, all, added);
  const answer = pick(rng, alike(t, pool));
  const tiers = relatedTerms(t, pool).map((tier) => tier.filter((x) => !synonyms(x, answer)).map((x) => x.term));
  return withNotes({
    prompt: `Which term is closest in meaning to <b>${t.term}</b>?`,
    choices: tieredChoices(rng, answer.term, tiers),
    answer: answer.term,
    explanation: `${termIs(t)} ${termIs(answer)} ${answer.note}`,
    meta: { about: [...termSubjects(t), ...termSubjects(answer)] },
  }, (c) => termIs(pool.find((x) => x.term === c)));
}

function termStatementQuestion(rng, grade) {
  const pool = termsUpTo(grade);
  const t = pickAdded(rng, pool, termsAt(grade));
  const isTrue = rng.bool();
  const other = relatedTerms(t, pool).find((tier) => tier.length);
  return trueOrFalse(`<b>${t.term}</b> means <b>${isTrue ? t.meaning : pick(rng, other).meaning}</b>.`, isTrue, [], { explanation: termExplain(t), meta: { about: termSubjects(t) } });
}

const other = (rng, list, x) => pick(rng, list.filter((y) => y !== x));

// Each returns { says, why, about } for a statement that is true or not as
// asked; `about` names what it tests.
const STATEMENTS = {
  family: (rng, isTrue, pool) => {
    const inst = pick(rng, pool.filter(inFamily));
    const family = isTrue ? inst.family : other(rng, FAMILIES, inst.family);
    return { says: `The <b>${FAMILY_ADJECTIVE[family]}</b> family includes the <b>${inst.name}</b>.`,
      why: `The <b>${FAMILY_ADJECTIVE[inst.family]}</b> family includes the ${inst.name}: ${FAMILY_WHY[inst.family]}.`, about: [inst.name] };
  },
  range: (rng, isTrue) => {
    const family = pick(rng, Object.keys(FAMILY_EXTREMES));
    const extremes = FAMILY_EXTREMES[family];
    const end = pick(rng, ["highest", "lowest"]);
    const members = membersOf(family);
    return { says: `Of the ${andList(members)}, the <b>${isTrue ? extremes[end] : other(rng, members, extremes[end])}</b> sounds <b>${end}</b>.`,
      why: `The <b>${extremes[end]}</b> sounds ${end}: ${extremes.why}.`, about: [extremes[end]] };
  },
  pitch: (rng, isTrue, pool) => {
    const inst = pick(rng, PERCUSSION.filter((i) => pool.includes(i)));
    const claimed = isTrue ? inst.pitch : other(rng, ["definite", "indefinite"], inst.pitch);
    return { says: `The sounds of the <b>${inst.name}</b> are of <b>${claimed} pitch</b>.`,
      why: `The sounds of the ${inst.name} are of <b>${inst.pitch} pitch</b>: ${PITCH_WHY[inst.pitch]}.`, about: [inst.name] };
  },
  sound: (rng, isTrue, pool) => {
    const inst = pick(rng, pool);
    return { says: `This is what produces the sound of the <b>${inst.name}</b>: <b>${isTrue ? soundOf(inst) : pick(rng, unlike(soundOf(inst)))}</b>.`,
      why: `The sound of the ${inst.name} comes from <b>${soundOf(inst)}</b>.`, about: [inst.name] };
  },
  clef: (rng, isTrue, pool) => {
    const inst = pick(rng, pool.filter((i) => i.clef));
    const clef = isTrue ? inst.clef : pick(rng, ["treble", "alto", "tenor", "bass"].filter((c) => c !== inst.clef && c !== inst.upper));
    return { says: `Music for the <b>${inst.name}</b> is normally written in the <b>${clef} clef</b>.`,
      why: `Music for the ${inst.name} is normally written in the <b>${inst.clef} clef</b>${inst.upper ? `, with the ${inst.upper} clef for its higher notes` : ""}.`, about: [inst.name] };
  },
  voice: (rng, isTrue) => {
    const [high, low] = rng.shuffle(VOICES.map((_, i) => i)).slice(0, 2).sort((a, b) => a - b).map((i) => VOICES[i].name);
    const first = rng.bool() ? high : low;
    const second = first === high ? low : high;
    return { says: `${aOrAn(first) === "an" ? "An" : "A"} <b>${first}</b> voice has a <b>${(first === low) === isTrue ? "lower" : "higher"}</b> range than ${aOrAn(second)} <b>${second}</b> voice.`,
      why: `From highest to lowest the voices are ${andList(VOICES.map((v) => v.name))}.`, about: [high, low] };
  },
};
const STATEMENT_KINDS = { 4: ["family", "range", "pitch"], 5: Object.keys(STATEMENTS) };

function instrumentStatementQuestion(rng, grade) {
  const isTrue = rng.bool();
  const pool = INSTRUMENTS.filter((i) => i.lvl <= grade);
  const { says, why, about } = STATEMENTS[pick(rng, STATEMENT_KINDS[grade])](rng, isTrue, pool);
  return trueOrFalse(says, isTrue, [], { explanation: why, meta: { about } });
}

const api = { similarTermQuestion, termStatementQuestion, instrumentStatementQuestion };

export default api;
