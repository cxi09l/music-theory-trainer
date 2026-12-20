import { describe, it, expect } from "vitest";
import { answerable, families, plain, soundOf, SPELLING_IS_THE_SKILL } from "./choice-checks.js";

const { content, rng } = globalThis.MTT;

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
  "rhythm.time-signature.simple.g1": "2/4, 3/4 and 4/4, asked top and bottom",
  "keys.signature.minor.g2": "three Grade 2 minor keys (A, E, D)",
  "keys.relative.g2": "three Grade 2 relative pairs, asked both ways",
  "keys.minor-scale.construct-leading-note": "one per Grade 3 minor key",
  "rhythm.note-values.breve": "the four values a breve holds at most 16 of, asked both ways",
  "harmony.figured-bass.suspensions": "the three standard suspensions, asked both ways",
  "terminology.instruments.percussion": "the four Grade 4 percussion instruments, asked both ways",
};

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

function picked(family) {
  return sample(family).flatMap(answerable);
}

// Built answers and sung or tapped self-reports are not picked from a list.
const chosen = all.filter((f) => f.taskKind !== "perform"
  && !f.topic.questions.forObjective(f.id, rng.create("probe-" + f.id)).buildTask);

// A build task's item is the staff it starts from as well as its prompt.
function itemKey(q) {
  const bt = q.buildTask;
  const staff = bt ? JSON.stringify([bt.columns, bt.rhythm, bt.timeSignature, bt.barlines, bt.beams]) : "";
  return q.prompt + "\u0000" + q.answer + "\u0000" + staff;
}

function distinctItems(family) {
  return new Set(sample(family).map(itemKey)).size;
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
    for (const q of picked(family)) {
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

// A described question lists each feature's answers in one fixed order.
const listed = chosen.filter((f) => !f.topic.questions.forObjective(f.id, rng.create("probe-" + f.id)).describe);

describe("corpus quality - balance", () => {
  it.each(listed.map((f) => [f.id, f]))("%s: the answer lands evenly across positions", (id, family) => {
    const seen = [];
    const expected = [];
    for (const q of picked(family)) {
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
    const items = picked(family);
    items.forEach((q) => counts.set(q.answer, (counts.get(q.answer) || 0) + 1));
    const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    expect(n / items.length, `${id}: "${top}" is the answer ${n} times in ${items.length}`).toBeLessThanOrEqual(MAX_ANSWER_SHARE);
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
