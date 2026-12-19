import { describe, it, expect } from "vitest";

const { content, rng, music } = globalThis.MTT;

const SAMPLES = 400;
const MIN_DISTINCT = 10;
const MAX_ANSWER_SHARE = 0.6;
const POSITION_TOLERANCE = 0.4;

// Pools bounded by the syllabus itself, where every possible question is
// already generated. Each entry names the bound; it fails if the pool grows
// past the gate so the list cannot go stale.
const SMALL_POOLS = {
  "harmony.tonic-triad.construct.g1": "one per Grade 1 key (C, G, D, F)",
  "harmony.tonic-triad.identify.g1": "one per Grade 1 key (C, G, D, F)",
  "harmony.tonic-triad.construct.g2": "one per Grade 2 major key",
  "rhythm.time-signature.simple.g1": "2/4, 3/4 and 4/4, asked top and bottom",
  "keys.signature.minor.g2": "three Grade 2 minor keys (A, E, D)",
  "keys.minor-scale.construct-leading-note": "one per Grade 3 minor key",
  "harmony.figured-bass.suspensions": "the three standard suspensions, asked both ways",
};

// Objectives where a same-sounding distractor is a spelling the learner must
// reject: the staff or the interval fixes the letter name.
const SPELLING_IS_THE_SKILL = new Set([
  "keys.identify.g5",
  "notation.transpose.interval",
]);

function families(grades) {
  return grades.flatMap((g) => g.topics
    .filter((t) => typeof t.questions === "function")
    .flatMap((t) => (t.objectives || []).map((o) => ({ id: o.id, taskKind: o.taskKind, topic: t }))));
}

const written = families(content.grades);
const all = written.concat(families(content.auralGrades || []));

const samples = new Map();
function sample(family) {
  if (!samples.has(family.id)) {
    const r = rng.create("corpus-" + family.id);
    samples.set(family.id, Array.from({ length: SAMPLES }, () => family.topic.questions.forObjective(family.id, r)));
  }
  return samples.get(family.id);
}

// Built answers and sung or tapped self-reports are not picked from a list.
const chosen = all.filter((f) => f.taskKind !== "perform"
  && !f.topic.questions.forObjective(f.id, rng.create("probe-" + f.id)).buildTask);

function distinctItems(family) {
  return new Set(sample(family).map((q) => q.prompt + "\u0000" + q.answer)).size;
}

const plain = (s) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const NOTE_NAME = /^([A-G](?:♯|♭|𝄪|𝄫)?)(?: (major|minor))?$/u;
function soundOf(choice) {
  const m = NOTE_NAME.exec(choice);
  return m && (music.spelledToMidi(music.parseSpelled(m[1])) % 12) + (m[2] || "");
}

describe("corpus quality - pool depth", () => {
  it.each(written.map((f) => [f.id, f]))("%s: has enough distinct questions", (id, family) => {
    const distinct = distinctItems(family);
    if (SMALL_POOLS[id]) {
      expect(distinct, `${id} clears the gate; drop it from SMALL_POOLS`).toBeLessThan(MIN_DISTINCT);
      return;
    }
    expect(distinct, `${id}: ${distinct} distinct questions in ${SAMPLES} samples`).toBeGreaterThanOrEqual(MIN_DISTINCT);
  });

  it("names only real objectives in the small-pool list", () => {
    const ids = new Set(written.map((f) => f.id));
    Object.keys(SMALL_POOLS).forEach((id) => expect(ids.has(id), id).toBe(true));
  });
});

describe("corpus quality - distractor validity", () => {
  it.each(chosen.map((f) => [f.id, f]))("%s: no distractor is another way of writing the answer", (id, family) => {
    for (const q of sample(family)) {
      const answerText = plain(q.answer);
      const answerSound = soundOf(q.answer);
      for (const c of q.choices) {
        if (c === q.answer) continue;
        expect(plain(c), `${id}: "${c}" beside "${q.answer}"`).not.toBe(answerText);
        if (answerSound !== null && !SPELLING_IS_THE_SKILL.has(id)) {
          expect(soundOf(c), `${id}: "${c}" sounds the same as "${q.answer}"`).not.toBe(answerSound);
        }
      }
    }
  });
});

describe("corpus quality - balance", () => {
  it.each(chosen.map((f) => [f.id, f]))("%s: the answer lands evenly across positions", (id, family) => {
    const seen = [];
    const expected = [];
    for (const q of sample(family)) {
      const at = q.choices.indexOf(q.answer);
      seen[at] = (seen[at] || 0) + 1;
      for (let i = 0; i < q.choices.length; i++) expected[i] = (expected[i] || 0) + 1 / q.choices.length;
    }
    expected.forEach((e, i) => {
      const ratio = (seen[i] || 0) / e;
      expect(Math.abs(1 - ratio), `${id}: position ${i + 1} holds the answer ${seen[i] || 0} times, expected about ${Math.round(e)}`)
        .toBeLessThanOrEqual(POSITION_TOLERANCE);
    });
  });

  it.each(chosen.map((f) => [f.id, f]))("%s: no single answer dominates", (id, family) => {
    const counts = new Map();
    sample(family).forEach((q) => counts.set(q.answer, (counts.get(q.answer) || 0) + 1));
    const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    expect(n / SAMPLES, `${id}: "${top}" is the answer ${n} times in ${SAMPLES}`).toBeLessThanOrEqual(MAX_ANSWER_SHARE);
  });
});

describe("corpus quality - formatting", () => {
  const WRITTEN_ACCIDENTAL = /(?<![A-Za-z0-9#&])[A-G](?:bb?|##?|♯|♭|𝄪|𝄫)(?![A-Za-z])/u;
  it.each(all.map((f) => [f.id, f]))("%s: text read aloud spells accidentals as words", (id, family) => {
    for (const q of sample(family)) {
      if (q.a11yText) expect(q.a11yText, id).not.toMatch(WRITTEN_ACCIDENTAL);
    }
  });
});
