const { music, notation } = globalThis.MTT;

// A notated choice reads as its staff's text alternative.
export const plain = (s) => notation.plainText(s).toLowerCase();

// Objectives where a same-sounding distractor is a spelling the learner must
// reject: the staff or the interval fixes the letter name.
export const SPELLING_IS_THE_SKILL = new Set([
  "keys.identify.g5",
  "notation.transpose.interval",
]);

const NOTE_NAME = /^([A-G](?:♯|♭|𝄪|𝄫)?)(?: (major|minor))?$/u;

// The pitch class (and mode) a note or key name choice sounds as, or null.
export function soundOf(choice) {
  const m = NOTE_NAME.exec(choice);
  return m && (music.spelledToMidi(music.parseSpelled(m[1])) % 12) + (m[2] || "");
}

export const pcOf = (n) => ((music.spelledToMidi(n) % 12) + 12) % 12;

// What the learner picks from: each part of an extract set, else the question.
export const answerable = (q) => (q.extract ? q.extract.parts : [q]);

// One entry per objective of every generated topic in `grades`.
export function families(grades) {
  return (grades || []).flatMap((g) => g.topics
    .filter((t) => typeof t.questions === "function")
    .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, taskKind: o.taskKind, topic: t }))));
}
