// Shared SRS card fixtures for tests that need a learner at a known level.

const { analytics, srs } = globalThis.MTT;

export function masteredCard() {
  let c = srs.defaultCard();
  for (let i = 0; i < 6; i++) c = srs.update(c, { correct: true, now: i * 30 * srs.DAY });
  return c; // box 5, 100% accuracy
}

// An SRS map that masters every objective in `topics` up to and including grade `upto`.
export function masterUpTo(topics, upto) {
  const map = {};
  analytics.uniqueObjectives(topics).forEach((objective) => {
    if (objective.grade <= upto) map[objective.id] = masteredCard();
  });
  return map;
}
