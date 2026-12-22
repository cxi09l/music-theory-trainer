// What a generated question draws from the written scope table: the key,
// metre and clefs it is set in, and every scope value its prompt, read-aloud
// text, choices, answer or meta name, grouped by the table's facts.
import { staffSpecsIn } from "./staff-specs.js";
import RM from "../src/rhythm-model.js";

const { music } = globalThis.MTT;

// The key a question is set in: from its meta where it records one, else the
// first "<key> <mode>" the prompt sets in bold or opens with ("In C major, ..."),
// which is how keyed generators name their key. Questions that never show their
// key (interval drills) record it in meta.
const KEY_IN_PROMPT = /(?:<b>|^In )([A-G][♭♯b#]?) (?:(?:natural|harmonic|melodic) )?(major|minor)\b/;
const asciiKey = (key) => key.replace("♭", "b").replace("♯", "#");
export function keyOf(q) {
  if (q.meta && q.meta.key && q.meta.mode) return { key: q.meta.key, mode: q.meta.mode };
  const m = KEY_IN_PROMPT.exec(q.prompt);
  return m && { key: asciiKey(m[1]), mode: m[2] };
}

const stavesIn = (html) => staffSpecsIn(html).flatMap((spec) => spec.staves || [spec]);
export const stavesOf = (q) => stavesIn(q.prompt);
// Every staff the learner reads: in the prompt and in the choices.
export const stavesShown = (q) => [q.prompt, ...(q.choices || [])].flatMap(stavesIn);
// The note values drawn on them, or the rests.
const valuesDrawn = (q, rests) => stavesShown(q).flatMap((staff) => staff.notes || []).flat()
  .filter((n) => n.duration && !n.wholeBar && !!n.rest === rests)
  .map((n) => RM.valueName({ duration: n.duration, dots: n.dots || 0, rest: rests }));

// The common-time and alla breve signs written in place of their metres.
export const METRE_OF_SIGN = { C: "4/4", "C|": "2/2" };
const staffMetre = (ts) => METRE_OF_SIGN[ts] || ts;

export function metreOf(q) {
  if (q.buildTask && q.buildTask.timeSignature) return q.buildTask.timeSignature;
  return q.meta && (q.meta.type === "timesig" || q.meta.type === "metre") ? q.meta.sig : null;
}

export function clefsOf(q) {
  const clefs = stavesOf(q).map((staff) => staff.clef).filter(Boolean);
  if (q.buildTask) clefs.push(q.buildTask.clef);
  if (q.meta && q.meta.type === "clefRead") clefs.push(q.meta.clef);
  return clefs;
}

const VALUE = "(?:(?:double-)?dotted )?(?:breve|semibreve|minim|crotchet|quaver|semiquaver|demisemiquaver)";
const NUMBER = "(?:\\d+(?:st|nd|rd|th)|octave|unison)";
const INVERSION_LETTER = { first: "b", second: "c" };
const singular = (word) => word.replace(/s$/, "");
const all = (text, re) => [...text.matchAll(re)].map((m) => m[0]);

// Each fact the table records, with the values a question names for it. `text`
// reads one piece of question text (the prompt, a choice or the answer); `meta`
// reads the question's meta; `choice` reads one whole choice.
const VALUE_RE = new RegExp(`\\b${VALUE}(?!s? rest)(?=s?\\b)`, "g");
const REST_RE = new RegExp(`\\b${VALUE}s? rests?\\b`, "g");
const NUMBER_RE = new RegExp(`^${NUMBER}$`);
const INTERVAL_RE = new RegExp(`\\b(?:perfect|major|minor|augmented|diminished) ${NUMBER}(?=s?\\b)`, "g");
export const FACTS = {
  keys: {
    allowed: (scope) => [...scope.majorKeys.map((k) => `${k} major`), ...scope.minorKeys.map((k) => `${k} minor`)],
    text: (t) => [...t.matchAll(/\b([A-G][♭♯b#]?) (major|minor)\b/g)].map((m) => `${asciiKey(m[1])} ${m[2]}`),
    question: (q) => [keyOf(q)].filter(Boolean).map(({ key, mode }) => `${key} ${mode}`),
  },
  keySignatures: {
    allowed: (scope) => [...scope.majorKeys.map((k) => music.keySignature(k, "major")),
      ...scope.minorKeys.map((k) => music.keySignature(k, "minor"))].map(music.sigCount),
    text: (t) => all(t, /\b[1-7] (?:sharp|flat)s?\b/g).map((s) => (s.startsWith("1 ") ? s : s.replace(/s?$/, "s"))),
  },
  timeSignatures: {
    allowed: (scope) => scope.timeSignatures,
    text: (t) => all(t, /\b\d{1,2}\/\d{1,2}\b/g),
    question: (q) => [metreOf(q), ...stavesShown(q).map((staff) => staff.timeSignature && staffMetre(staff.timeSignature))].filter(Boolean),
  },
  clefs: {
    allowed: (scope) => scope.clefs,
    text: (t) => [...t.matchAll(/\b(treble|bass|alto|tenor) (?:clef|staff|stave)\b/g)].map((m) => m[1]),
    question: (q) => [...clefsOf(q), ...stavesShown(q).map((staff) => staff.clef).filter(Boolean)],
  },
  noteValues: {
    allowed: (scope) => scope.noteValues,
    text: (t) => all(t, VALUE_RE),
    question: (q) => valuesDrawn(q, false),
  },
  rests: {
    allowed: (scope) => scope.rests,
    text: (t) => all(t, REST_RE).map((r) => `${singular(r.replace(/ rests?$/, ""))} rest`),
    question: (q) => valuesDrawn(q, true),
  },
  tuplets: {
    allowed: (scope) => scope.tuplets,
    text: (t) => all(t, /\b(?:duplet|triplet|quadruplet|quintuplet|sextuplet|septuplet)(?=s?\b)/g),
  },
  intervalNumbers: {
    allowed: (scope) => scope.intervalNumbers,
    choice: (c) => (NUMBER_RE.test(c) ? [c] : []),
    meta: (m) => (m.type === "intervalNumber" ? [music.ordinal(m.number)] : []),
  },
  intervals: {
    allowed: (scope) => scope.intervals,
    text: (t) => all(t, INTERVAL_RE),
    meta: (m) => (m.type === "interval" ? [`${m.quality} ${music.ordinal(m.number)}`] : []),
  },
  chords: {
    allowed: (scope) => scope.chords,
    choice: (c) => c.split(" - ").map((part) => /^([iv]+)°?(?:, (?:first|second) inversion)?$/i.exec(part))
      .filter(Boolean).map((m) => m[1].toUpperCase()),
    meta: (m) => (m.type === "chordId" ? [m.numeral.replace("°", "").toUpperCase()] : []),
  },
  inversions: {
    allowed: (scope) => scope.inversions,
    choice: (c) => c.split(" - ").map((part) => /^[iv]+°?(?:, (first|second) inversion)?$/i.exec(part))
      .filter(Boolean).map((m) => INVERSION_LETTER[m[1]] || "a"),
  },
  cadences: {
    allowed: (scope) => scope.cadences,
    text: (t) => [...t.matchAll(/\b(perfect|plagal|imperfect|interrupted) cadence\b/g)].map((m) => m[1]),
    question: (q) => (q.meta && q.meta.type === "cadence" ? q.choices : []),
  },
  cadenceKeys: {
    allowed: (scope) => scope.cadenceKeys,
    meta: (m) => (m.type === "cadence" || m.type === "cadenceChords" ? [m.key] : []),
  },
  transposingKeys: {
    allowed: (scope) => scope.transposingKeys,
    meta: (m) => [m.transposingKey].filter(Boolean),
  },
};

// Question text without markup; "alla breve" is a term, not the breve.
const readable = (html) => String(html).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").replace(/\balla breve\b/gi, "");

// Every scope value a question names, by fact.
export function namedValues(q) {
  const parts = q.extract ? [q, ...q.extract.parts] : [q];
  const found = Object.fromEntries(Object.keys(FACTS).map((fact) => [fact, []]));
  parts.forEach((part) => {
    const words = [part.prompt, part.a11yText, ...(part.choices || []), part.answer].filter((t) => t != null).map(readable);
    const choiceWords = (part.choices || []).map((c) => readable(c).trim());
    Object.entries(FACTS).forEach(([fact, f]) => {
      if (f.text) words.forEach((t) => found[fact].push(...f.text(t)));
      if (f.choice) choiceWords.forEach((c) => found[fact].push(...f.choice(c)));
      if (f.meta && part.meta) found[fact].push(...f.meta(part.meta));
      if (f.question) found[fact].push(...f.question(part));
    });
  });
  return found;
}
