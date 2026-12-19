const { music } = globalThis.MTT;

export const plain = (s) => String(s).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().toLowerCase();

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
