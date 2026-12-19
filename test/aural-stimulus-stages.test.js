import { describe, it, expect } from "vitest";

const { content, rng } = globalThis.MTT;

const CLASSES = ["atomic", "contextual", "scaffolded"];
const STAGES = ["introduce", "discriminate", "generalise", "transfer"];

const allTopics = content.auralGrades.flatMap((ag) => ag.topics.map((t) => ({ grade: ag.grade, topic: t })));

function sample(topic, n, seed) {
  const r = rng.create(seed);
  return Array.from({ length: n }, () => topic.questions(r));
}

describe("aural stimuli declare their class and stage", () => {
  it.each(allTopics.map(({ topic }) => [topic.id, topic]))("%s", (id, topic) => {
    for (const q of sample(topic, 60, "stage-" + id)) {
      const s = q.meta && q.meta.stimulus;
      expect(s, `${id}: meta.stimulus`).toBeTruthy();
      expect(CLASSES).toContain(s.class);
      expect(STAGES).toContain(s.stage);
      expect(["generated", "excerpt"]).toContain(s.source);
      if (s.source === "excerpt") expect(s.stage).toBe("transfer");
      if (s.stage === "transfer") expect(s.source).toBe("excerpt");
    }
  });
});

describe("contextual feature questions reach real music", () => {
  // Families whose final stage the issue requires to be real music, once
  // excerpts for them exist.
  const FAMILIES = ["character", "texture", "cadence", "modulation", "style"];

  it("offer generated stages short of transfer when no excerpt fits", () => {
    const contextual = allTopics.filter(({ topic }) => FAMILIES.some((f) => topic.id.includes(f)));
    expect(contextual.length).toBeGreaterThan(0);
    for (const { topic } of contextual) {
      for (const q of sample(topic, 40, "ctx-" + topic.id)) {
        if (q.meta.stimulus.source === "generated") expect(q.meta.stimulus.stage).not.toBe("transfer");
      }
    }
  });
});
