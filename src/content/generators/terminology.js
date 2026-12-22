/* content/generators/terminology.js - question generators for the terminology
 * strand: terms, signs, ornaments, and instruments and voices.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
import M from "../../music.js";
import N from "../../notation.js";
import audio from "../../audio.js";
import curriculum from "../../core/curriculum-manifest.js";
import helpers from "../helpers.js";
import ornamentsData from "../data/ornaments.js";
import termsData from "../data/terms.js";
import signsData from "../data/signs.js";
import instrumentsData from "../data/instruments.js";
import buildTasks from "../build-tasks.js";

const { pick, pickAdded, choices, tieredChoices, staffBlock, a11y, aOrAn, andList, clefWalk, cap, noteList, stepInKey, phrase,
  tieSpec, withNotes } = helpers;
const { pickScopeKey } = buildTasks;
const { ORNAMENTS, ORNAMENT_HISTORY } = ornamentsData;
const { TERMS, LANG_NAME } = termsData;
const { SIGNS } = signsData;
const { INSTRUMENTS, FAMILY_SOUND, LIKE_SOUNDS, CLEF_WHY, FAMILIES, FAMILY_ADJECTIVE, FAMILY_EXTREMES, FAMILY_WHY,
  PITCH_WHY, VOICES } = instrumentsData;
const SCOPE = curriculum.WRITTEN_SCOPE;

const ornamentIs = (o) => `${cap(aOrAn(o.name))} <b>${o.name}</b> is ${o.desc}.`;
const ornamentLooks = (o) => `The sign for ${aOrAn(o.name)} <b>${o.name}</b> is ${o.looks}.`;
const nameOrigin = (o) => (o.ety ? `The name is ${o.ety}.` : `It is also called by its Italian name, ${o.alias}.`);

const named = (list, name) => list.find((x) => x.name === name);

function realise(o, main, sig) { return o.shape.map((step) => stepInKey(main, step, sig)); }

function withSign(o, main, sig) {
  if (o.sign.ornament) return Object.assign({}, main, { ornament: o.sign.ornament });
  return Object.assign({}, main, { grace: { note: stepInKey(main, o.shape[0], sig), slash: !!o.sign.slash } });
}

const G4_ORNAMENT_NOTES = [["E", 4], ["F", 4], ["G", 4], ["A", 4], ["B", 4], ["C", 5], ["D", 5], ["E", 5]];

// Grade 4: recognise an ornament sign drawn on the staff.
function ornamentQuestion(rng) {
  const o = pick(rng, ORNAMENTS);
  const [letter, octave] = pick(rng, G4_ORNAMENT_NOTES);
  const main = M.spelled(letter, 0, octave);
  const spec = { clef: "treble", notes: [withSign(o, main, null)] };
  const played = realise(o, main, null);
  const playIt = () => audio.sequence(played, 0.13, 0.16);
  const sounds = `On this ${letter} it sounds <b>${noteList(played)}</b>.`;
  if (rng.bool(0.6)) {
    return withNotes({
      prompt: `Which ornament does this sign show?` + staffBlock(spec),
      a11yText: a11y("Which ornament does this sign show?", spec),
      choices: choices(rng, o.name, ORNAMENTS.map((x) => x.name)),
      answer: o.name,
      explanation: `${cap(o.looks)} marks ${aOrAn(o.name)} <b>${o.name}</b>: ${o.desc}. ${sounds} ${nameOrigin(o)} ${ORNAMENT_HISTORY}`,
      audio: playIt,
      meta: { about: [o.name] },
    }, (c) => ornamentLooks(named(ORNAMENTS, c)));
  }
  return withNotes({
    prompt: `What does the ornament sign on this note tell the player to do?` + staffBlock(spec),
    a11yText: a11y("What does the ornament sign on this note tell the player to do?", spec),
    choices: choices(rng, o.desc, ORNAMENTS.map((x) => x.desc)),
    answer: o.desc,
    explanation: `This is ${aOrAn(o.name)} <b>${o.name}</b>: ${o.desc}. ${sounds} ${nameOrigin(o)} ${ORNAMENT_HISTORY}`,
    audio: playIt,
    meta: { about: [o.name] },
  }, (c) => ornamentLooks(ORNAMENTS.find((x) => x.desc === c)));
}

// Grade 5: read an ornament written out in a key and name the sign that
// replaces it. The other direction, realising a sign, is not set until Grade 6.
// Restricted to the multi-note ornaments, whose realisations are distinctive.
const REALISED_ORNAMENTS = ORNAMENTS.filter((o) => o.shape.length >= 3);
function ornamentSignQuestion(rng) {
  const o = pick(rng, REALISED_ORNAMENTS);
  const { key, mode, label: k } = pickScopeKey(rng, 5);
  const sig = M.keySignature(key, mode);
  const main = stepInKey(M.spelled("E", 0, 4), rng.int(0, 7), sig);
  const played = realise(o, main, sig);
  const written = played.map((n, i) => Object.assign({}, n, { duration: i === played.length - 1 ? "q" : "16" }));
  const spec = { clef: "treble", keySignature: sig, notes: written, beams: [[0, played.length - 2]] };
  return withNotes({
    prompt: `In <b>${k}</b>, this ornament is written out in full. Which ornament sign does it stand for?` + staffBlock(spec),
    a11yText: a11y(`In ${k}, this ornament is written out in full. Which ornament sign does it stand for?`, spec),
    choices: choices(rng, o.name, ORNAMENTS.map((x) => x.name)),
    answer: o.name,
    explanation: `${noteList(played)} is ${aOrAn(o.name)} <b>${o.name}</b> on ${M.spelledName(main)}: ${o.desc}. A composer writes ${o.looks} instead, and the player takes the upper and lower notes from the key signature.`,
    audio: () => audio.sequence(played, 0.13, 0.16),
    meta: { about: [o.name] },
  }, (c) => ornamentIs(named(ORNAMENTS, c)));
}
// Each grade's list is shared between callers, so it is frozen.
function byGrade(list, keep) {
  const cache = new Map();
  return (lvl) => {
    if (!cache.has(lvl)) cache.set(lvl, Object.freeze(list.filter((x) => keep(x.lvl, lvl))));
    return cache.get(lvl);
  };
}
const upToGrade = (list) => byGrade(list, (x, lvl) => x <= lvl);
const termsUpTo = upToGrade(TERMS);
const termsAt = byGrade(TERMS, (x, lvl) => x === lvl);
const groupsOf = (t) => [].concat(t.same || []);
const synonyms = (a, b) => a === b || a.meaning === b.meaning || groupsOf(a).some((g) => groupsOf(b).indexOf(g) !== -1);

// Closest relatives first: French tempo words beside French tempo words.
function relatedTerms(t, pool) {
  const others = pool.filter((x) => !synonyms(x, t));
  return [
    others.filter((x) => x.cat === t.cat && x.lang === t.lang),
    others.filter((x) => x.cat === t.cat),
    others.filter((x) => x.lang === t.lang),
    others,
  ];
}

// What a question on a term or sign tests, for meta.about. The two lists can
// hold one thing under both headings ("Fermata (pause)" and "pause
// (fermata)"), and two terms can share a meaning.
const nameKeys = (name) => name.toLowerCase().replace(" hairpin", "").split(/[(),]/).map((x) => x.trim()).filter(Boolean);
const termSubjects = (t) => [...nameKeys(t.term), t.meaning];
const signSubjects = (x) => [...nameKeys(x.name), x.meaning];

// How a term appears on a score: the abbreviation or dynamic letters where
// there are some, and expression words in lower case.
function writtenForm(t) {
  if (t.written) return t.written;
  const m = /^(.*?) \((.+)\)$/.exec(t.term);
  let word = t.term;
  if (m) {
    if (N.isDynamicLetters(m[1])) return m[1];
    const abbreviation = m[2].split(", ")[0];
    word = /\.$/.test(abbreviation) ? abbreviation : m[1];
  }
  return t.cat === "tempo" ? word : word[0].toLowerCase() + word.slice(1);
}

const termLabel = (t) => `<b>${t.term}</b> (${LANG_NAME[t.lang]})`;
const termIs = (t) => `<b>${t.term}</b> means <b>${t.meaning}</b>.`;
const termNote = (pool) => (c) => termIs(pool.find((x) => x.term === c));
const termExplain = (t) => `${termLabel(t)} means <b>${t.meaning}</b>. ${t.note}`;

function termMeaningQuestion(rng, t, pool) {
  return withNotes({
    prompt: `What does <b>${t.term}</b> (${t.lang}) mean?`,
    choices: tieredChoices(rng, t.meaning, relatedTerms(t, pool).map((tier) => tier.map((x) => x.meaning))),
    answer: t.meaning,
    explanation: termExplain(t),
    meta: { about: termSubjects(t) },
  }, (c) => `That is what <b>${pool.find((x) => x.meaning === c).term}</b> means.`);
}

function meaningTermQuestion(rng, t, pool) {
  return withNotes({
    prompt: `Which term means <b>${t.meaning}</b>?`,
    choices: tieredChoices(rng, t.term, relatedTerms(t, pool).map((tier) => tier.map((x) => x.term))),
    answer: t.term,
    explanation: termExplain(t),
    meta: { about: termSubjects(t) },
  }, termNote(pool));
}

// A short phrase with the term written where a player would meet it:
// dynamics below the stave, words above.
const CONTEXT_CATS = ["tempo", "tempochange", "dynamics", "articulation", "technique", "expression"];
function termInContextQuestion(rng, t, pool) {
  const notes = phrase(rng, 4);
  const mark = writtenForm(t);
  notes[0] = Object.assign({}, notes[0], t.cat === "dynamics" ? { dynamic: mark } : { text: mark });
  const spec = { clef: "treble", timeSignature: "4/4", notes };
  const q = termMeaningQuestion(rng, t, pool);
  return Object.assign(q, {
    prompt: `How should this passage be played?` + staffBlock(spec),
    a11yText: a11y("How should this passage be played?", spec),
    explanation: termExplain(t) + (mark.toLowerCase() === t.term.toLowerCase() ? "" : ` On a score it appears as <i>${mark}</i>.`),
  });
}

const RANKS = {
  pace: { low: "slowest", high: "fastest", order: "From slow to fast" },
  loud: { low: "quietest", high: "loudest", order: "From quiet to loud" },
};

// "Which is the slowest?": four terms of four different ranks.
function extremeQuestion(rng, pool, key) {
  const ranked = pool.filter((x) => x[key]);
  const byRank = new Map();
  rng.shuffle(ranked).forEach((x) => { if (!byRank.has(x[key])) byRank.set(x[key], x); });
  if (byRank.size < 4) return null;
  const options = rng.shuffle([...byRank.values()]).slice(0, 4).sort((a, b) => a[key] - b[key]);
  const low = rng.bool();
  const answer = low ? options[0] : options[options.length - 1];
  const word = low ? RANKS[key].low : RANKS[key].high;
  const order = RANKS[key].order + ": " + options.map((x) => `<b>${x.term}</b> (${x.meaning})`).join(", ") + ".";
  return withNotes({
    prompt: `Which of these is the <b>${word}</b>?`,
    choices: rng.shuffle(options.map((x) => x.term)),
    answer: answer.term,
    explanation: `${order} ${answer.note}`,
    meta: { about: termSubjects(answer) },
  }, termNote(pool));
}

function termQuestion(rng, maxLvl) {
  const pool = termsUpTo(maxLvl);
  const roll = rng.next();
  if (roll < 0.15) {
    const q = extremeQuestion(rng, pool, rng.bool() ? "pace" : "loud");
    if (q) return q;
  }
  const t = pickAdded(rng, pool, termsAt(maxLvl));
  return aboutTerm(rng, t, pool, roll);
}

function aboutTerm(rng, t, pool, roll) {
  if (roll < 0.35 && CONTEXT_CATS.indexOf(t.cat) !== -1) return termInContextQuestion(rng, t, pool);
  if (roll < 0.65) return meaningTermQuestion(rng, t, pool);
  return termMeaningQuestion(rng, t, pool);
}

const signIs = (s) => `The <b>${s.name}</b> sign tells the player to ${s.meaning}.`;
const signLabel = (s) => `<b>${cap(s.name)}</b>: ${s.meaning}. ${s.note}`;
const signsUpTo = upToGrade(SIGNS);
const signsAt = byGrade(SIGNS, (x, lvl) => x === lvl);

function slurOrTieQuestion(rng) {
  const slur = rng.bool();
  const spec = tieSpec(rng, slur);
  const s = SIGNS.find((x) => x.id === (slur ? "slur" : "tie"));
  const ask = "Is the curved line between the bars a tie or a slur?";
  return {
    prompt: ask + staffBlock(spec),
    a11yText: a11y(ask, spec),
    choices: ["a tie", "a slur"],
    answer: slur ? "a slur" : "a tie",
    explanation: `The two notes are ${slur ? "a step apart, so this is a <b>slur</b>" : "the same pitch, so this is a <b>tie</b>"}. ${s.note}`,
    meta: { about: ["slur", "tie"] },
  };
}

function signQuestion(rng, maxLvl) {
  const pool = signsUpTo(maxLvl);
  const roll = rng.next();
  if (roll < 0.2) return slurOrTieQuestion(rng);
  return aboutSign(rng, pick(rng, pool), pool, roll);
}

function aboutSign(rng, s, pool, roll) {
  if (roll < 0.45) {
    return withNotes({
      prompt: `Which sign tells the player to <b>${s.meaning}</b>?`,
      choices: choices(rng, s.name, pool.map((x) => x.name)),
      answer: s.name,
      explanation: signLabel(s),
      meta: { about: signSubjects(s) },
    }, (c) => signIs(named(pool, c)));
  }
  const spec = s.spec(rng);
  const byName = roll < 0.7;
  const field = byName ? "name" : "meaning";
  const ask = byName ? "What is the sign marked on this music called?" : "What does the sign marked on this music tell the player?";
  return withNotes({
    prompt: ask + staffBlock(spec),
    a11yText: a11y(ask, spec),
    choices: choices(rng, s[field], pool.map((x) => x[field])),
    answer: s[field],
    explanation: signLabel(s),
    meta: { about: signSubjects(s) },
  }, (c) => {
    const x = pool.find((other) => other[field] === c);
    return byName ? signIs(x) : `That is what the <b>${x.name}</b> sign tells the player.`;
  });
}
const soundOf = (inst) => inst.sound || FAMILY_SOUND[inst.family];
const SOUNDS = [...new Set(INSTRUMENTS.map(soundOf))];
const aside = (inst) => (inst.note ? " " + inst.note : "");
const inFamily = (inst) => FAMILIES.includes(inst.family);
const familyIs = (family) => `In the <b>${family}</b> family, ${FAMILY_WHY[family]}.`;
const FAMILY_RULE = "A family is defined by <i>how</i> it makes its sound, not its shape or material";
const unlike = (sound) => SOUNDS.filter((s) => !LIKE_SOUNDS.some((group) => group.includes(sound) && group.includes(s)));
const TENOR_CLEF_USERS = INSTRUMENTS.filter((i) => i.upper);
const TREBLE_CLEF_READERS = INSTRUMENTS.filter((i) => i.clef === "treble").map((i) => i.name);
const CLEF_READERS = INSTRUMENTS.filter((i) => i.clef);
const TWO_STAVE = INSTRUMENTS.filter((i) => i.staves);
const readsClef = (c) => `The <b>${c}</b> normally reads the ${named(INSTRUMENTS, c).clef} clef.`;
function instrumentClefQuestion(rng) {
  const r = rng.next();
  if (r < 0.2) {
    const inst = pick(rng, TENOR_CLEF_USERS);
    return withNotes({
      prompt: `Which of these instruments regularly switches to the <b>tenor clef</b> for its higher notes?`,
      choices: choices(rng, inst.name, TREBLE_CLEF_READERS),
      answer: inst.name,
      explanation: `The <b>${inst.name}</b> normally reads the ${inst.clef} clef and moves to the tenor clef (a C clef with middle C on the fourth line) for higher passages, so they stay on the stave instead of climbing a ladder of ledger lines. The ${andList(TENOR_CLEF_USERS.map((i) => i.name))} all do this; the other choices already read the treble clef.`,
      meta: { about: [inst.name] },
    }, readsClef);
  }
  if (r < 0.4) {
    const inst = pick(rng, TWO_STAVE);
    return withNotes({
      prompt: `Which of these instruments normally reads from <b>two staves</b>, treble and bass, joined by a brace?`,
      choices: choices(rng, inst.name, CLEF_READERS.map((i) => i.name)),
      answer: inst.name,
      explanation: `The <b>${inst.name}</b> covers too wide a range for one clef, so its part sits on two staves joined by a brace: the treble clef above, the bass clef below. The ${andList(TWO_STAVE.map((i) => i.name))} all read this way; the other choices each read one clef.${aside(inst)}`,
      meta: { about: [inst.name] },
    }, readsClef);
  }
  const inst = pick(rng, CLEF_READERS);
  return withNotes({
    prompt: `Which clef does the <b>${inst.name}</b> normally read?`,
    choices: choices(rng, inst.clef, SCOPE[5].clefs),
    answer: inst.clef,
    explanation: `The ${inst.name} reads the <b>${inst.clef} clef</b>: ${CLEF_WHY[inst.clef]}.${inst.upper ? ` Its higher passages switch to the ${inst.upper} clef.` : ""} Each instrument uses the clef that keeps its usual range on the stave.`,
    meta: { about: [inst.name] },
  }, (c) => CLEF_WHY[c] && `${cap(c)} clef: ${CLEF_WHY[c]}.`);
}
function instrumentSoundQuestion(rng) {
  const inst = pick(rng, INSTRUMENTS);
  const saxophone = inst.family === "woodwind" ? ": the metal saxophone is woodwind because it uses a reed" : "";
  const family = inFamily(inst) ? `, which places it in the ${inst.family} family. ${FAMILY_RULE}${saxophone}` : "";
  return withNotes({
    prompt: `How does the <b>${inst.name}</b> produce its sound?`,
    choices: choices(rng, soundOf(inst), unlike(soundOf(inst))),
    answer: soundOf(inst),
    explanation: `The ${inst.name} sounds by <b>${soundOf(inst)}</b>${family}.${aside(inst)}`,
    meta: { about: [inst.name] },
  }, (c) => `That is how the <b>${INSTRUMENTS.find((x) => soundOf(x) === c).name}</b> makes its sound.`);
}

const PERCUSSION = INSTRUMENTS.filter((i) => i.pitch);
// Definite or indefinite pitch, from the percussion of grades up to maxLvl.
function percussionPitchQuestion(rng, maxLvl) {
  const pool = PERCUSSION.filter((i) => i.lvl <= maxLvl);
  const inst = pick(rng, pool);
  const why = `The <b>${inst.name}</b> is of <b>${inst.pitch} pitch</b>: ${PITCH_WHY[inst.pitch]}.${aside(inst)}`;
  if (rng.bool()) {
    return {
      prompt: `Does the <b>${inst.name}</b> play sounds of definite or indefinite pitch?`,
      choices: ["definite pitch", "indefinite pitch"],
      answer: `${inst.pitch} pitch`,
      explanation: why,
      meta: { about: [inst.name] },
    };
  }
  return withNotes({
    prompt: `Which of these percussion instruments plays sounds of <b>${inst.pitch} pitch</b>?`,
    choices: choices(rng, inst.name, pool.filter((i) => i.pitch !== inst.pitch).map((i) => i.name)),
    answer: inst.name,
    explanation: `${why} The other choices are of ${inst.pitch === "definite" ? "indefinite" : "definite"} pitch.`,
    meta: { about: [inst.name] },
  }, (c) => `The <b>${c}</b> is of ${named(pool, c).pitch} pitch.`);
}

const TRANSPOSING = INSTRUMENTS.filter((i) => i.transposes);
const AT_PITCH = INSTRUMENTS.filter((i) => !i.transposes && !i.octave && i.family !== "percussion");
function transposingQuestion(rng) {
  const inst = pick(rng, TRANSPOSING);
  return withNotes({
    prompt: `Which of these is a <b>transposing</b> instrument, whose written notes sound at a different pitch?`,
    choices: choices(rng, inst.name, AT_PITCH.map((i) => i.name)),
    answer: inst.name,
    explanation: `The <b>${inst.name}</b> transposes: ${inst.transposes}. Its part is written so that the same written note always takes the same fingering. The other choices sound the notes as written.${aside(inst)}`,
    meta: { about: [inst.name] },
  }, (c) => `The <b>${c}</b> sounds its notes as written.`);
}

const FAMILY_MEMBERS = INSTRUMENTS.filter(inFamily);
function instrumentFamilyQuestion(rng) {
  const inst = pick(rng, FAMILY_MEMBERS);
  return withNotes({
    prompt: `Which family does the <b>${inst.name}</b> belong to?`,
    choices: choices(rng, inst.family, FAMILIES),
    answer: inst.family,
    explanation: `The ${inst.name} is ${aOrAn(FAMILY_ADJECTIVE[inst.family])} <b>${FAMILY_ADJECTIVE[inst.family]}</b> instrument: ${FAMILY_WHY[inst.family]}. ${FAMILY_RULE}.${aside(inst)}`,
    meta: { about: [inst.name] },
  }, familyIs);
}

const voiceOrder = (list) => "From highest to lowest: " + list.map((v) => v.name).join(", ") + ".";
const voiceIs = (c) => `The <b>${c}</b> is the ${named(VOICES, c).note}.`;
function voiceQuestion(rng) {
  if (rng.bool()) {
    const four = rng.shuffle(VOICES).slice(0, 4).sort((a, b) => VOICES.indexOf(a) - VOICES.indexOf(b));
    const low = rng.bool();
    const v = low ? four[3] : four[0];
    return withNotes({
      prompt: `Which of these voices is the <b>${low ? "lowest" : "highest"}</b>?`,
      choices: rng.shuffle(four.map((x) => x.name)),
      answer: v.name,
      explanation: `${voiceOrder(four)} The <b>${v.name}</b> is the ${v.note}: ${v.why}.`,
      meta: { about: [v.name] },
    }, voiceIs);
  }
  const v = pick(rng, VOICES);
  return withNotes({
    prompt: `Which voice is the <b>${v.note}</b>?`,
    choices: choices(rng, v.name, VOICES.map((x) => x.name)),
    answer: v.name,
    explanation: `The <b>${v.name}</b> is the ${v.note} - ${v.why}. ${voiceOrder(VOICES)}`,
    meta: { about: [v.name] },
  }, voiceIs);
}

// The Grade 4 instruments a single-staff passage can be written for.
// Percussion is left out: most of it is unpitched, so it has no clear highest
// or lowest member.
const PASSAGE_INSTRUMENTS = INSTRUMENTS.filter((i) => i.lvl === 4 && i.family !== "percussion");
const membersOf = (family) => PASSAGE_INSTRUMENTS.filter((i) => i.family === family).map((i) => i.name);

const PASSAGE_KINDS = {
  family: (rng, inst) => ({
    question: `Which family of instruments does the ${inst.name} belong to?`,
    answer: inst.family,
    distractors: FAMILIES,
    why: `The ${inst.name} is in the <b>${inst.family}</b> family: ${FAMILY_WHY[inst.family]}.`,
  }),
  relative: (rng, inst) => {
    const answer = pick(rng, membersOf(inst.family).filter((m) => m !== inst.name));
    return {
      question: `Which of these instruments belongs to the same family as the ${inst.name}?`,
      answer,
      distractors: PASSAGE_INSTRUMENTS.filter((i) => i.family !== inst.family).map((i) => i.name),
      why: `The ${inst.name} and the <b>${answer}</b> are both ${FAMILY_ADJECTIVE[inst.family]} instruments: ${FAMILY_WHY[inst.family]}. The other choices are in other families.`,
    };
  },
  extreme: (rng, inst) => {
    const end = pick(rng, ["highest", "lowest"]);
    const adj = FAMILY_ADJECTIVE[inst.family];
    const extremes = FAMILY_EXTREMES[inst.family];
    return {
      question: `The ${inst.name} is ${aOrAn(adj)} ${adj} instrument. Which ${adj} instrument sounds <b>${end}</b>?`,
      answer: extremes[end],
      distractors: membersOf(inst.family),
      why: `Of the ${andList(membersOf(inst.family))}, the <b>${extremes[end]}</b> sounds ${end}: ${extremes.why}.`,
    };
  },
};

// One question about a passage's instrument: { question, answer, choices, why }.
function passageKindQuestion(rng, inst) {
  const kind = PASSAGE_KINDS[pick(rng, Object.keys(PASSAGE_KINDS))](rng, inst);
  return Object.assign(kind, { choices: choices(rng, kind.answer, kind.distractors) });
}

// The passage sits around the middle of the instrument's usual clef, well
// inside its range.
function instrumentPassageQuestion(rng) {
  const inst = pick(rng, PASSAGE_INSTRUMENTS);
  const spec = { clef: inst.clef, notes: clefWalk(rng, inst.clef, 2, 3, 6).map(M.fromDiatonic), accidentals: "none" };
  const { question, answer, choices: list, why } = passageKindQuestion(rng, inst);
  const text = `This passage is for the <b>${inst.name}</b>. ${question}`;
  return withNotes({
    prompt: text + staffBlock(spec),
    a11yText: a11y(text.replace(/<[^>]+>/g, ""), spec),
    choices: list,
    answer,
    explanation: `<b>${cap(answer)}.</b> ${why}`,
    meta: { about: [inst.name] },
  }, (c) => {
    if (FAMILIES.includes(c)) return familyIs(c);
    const { family } = named(INSTRUMENTS, c);
    const adjective = FAMILY_ADJECTIVE[family];
    return family !== inst.family && `The <b>${c}</b> is ${aOrAn(adjective)} ${adjective} instrument.`;
  });
}

function instrumentQuestion(rng) {
  const r = rng.next();
  if (r < 0.2) return instrumentClefQuestion(rng);
  if (r < 0.4) return instrumentSoundQuestion(rng);
  if (r < 0.55) return instrumentFamilyQuestion(rng);
  if (r < 0.7) return percussionPitchQuestion(rng, 5);
  if (r < 0.8) return transposingQuestion(rng);
  return voiceQuestion(rng);
}

const api = { relatedTerms, termIs, termExplain, soundOf, unlike, inFamily, PERCUSSION, membersOf, ornamentQuestion, ornamentSignQuestion, synonyms, termSubjects, signSubjects, termQuestion, signQuestion, aboutTerm, aboutSign,
  instrumentQuestion, instrumentPassageQuestion, percussionPitchQuestion, termMeaningQuestion, termsUpTo, termsAt, signsUpTo, signsAt,
  writtenForm, realise, withSign, passageKindQuestion, PASSAGE_INSTRUMENTS };

export default api;
