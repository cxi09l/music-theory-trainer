const { music, notation } = globalThis.MTT;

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

// What the learner picks from: each part of an extract set, each category of
// a described question, else the question.
export function answerable(q) {
  if (q.extract) return q.extract.parts;
  if (q.describe) return q.describe.categories.map((c) => ({ prompt: c.label, choices: c.values, answer: c.answer, explanation: c.explanation }));
  return [q];
}

// One entry per objective of every generated topic in `grades`.
export function families(grades) {
  return (grades || []).flatMap((g) => g.topics
    .filter((t) => typeof t.questions === "function")
    .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, taskKind: o.taskKind, topic: t }))));
}

// A question a skill asks in its own way rather than in an exam form.
export const isOwnForm = (q) => !(q.meta && q.meta.examForm);
export function ownForm(next) {
  let q = next();
  while (!isOwnForm(q)) q = next();
  return q;
}
